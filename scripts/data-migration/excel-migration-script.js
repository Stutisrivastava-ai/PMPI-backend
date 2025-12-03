/* eslint-disable */
const ExcelJS = require('exceljs');
const fs = require('fs');
const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '../.env') });

// Import all utilities and helper functions
const {
	DB_FIELDS,
	attributeCategories,
	toProperCase,
	toDateObject,
	ensureEnvVars,
	loadAttributeMapping,
	loadFieldMapping,
	loadRelationsMapping,
	getRelationByChildAndFK,
	fetchCriticalIds,
	buildEffectiveMapping,
	UserIdCache,
	fetchExistingAndInsertNewAttributes,
	processTasksAndAssignAttributes
} = require('./migration-utils');

/**
 * ===========================================================================
 * MAIN EXCEL TASK IMPORT FUNCTION 
 * ===========================================================================
 */
async function importTasks({ mappingFilePath, tasksFilePath }) {
	// Validate required environment variables for database lookups
	ensureEnvVars(['PROJECT_NAME', 'SPACE_NAME', 'CREATOR_EMAIL', 'REPORTER_EMAIL']);
  
	// Validate that both Excel files exist before proceeding
	if (!fs.existsSync(mappingFilePath)) throw new Error('Mapping file missing');
	if (!fs.existsSync(tasksFilePath)) throw new Error('Tasks file missing');

	// Initialize database connection using the shared connection utility
	const { createDbConnection } = require('../db-connection');
	const client = createDbConnection();
	await client.connect();

	try {
		// Load configuration from Excel mapping file
		const wb = new ExcelJS.Workbook();
		await wb.xlsx.readFile(mappingFilePath);
    
		// Load field mappings (Excel columns -> DB columns)
		const { mappings, mandatoryFields } = await loadFieldMapping(wb);
		// Load attribute value mappings (Excel values -> DB attribute values)
		const attrMap = await loadAttributeMapping(wb);
		// Load database relation configurations for dynamic queries
		const relations = await loadRelationsMapping(wb);

		// Fetch critical entity IDs from database
		const { projectId, spaceId, creatorId, reporterId } = await fetchCriticalIds(client, relations);

		// Load and validate task data from Excel file
		const taskWb = new ExcelJS.Workbook();
		await taskWb.xlsx.readFile(tasksFilePath);
		const taskSheet = taskWb.worksheets[0];
		if (!taskSheet) throw new Error('Tasks worksheet missing');
    
		// Extract and normalize Excel headers for column mapping
		const headers = taskSheet.getRow(1).values.slice(1).map(h => h ? h.toString().trim().toLowerCase() : '');
		// Build effective mapping between Excel columns and database fields
		const effectiveMapping = buildEffectiveMapping(mappings, headers);
		// Validate that all mandatory fields are present in the Excel file
		const missing = mandatoryFields.filter(m => !(m in effectiveMapping));
		if (missing.length) throw new Error('Missing mandatory fields: ' + missing.join(','));
    
		// Identify the primary task ID field for processing and dependency resolution
		const taskIdField = Object.keys(effectiveMapping).find(k => k.includes('id')) || DB_FIELDS.TASK_ID;
		if (!taskIdField) throw new Error('No suitable ID field identified');

		// Collect all attribute values needed for lookup/creation
		const neededAttrs = { status: new Set(), priority: new Set(), type: new Set(), labels: new Set() };
    
		// Scan all Excel rows to collect unique attribute values
		taskSheet.eachRow((row, i) => {
			if (i === 1) return; // Skip header row
      
			for (const [dest, src] of Object.entries(effectiveMapping)) {
				// Collect attribute values for status, priority, type - convert to proper case
				if (attributeCategories.status.has(dest) || attributeCategories.priority.has(dest) || attributeCategories.type.has(dest)) {
					const val = row.getCell(headers.indexOf(src) + 1).value;
					if (val && val.toString().toLowerCase().trim() !== 'null') {
						const category = Object.keys(attributeCategories).find(cat => attributeCategories[cat].has(dest));
						neededAttrs[category].add(toProperCase(val));
					}
				}
        
				// Collect label values - clean brackets and convert to proper case
				if (dest === 'labels') {
					const val = row.getCell(headers.indexOf(src) + 1).value;
					if (val) {
						// Handle both array and string formats for labels
						if (Array.isArray(val)) {
							val.forEach(l => {
								const cleaned = l.toString().replace(/[\[\]]/g, '').trim();
								if (cleaned) neededAttrs.labels.add(toProperCase(cleaned));
							});
						} else {
							// Split comma/semicolon separated values
							val.toString().split(/[,;]/).forEach(l => {
								const cleaned = l.replace(/[\[\]]/g, '').trim();
								if (cleaned) neededAttrs.labels.add(toProperCase(cleaned));
							});
						}
					}
				}
			}
		});

		// Fetch existing attributes and create new ones as needed
		const attrIds = await fetchExistingAndInsertNewAttributes(projectId, client, attrMap, neededAttrs, relations);
    
		// Process tasks with optional sorting by created_at
		const tasksMap = processTasksAndAssignAttributes(taskSheet, mappings, effectiveMapping, headers, attrMap, attrIds, taskIdField, taskWb);
		// Initialize user ID cache for efficient user lookups
		const userIdCache = new UserIdCache(client, relations);

		// Get current ticket sequence number for project
		const ticketSeqRes = await client.query('SELECT last_ticket_number FROM projects WHERE id=$1 FOR UPDATE', [projectId]);
		let ticketNum = ticketSeqRes.rows[0]?.last_ticket_number || 0;

		// Initialize processing state
		const inserted = new Map();
		const failed = new Map();
		const pending = new Map(tasksMap);
    
		// Collect data for batch processing after ticket insertion
		const batchAssignees = [];
		const batchComments = [];
		const batchHistory = [];

		// Get database relation configurations for related data insertion
		const assignRel = getRelationByChildAndFK(relations, 'ticket_users', 'ticket_id');
		const commentRel = getRelationByChildAndFK(relations, 'ticket_comments', 'ticket_id');

		// Pre-compute user lookups to reduce redundant database queries
		const userLookupCache = new Map();
		const getUserIdCached = async (userName, fallback) => {
			if (!userName) return fallback;
			const key = userName.toLowerCase().trim();
			if (userLookupCache.has(key)) return userLookupCache.get(key);
			const userId = await userIdCache.getUserId(userName, fallback);
			userLookupCache.set(key, userId);
			return userId;
		};

		// Prepare optimized ticket insertion statement for better performance
		const ticketInsertQuery = 'INSERT INTO tickets (title, type_id, priority_id, status_id, project_id, end_date, ticket_number, start_date, description, reporter_id, parent_ticket_id, labels, checklist) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13) RETURNING id';

		// Process tasks with dependency resolution (parent-child relationships)
		while (pending.size) {
			let changed = false; // Track if any tasks were processed in this iteration
      
			for (const [id, task] of pending) {
				// Skip tasks whose parent tickets haven't been created yet (dependency resolution)
				if (task.parent_ticket_id && !inserted.has(task.parent_ticket_id)) continue;
        
				try {
					ticketNum++; // Increment ticket number for this project
          
					// Pre-compute values to avoid repeated operations during insertion
					const createdByName = task.created_by_name;
					const parentDbId = task.parent_ticket_id ? inserted.get(task.parent_ticket_id) : null;
					const endDate = task[DB_FIELDS.END_DATE] ? toDateObject(task[DB_FIELDS.END_DATE]) : null;
					const startDate = task[DB_FIELDS.START_DATE] ? toDateObject(task[DB_FIELDS.START_DATE]) : null;
					const checklist = task.checklist ? JSON.stringify(task.checklist) : JSON.stringify([]);
          
					// Resolve user IDs with caching to minimize database queries
					const [creator, reporter, assignee, commenterId] = await Promise.all([
						createdByName ? getUserIdCached(createdByName, creatorId) : creatorId,
						createdByName ? getUserIdCached(createdByName, reporterId) : (task.reporter ? getUserIdCached(task.reporter, reporterId) : reporterId),
						task.assignee ? getUserIdCached(task.assignee, creatorId) : creatorId,
						task.comment_by ? getUserIdCached(task.comment_by, null) : null
					]);
          
					// Insert main ticket record using prepared statement for performance
					const res = await client.query(ticketInsertQuery, [
						task[DB_FIELDS.TITLE], task[DB_FIELDS.TYPE_ID], task[DB_FIELDS.PRIORITY_ID], task[DB_FIELDS.STATUS_ID],
						projectId, endDate, ticketNum, startDate, task[DB_FIELDS.DESCRIPTION], 
						reporter, parentDbId, task.label_ids, checklist
					]);
          
					const ticketId = res.rows[0].id;
					inserted.set(id, ticketId); // Track successful insertion for dependency resolution

					// Collect batch data with pre-resolved user IDs for efficient bulk processing
					if (assignRel) {
						// Always assign someone to the ticket (assignee or creator as fallback)
						batchAssignees.push({ ticketId, assignee, taskId: id });
					}

					// Collect comments for batch insertion if comment exists
					if (task.comment && commentRel) {
						const finalCommenterId = commenterId || assignee || creator;
						batchComments.push({ ticketId, commenterId: finalCommenterId, comment: task.comment, taskId: id });
					}
          
					// Collect history records for audit trail
					batchHistory.push({ ticketId, creator, task, taskId: id });
          
					console.log(`✓ Inserted task ID ${id} as ticket ID ${ticketId} (ticket number ${ticketNum})`);
					pending.delete(id);
					changed = true;
          
				} catch (e) {
					console.error(`Failed to insert task ID ${id}: ${e.message}`);
					failed.set(id, e.message);
					pending.delete(id);
					changed = true;
				}
			}
      
			// Break if no progress made - indicates dependency cycle or unresolvable issues
			if (!changed) {
				console.error('Stuck in processing due to dependency cycle or unresolvable dependencies');
				console.error('Remaining tickets with dependencies:');
				for (const [id, task] of pending) {
					console.error(`  Task ID: ${id}, Parent: ${task.parent_ticket_id || 'none'}, Title: ${task.title || 'N/A'}`);
				}
				break;
			}
		}

		// Batch process assignees, comments, and history for successful insertions
		console.log('Processing batch assignees, comments, and history...');
    
		const batchPromises = []; // Collect all batch operations for parallel execution
    
		// Bulk insert assignees in single optimized query
		if (batchAssignees.length && assignRel) {
			const assigneeValues = [];
			const assigneeParams = [];
			batchAssignees.forEach(({ ticketId, assignee }, i) => {
				const baseIdx = i * 2;
				assigneeParams.push(`($${baseIdx + 1}, $${baseIdx + 2})`);
				assigneeValues.push(ticketId, assignee);
			});
			const assigneeQuery = `INSERT INTO ${assignRel.childTable} (${assignRel.foreignKeyColumn}, user_id) VALUES ${assigneeParams.join(', ')}`;
			batchPromises.push(
				client.query(assigneeQuery, assigneeValues)
					.catch(e => console.warn(`Failed to bulk insert assignees: ${e.message}`))
			);
		}
    
		// Bulk insert comments in single optimized query
		if (batchComments.length && commentRel) {
			const commentValues = [];
			const commentParams = [];
			batchComments.forEach(({ ticketId, commenterId, comment }, i) => {
				const baseIdx = i * 3;
				commentParams.push(`($${baseIdx + 1}, $${baseIdx + 2}, $${baseIdx + 3}, NOW())`);
				commentValues.push(ticketId, commenterId, comment);
			});
			const commentQuery = `INSERT INTO ${commentRel.childTable} (${commentRel.foreignKeyColumn}, user_id, comment, created_at) VALUES ${commentParams.join(', ')}`;
			batchPromises.push(
				client.query(commentQuery, commentValues)
					.catch(e => console.warn(`Failed to bulk insert comments: ${e.message}`))
			);
		}
    
		// Bulk insert history records for audit trail in single optimized query
		if (batchHistory.length) {
			const historyRel = getRelationByChildAndFK(relations, 'ticket_history', 'ticket_id');
			const historyTable = historyRel ? historyRel.childTable : 'ticket_history';
			const historyValues = [];
			const historyParams = [];
			batchHistory.forEach(({ ticketId, creator, task }, i) => {
				const baseIdx = i * 6;
				historyParams.push(`($${baseIdx + 1}, $${baseIdx + 2}, $${baseIdx + 3}, $${baseIdx + 4}, $${baseIdx + 5}, $${baseIdx + 6}, NOW())`);
				historyValues.push(
					ticketId, 
					creator, 
					'created',              // Action type for audit trail
					null,                   // No old value for creation
					JSON.stringify(task),   // New value contains full task data
					'Created ticket'        // Human-readable description
				);
			});
			const historyQuery = `INSERT INTO ${historyTable} (ticket_id, changed_by, action_type, old_value, new_value, remarks, created_at) VALUES ${historyParams.join(', ')}`;
			batchPromises.push(
				client.query(historyQuery, historyValues)
					.catch(e => console.warn(`Failed to bulk insert history: ${e.message}`))
			);
		}
    
		// Execute all batch operations in parallel for optimal performance
		await Promise.all(batchPromises);
		console.log(`Batch processing completed: ${batchAssignees.length} assignees, ${batchComments.length} comments, ${batchHistory.length} history records`);

		// Update project's last ticket number
		await client.query('UPDATE projects SET last_ticket_number=$1 WHERE id=$2', [ticketNum, projectId]);
    
		// Log final results
		console.log(`Total tickets processed: ${tasksMap.size}`);
		console.log(`Successfully inserted: ${inserted.size}`);
		console.log(`Failed inserts: ${failed.size}`);
    
		// Report any failures for investigation
		if (failed.size) {
			console.error('\nFailures:');
			Array.from(failed.entries()).forEach(([id, error]) => {
				console.error(`  Task ID ${id}: ${error}`);
			});
		}
    
	} finally {
		await client.end();
	}
}

// Export the main import function
module.exports = { importTasks };