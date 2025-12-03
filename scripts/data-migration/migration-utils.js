/* eslint-disable */
const ExcelJS = require('exceljs');

/**
 * Database field constants - these match common usage in mappings and DB
 */
const DB_FIELDS = {
	TASK_ID: 'id', 
	PROJECT_ID: 'project_id', 
	TYPE_ID: 'type_id', 
	PRIORITY_ID: 'priority_id',
	STATUS_ID: 'status_id', 
	REPORTER_ID: 'reporter_id', 
	PARENT_ID: 'parent_ticket_id',
	TITLE: 'title', 
	DESCRIPTION: 'description', 
	START_DATE: 'start_date', 
	END_DATE: 'end_date',
	TICKET_NUMBER: 'ticket_number', 
	LABELS: 'labels'
};

/**
 * Ticket attribute categories, used for attribute mapping logic
 */
const attributeCategories = {
	status: new Set([DB_FIELDS.STATUS_ID]),
	priority: new Set([DB_FIELDS.PRIORITY_ID]),
	type: new Set([DB_FIELDS.TYPE_ID])
};

/**
 * Default attribute values for fallback scenarios
 */
const DEFAULT_ATTRIBUTES = {
	PRIORITY: 'medium',
	STATUS: 'to do',
	STATUS_IN_PROGRESS: 'in progress',
	TYPE: 'task'
};

/**
 * Converts text to proper case (first letter of each word capitalized)
 * @param {string} text - Text to convert
 * @returns {string} - Text in proper case
 * @example toProperCase('in progress') -> 'In Progress'
 * @example toProperCase('bug/defect') -> 'Bug/Defect'
 */
function toProperCase(text) {
	// Convert to string and remove leading/trailing whitespace
	return text.toString().trim()
	// Split by spaces to handle each word separately
		.split(' ')
		.map(word => 
		// Handle compound words with forward slashes (e.g., "bug/defect")
			word.split('/').map(part => 
			// Capitalize first letter, lowercase the rest
				part.charAt(0).toUpperCase() + part.slice(1).toLowerCase()
			).join('/')
		).join(' ');
}

/**
 * Converts Excel/ISO/date strings or numbers to JS Date object
 * @param {*} val - Value to convert (string, number, or Date)
 * @returns {Date|null} - Converted Date object or null if invalid
 * @example toDateObject('9/9/2025, 11:15:36 AM GMT+5:30') -> Date object
 * @example toDateObject(44927) -> Date object (Excel serial date)
 */
function toDateObject(val) {
	// Return null for null/undefined values
	if (val == null) return null;
  
	if (typeof val === 'string') {
		// Handle GMT format: 9/9/2025, 11:15:36 AM GMT+5:30
		const gmtMatch = val.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4}),?\s+(\d{1,2}):(\d{2}):(\d{2})\s+(AM|PM)\s+GMT([+-]\d{1,2}:\d{2})$/);
		if (gmtMatch) {
			const [_, mm, dd, yyyy, hh, mi, ss, ampm, tz] = gmtMatch;
			let hour = parseInt(hh);
			// Convert 12-hour to 24-hour format
			if (ampm === 'PM' && hour !== 12) hour += 12;
			if (ampm === 'AM' && hour === 12) hour = 0;
			// Construct ISO string with timezone
			return new Date(`${yyyy}-${mm.padStart(2, '0')}-${dd.padStart(2, '0')}T${hour.toString().padStart(2, '0')}:${mi}:${ss}${tz}`);
		}
		// Handle format: DD/MM/YYYY HH:MM:SS
		const dtMatch = val.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})(?:\s+(\d{2}):(\d{2}):(\d{2}))?$/);
		if (dtMatch) {
			const [_, dd, mm, yyyy, hh = '00', mi = '00', ss = '00'] = dtMatch;
			// Construct ISO string (note: mm/dd order swap for ISO format)
			return new Date(`${yyyy}-${mm.padStart(2, '0')}-${dd.padStart(2, '0')}T${hh}:${mi}:${ss}Z`);
		}
    
		// Try generic Date parsing as fallback
		const d = new Date(val);
		if (isNaN(d.getTime())) return null; // Invalid date
		return d;
	}
  
	if (typeof val === 'number') {
		// Try Unix timestamp (milliseconds: >= 1000000000000, seconds: >= 1000000000)
		if (val >= 1000000000) {
			const timestamp = val >= 1000000000000 ? val : val * 1000; // Convert seconds to milliseconds
			const result = new Date(timestamp);
			if (!isNaN(result.getTime()) && result.getFullYear() >= 1970 && result.getFullYear() <= 2100) {
				return result;
			}
		}
    
		// Try Excel serial dates (1-100000 range)
		if (val >= 1 && val <= 100000) {
			const epoch = new Date(Date.UTC(1899, 11, 30));
			const result = new Date(epoch.getTime() + val * 86400000);
			if (!isNaN(result.getTime()) && result.getFullYear() >= 1900 && result.getFullYear() <= 2100) {
				return result;
			}
		}
    
		return null;
	}
	if (val instanceof Date) return val;
	return null;
}

/**
 * Extracts text content from various Excel cell value formats
 * Handles rich text objects, arrays, and complex cell structures
 * 
 * @param {*} val - Excel cell value (can be string, object, array, null)
 * @returns {string} - Extracted text content
 * @example extractTextFromExcel({text: 'Hello'}) -> 'Hello'
 * @example extractTextFromExcel(['A', 'B']) -> 'A,B'
 */
function extractTextFromExcel(val) {
	// Return empty string for falsy values
	if (!val) return '';
  
	// Handle array values by joining with commas
	if (Array.isArray(val)) {
		return val.join(',');
	} else if (val && typeof val === 'object') {
		// Handle Excel rich text objects
		return val.text || val.richText?.map(rt => rt.text).join('') || Object.values(val).join(',') || val.toString();
	} else {
		return val.toString();
	}
}

/**
 * Ensures required environment variables are set
 * @param {string[]} vars - Array of environment variable names
 * @throws {Error} - If any required variable is missing
 * @example ensureEnvVars(['PROJECT_NAME', 'SPACE_NAME'])
 */
function ensureEnvVars(vars) {
	for (const v of vars) {
		if (!process.env[v]) throw new Error(`Missing env var: ${v}`);
	}
}

/**
 * Loads attribute mapping from ATTRIBUTE_MAPPING worksheet
 * @param {ExcelJS.Workbook} wb - Excel workbook
 * @returns {Object} - Attribute mapping object
 */
async function loadAttributeMapping(wb) {
	// Get the attribute mapping worksheet
	const ws = wb.getWorksheet('ATTRIBUTE_MAPPING');
	if (!ws) throw new Error('ATTRIBUTE_MAPPING sheet missing');
	const map = {};
	ws.eachRow((row, i) => {
		if (i === 1) return;
		const [vals, cat, mapped] = row.values.slice(1);
		if (!cat) return; // Skip rows without category
    
		const category = cat.toLowerCase();
		// Initialize category if not exists
		if (!map[category]) map[category] = {};
    
		// Extract text from Excel cell (handles rich text, arrays, plain text)
		const valueString = extractTextFromExcel(vals);
    
		// Handle comma-separated values in single cell
		valueString.split(',').forEach(v => {
			const key = (v || '').toLowerCase().trim();
			// Skip empty keys and object representations
			if (key && key !== '[object object]') {
				// Map original value to standardized value
				map[category][key] = (mapped || '').toString().trim();
			}
		});
	});
	return map;
}

/**
 * Loads field mappings from FIELD_MAPPING worksheet
 * Defines how Excel columns map to database fields and their data types
 * 
 * @param {ExcelJS.Workbook} wb - Excel workbook containing field mapping configuration
 * @returns {Object} - Object containing mappings array and mandatory fields list
 * @example Returns: {mappings: [{sourceColumns: ['title'], destinationColumn: 'title'}], mandatoryFields: ['title']}
 */
async function loadFieldMapping(wb) {
	// Get the field mapping worksheet
	const ws = wb.getWorksheet('FIELD_MAPPING');
	if (!ws) throw new Error('FIELD_MAPPING sheet missing');
  
	const mappings = [];           // Array of mapping objects
	const mandatoryFields = new Set(); // Track required fields
  
	ws.eachRow((row, i) => {
		if (i === 1) return; // Skip header row
    
		// Extract key columns from the mapping sheet
		const src = row.getCell(1).value;      // Source Excel columns
		const dest = row.getCell(2).value;     // Destination DB field
		const dataType = row.getCell(4).value; // Data type for conversion
    
		// Skip incomplete mappings
		if (!src || !dest) return;
    
		// Extract text content from Excel cells
		const srcText = extractTextFromExcel(src);
		const destText = extractTextFromExcel(dest);
		const dataTypeText = extractTextFromExcel(dataType);
    
		// Parse source columns (can be comma-separated)
		const srcCols = srcText.split(',').map(s => (s || '').toLowerCase().trim()).filter(Boolean);
		const destCol = (destText || '').toLowerCase().trim();
    
		// Check if field is mandatory
		const mandatory = (row.getCell(5).value || '').toString().toLowerCase() === 'yes';
    
		// Create mapping object
		mappings.push({ 
			sourceColumns: srcCols, 
			destinationColumn: destCol, 
			dataType: dataTypeText ? dataTypeText.toLowerCase() : null, 
			mandatory 
		});
    
		// Track mandatory fields for validation
		if (mandatory) mandatoryFields.add(destCol);
	});
  
	return { mappings, mandatoryFields: Array.from(mandatoryFields) };
}

/**
 * Loads database relation configurations from RELATIONS worksheet
 * Defines table relationships for dynamic query generation and data insertion
 * 
 * @param {ExcelJS.Workbook} wb - Excel workbook containing relations configuration
 * @returns {Array} - Array of relation objects defining parent-child table relationships
 * @example Returns: [{parentTable: 'users', childTable: 'tickets', foreignKeyColumn: 'created_by'}]
 */
async function loadRelationsMapping(wb) {
	// Get the database relations worksheet
	const ws = wb.getWorksheet('RELATIONS');
	if (!ws) throw new Error('RELATIONS sheet missing');
  
	const results = [];
  
	ws.eachRow((row, i) => {
		if (i === 1) return; // Skip header row
    
		// Extract relation definition columns
		const [
			parentTable,      // Parent table name (e.g., 'users')
			childTable,       // Child table name (e.g., 'tickets')
			foreignKeyColumn, // Foreign key in child table (e.g., 'user_id')
			referenceColumn,  // Referenced column in parent (usually 'id')
			lookupField,      // Field(s) to use for lookups (e.g., 'email' or 'first_name,last_name')
		] = row.values.slice(1);
    
		// Skip incomplete relation definitions
		if (!parentTable || !childTable || !foreignKeyColumn) return;
    
		// Create relation object with defaults
		results.push({
			parentTable: parentTable.toString().trim(),
			childTable: childTable.toString().trim(),
			foreignKeyColumn: foreignKeyColumn.toString().trim(),
			referenceColumn: referenceColumn ? referenceColumn.toString().trim() : 'id',
			lookupField: lookupField ? lookupField.toString().trim() : null,
		});
	});
	return results;
}

/**
 * Helper for RELATIONS-based lookups - finds relation by child table and foreign key
 * @param {Array} relations - Array of relation objects
 * @param {string} childTable - Child table name
 * @param {string} foreignKeyColumn - Foreign key column name
 * @returns {Object|undefined} - Matching relation object
 */
function getRelationByChildAndFK(relations, childTable, foreignKeyColumn) {
	// Find matching relation by child table and foreign key column (case-insensitive)
	return relations.find(
		rel =>
			rel.childTable.toLowerCase() === childTable.toLowerCase() &&
      rel.foreignKeyColumn.toLowerCase() === foreignKeyColumn.toLowerCase()
	);
}

/**
 * Composes WHERE clause and params for dynamic lookupField(s)
 * @param {Object} relation - Relation object
 * @param {Object} valueObj - Object containing field values
 * @returns {Object} - Object with where clause and params
 */
function buildDynamicWhereClause(relation, valueObj) {
	// Split comma-separated lookup fields
	const fields = relation.lookupField.split(',').map(f => f.trim());
	const clauses = [];
	const params = [];
  
	// Build WHERE clause for each lookup field
	fields.forEach((f, i) => {
		// Create case-insensitive comparison
		clauses.push(`LOWER(${f}) = $${i + 1}`);
		// Add lowercase parameter value
		params.push((valueObj[f] || '').toLowerCase());
	});
	return {
		where: clauses.join(' AND '),
		params
	};
}

/**
 * Bulk inserts attributes into the database
 * @param {number} projectId - Project ID
 * @param {Object} client - Database client
 * @param {Array} toInsert - Array of attributes to insert
 * @param {Array} relations - Relations configuration
 * @returns {Object} - Map of inserted attributes by category
 */
async function bulkInsertAttributes(projectId, client, toInsert, relations) {
	// Get parent table name from relations (assume all attributes use same table)
	const rel = getRelationByChildAndFK(relations, 'tickets', 'type_id');
	const parentTable = rel ? rel.parentTable : 'ticket_attributes';

	// Return empty map if nothing to insert
	if (toInsert.length === 0) return {};
  
	const values = [];  // Parameter values for query
	const params = [];  // Parameter placeholders for query
  
	// Build bulk insert parameters
	toInsert.forEach(({ name, category, colour }, i) => {
		const baseIdx = i * 4; // 4 parameters per row
		params.push(`($${baseIdx + 1},$${baseIdx + 2},$${baseIdx + 3},$${baseIdx + 4})`);
    
		// Only set colour for labels category (others don't need colors)
		const colorValue = category === 'labels' ? (colour || '#999999') : null;
		values.push(name, category, colorValue, projectId);
	});
  
	// Execute bulk insert query
	const query = `INSERT INTO ${parentTable} (name, category, colour, project_id) VALUES ${params.join(', ')} RETURNING id, name, category`;
	const res = await client.query(query, values);
  
	// Organize results by category for easy lookup
	const insertedMap = {};
	res.rows.forEach(row => {
		const cat = row.category.toLowerCase();
		if (!insertedMap[cat]) insertedMap[cat] = {};
		// Map attribute name to ID for quick lookups
		insertedMap[cat][row.name.toLowerCase().trim()] = row.id;
	});
  
	return insertedMap;
}

/**
 * Fetches essential entity IDs required for ticket creation
 * Validates that project exists in specified space and users exist in system
 * 
 * @param {Object} client - Database client for query execution
 * @param {Array} relations - Relations configuration for dynamic table/field resolution
 * @returns {Object} - Object containing {projectId, spaceId, creatorId, reporterId}
 * @throws {Error} - If any critical entities are missing from database
 */
async function fetchCriticalIds(client, relations) {
	// Get relation configurations for critical entities
	const projRel = getRelationByChildAndFK(relations, 'tickets', 'project_id');
	const spaceRel = getRelationByChildAndFK(relations, 'projects', 'space_id');
	const userRel = getRelationByChildAndFK(relations, 'tickets', 'created_by');
	const repRel = getRelationByChildAndFK(relations, 'tickets', 'reporter_id');

	// First get space ID to validate project belongs to correct space
	const spaceRes = await client.query(
		`SELECT id FROM ${spaceRel.parentTable} WHERE LOWER(${spaceRel.lookupField}) = $1`,
		[process.env.SPACE_NAME.toLowerCase()]
	);
  
	// Validate space exists
	if (!spaceRes.rowCount) {
		throw new Error(`Critical entities missing: Space: ${process.env.SPACE_NAME}`);
	}
  
	const spaceId = spaceRes.rows[0].id;
  
	// Fetch project and user IDs in parallel for efficiency
	const [projRes, creatorRes, reporterRes] = await Promise.all([
		// Project must exist in the specified space
		client.query(
			`SELECT id FROM ${projRel.parentTable} WHERE LOWER(${projRel.lookupField}) = $1 AND space_id = $2`,
			[process.env.PROJECT_NAME.toLowerCase(), spaceId]
		),
		// Creator user lookup by email
		client.query(
			`SELECT id FROM ${userRel.parentTable} WHERE LOWER(email) = $1`,
			[process.env.CREATOR_EMAIL.toLowerCase()]
		),
		// Reporter user lookup by email
		client.query(
			`SELECT id FROM ${repRel.parentTable} WHERE LOWER(email) = $1`,
			[process.env.REPORTER_EMAIL.toLowerCase()]
		),
	]);
  
	// Collect missing entities for error reporting
	const missing = [];
	if (!projRes.rowCount) missing.push(`Project: ${process.env.PROJECT_NAME} (in space: ${process.env.SPACE_NAME})`);
	if (!creatorRes.rowCount) missing.push(`Creator: ${process.env.CREATOR_EMAIL}`);
	if (!reporterRes.rowCount) missing.push(`Reporter: ${process.env.REPORTER_EMAIL}`);
  
	// Fail if any critical entities are missing
	if (missing.length) throw new Error(`Critical entities missing: ${missing.join(', ')}`);
  
	return { projectId: projRes.rows[0].id, spaceId, creatorId: creatorRes.rows[0].id, reporterId: reporterRes.rows[0].id };
}

/**
 * Builds effective mapping between source and destination columns
 * @param {Array} mappings - Field mappings
 * @param {Array} headers - Excel sheet headers
 * @returns {Object} - Effective mapping object
 */
function buildEffectiveMapping(mappings, headers) {
	const effectiveMapping = {};
  
	// Create lowercase headers for case-insensitive matching
	const lowerHeaders = headers.map(h => (h || '').toLowerCase().trim());
  
	// Process each field mapping
	for (const map of mappings) {
		// Try each source column until we find a match
		for (const src of map.sourceColumns) {
			const srcLower = (src || '').toLowerCase().trim();
			const srcIndex = lowerHeaders.indexOf(srcLower);
      
			// If we found a matching header
			if (srcIndex !== -1 && srcLower) {
				// Map destination field to original header (preserve case)
				effectiveMapping[map.destinationColumn] = headers[srcIndex];
				break; // Stop looking for this destination field
			}
		}
	}
	return effectiveMapping;
}

/**
 * Cache class for user ID lookups to avoid repeated database queries
 */
class UserIdCache {
	constructor(client, relations) {
		this.client = client;
		this.cache = new Map();
		this.userRelation = relations.find(rel =>
			rel.parentTable.toLowerCase() === 'users' &&
      rel.childTable.toLowerCase() === 'tickets'
		);
	}

	/**
   * Generates cache key from full name
   * @param {string} fullName - User's full name
   * @returns {string|null} - Cache key or null
   */
	static getCacheKey(fullName) {
		if (!fullName) return null;
		return fullName.toLowerCase().trim();
	}

	/**
   * Gets user ID by full name with caching
   * @param {string|Array} fullName - User's full name (string or array)
   * @param {number} fallback - Fallback user ID
   * @returns {number} - User ID or fallback
   */
	async getUserId(fullName, fallback) {
		// Return fallback for empty/null names
		if (!fullName || fullName.toString().toLowerCase().trim() === 'null') return fallback;
    
		// Handle array or comma-separated string - take first name only
		let name = fullName;
		if (Array.isArray(fullName)) {
			name = fullName[0]; // Use first element from array
		} else if (typeof fullName === 'string' && fullName.includes(',')) {
			name = fullName.split(',')[0].trim(); // Use first part before comma
		}
    
		// Clean up brackets and extra whitespace
		name = name.toString().replace(/[\[\]]/g, '').trim();
    
		// Check cache first to avoid database query
		const key = UserIdCache.getCacheKey(name);
		if (this.cache.has(key)) {
			return this.cache.get(key);
		}
    
		// Return fallback if no user relation configured
		if (!this.userRelation) return fallback;

		let q, params;
    
		// Detect if input is email format
		const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
		if (emailRegex.test(name)) {
			// Simple email lookup
			q = 'SELECT id FROM users WHERE LOWER(email) = $1 LIMIT 1';
			params = [name.toLowerCase()];
		} else {
			// Handle name-based lookup with multiple strategies
			const fields = this.userRelation.lookupField.split(',').map(f => f.trim());
			const parts = name.split(/\s+/); // Split by whitespace
      
			if (fields.length >= 2) {
				// Multi-field lookup (e.g., first_name, last_name)
				if (parts.length > 1) {
					// Try splitting name into first and last parts
					q = `SELECT id FROM users WHERE LOWER(${fields[0]}) = $1 AND LOWER(${fields[1]}) = $2 LIMIT 1`;
					params = [parts[0].toLowerCase(), parts.slice(1).join(' ').toLowerCase()];
				} else {
					// Single word name - try in first field only
					q = `SELECT id FROM users WHERE LOWER(${fields[0]}) = $1 LIMIT 1`;
					params = [name.toLowerCase()];
				}
			} else {
				// Single field lookup (e.g., just 'name')
				q = `SELECT id FROM users WHERE LOWER(${fields[0]}) = $1 LIMIT 1`;
				params = [name.toLowerCase()];
			}
		}
    
		// Execute primary lookup query
		let res = await this.client.query(q, params);
    
		// Fallback strategy: if split lookup failed, try full name in first field
		if (res.rowCount === 0 && !emailRegex.test(name)) {
			const fields = this.userRelation.lookupField.split(',').map(f => f.trim());
			const parts = name.split(/\s+/);
      
			// Only try fallback if we have multiple fields and multiple name parts
			if (fields.length >= 2 && parts.length > 1) {
				const fallbackQuery = `SELECT id FROM users WHERE LOWER(${fields[0]}) = $1 LIMIT 1`;
				const fallbackParams = [name.toLowerCase()]; // Use full name
				res = await this.client.query(fallbackQuery, fallbackParams);
			}
		}
    
		// Get result or use fallback
		const userId = res.rowCount ? res.rows[0].id : fallback;
    
		// Cache result for future lookups
		this.cache.set(key, userId);
		return userId;
	}
}

/**
 * Fetches existing attributes and inserts new ones as needed
 * @param {number} projectId - Project ID
 * @param {Object} client - Database client
 * @param {Object} attrMap - Attribute mapping
 * @param {Object} neededAttrs - Needed attributes by category
 * @param {Array} relations - Relations configuration
 * @returns {Object} - Attribute IDs by category with defaults
 */
async function fetchExistingAndInsertNewAttributes(projectId, client, attrMap, neededAttrs, relations) {
	const attrIds = {};
	const cats = Object.keys(neededAttrs); // ['status', 'priority', 'type', 'labels']
  
	// Ensure default attributes are included in needed sets
	neededAttrs.priority.add(toProperCase(DEFAULT_ATTRIBUTES.PRIORITY));
	neededAttrs.status.add(toProperCase(DEFAULT_ATTRIBUTES.STATUS));
	neededAttrs.type.add(toProperCase(DEFAULT_ATTRIBUTES.TYPE));
  
	// Apply attribute value mappings and normalize for database lookup
	const normalizedNeeded = {};
	cats.forEach(cat => {
		const mappedAttrs = new Set();
    
		// Apply mapping to each attribute value
		Array.from(neededAttrs[cat]).forEach(originalName => {
			const lookupKey = originalName.toLowerCase().trim();
			// Use mapped value if exists, otherwise use original
			const mappedName = attrMap[cat]?.[lookupKey] || originalName;
			mappedAttrs.add(mappedName);
		});
    
		// Normalize all values to lowercase for database queries
		normalizedNeeded[cat] = new Set(Array.from(mappedAttrs).map(name => name.toLowerCase().trim()));
	});
  
	// Build queries to fetch existing attributes for each category
	const queries = cats.map(cat => {
		// Get relation configuration for this attribute category
		const rel = getRelationByChildAndFK(relations, 'tickets', `${cat}_id`);
		const parentTable = rel ? rel.parentTable : 'ticket_attributes';
		const referenceColumn = rel ? rel.referenceColumn : 'id';
		const lookupField = rel ? rel.lookupField : 'name';
    
		const list = Array.from(normalizedNeeded[cat]);
		// Skip query if no attributes needed for this category
		if (list.length === 0) return Promise.resolve({ rows: [] });
    
		// Query for existing attributes (project-specific or global)
		return client.query(
			`SELECT ${referenceColumn}, LOWER(${lookupField}) AS name FROM ${parentTable} WHERE LOWER(${lookupField}) = ANY($1) AND category = $3 AND (project_id = $2 OR project_id IS NULL)`,
      [list, projectId, cat]
		);
	});
  
	// Execute all queries in parallel
	const results = await Promise.all(queries);
  
	// Organize existing attributes by category
	cats.forEach((cat, i) => {
		attrIds[cat] = {};
		results[i].rows.forEach(r => {
			// Map attribute name to ID
			attrIds[cat][r.name.trim()] = r.id || r[Object.keys(r)[0]];
		});
	});
  
	// Identify attributes that need to be created
	const toInsert = [];
	cats.forEach(cat => {
		Array.from(neededAttrs[cat]).forEach(originalName => {
			const lookupKey = originalName.toLowerCase().trim();
			const mappedName = attrMap[cat]?.[lookupKey] || originalName;
			const normalized = mappedName.toLowerCase().trim();
      
			// Add to insert list if not found in existing attributes
			if (!attrIds[cat][normalized]) {
				toInsert.push({ category: cat, name: mappedName });
			}
		});
	});
  
	// Insert new attributes if any are needed
	if (toInsert.length) {
		const insertedMap = await bulkInsertAttributes(projectId, client, toInsert, relations);
    
		// Merge inserted attributes with existing ones
		for (const cat of Object.keys(insertedMap)) {
			if (!attrIds[cat]) attrIds[cat] = {};
			Object.assign(attrIds[cat], insertedMap[cat]);
		}
	} else {
		console.log('No new attributes to insert.');
	}
  
	return attrIds;
}

/**
 * Sorts task sheet by created_at if field is present to ensure parents are processed before children
 * @param {Object} taskSheet - Original Excel worksheet
 * @param {Object} effectiveMapping - Column mapping
 * @param {Array} headers - Sheet headers
 * @param {Object} workbook - Excel workbook for creating temp sheet
 * @returns {Object} - Processing sheet (sorted or original)
 */
function sortTasksByCreatedAt(taskSheet, effectiveMapping, headers, workbook) {
	// Sort data by created_at if present to ensure parents are processed before children
	// (Usually parents are created before child tickets, though not always)
	const createdAtField = Object.keys(effectiveMapping).find(k => k === 'created_at');
  
	if (!createdAtField) {
		console.log('No created_at field found in mapping - processing without sorting');
		return { sheet: taskSheet, isTemp: false };
	}
  
	// Find the Excel column that maps to created_at
	const createdAtSrcCol = effectiveMapping[createdAtField];
	const createdAtIdx = headers.indexOf(createdAtSrcCol);
  
	if (createdAtIdx === -1) {
		console.log(`created_at field mapped but source column '${createdAtSrcCol}' not found - processing without sorting`);
		return { sheet: taskSheet, isTemp: false };
	}
  
	// Extract all data rows (excluding header)
	const rows = [];
	taskSheet.eachRow((row, i) => {
		if (i === 1) return; // Skip header row
		rows.push(row);
	});
  
	// Sort rows by created_at date (earliest first)
	rows.sort((a, b) => {
		const dateA = toDateObject(a.getCell(createdAtIdx + 1).value);
		const dateB = toDateObject(b.getCell(createdAtIdx + 1).value);
    
		// Handle null dates (put them at the end)
		if (!dateA && !dateB) return 0;  // Both null - equal
		if (!dateA) return 1;            // A is null - B comes first
		if (!dateB) return -1;           // B is null - A comes first
    
		// Compare actual dates (ascending order)
		return dateA.getTime() - dateB.getTime();
	});
  
	// Create temporary worksheet with sorted data
	console.log(`Sorting ${rows.length} tasks by created_at field for chronological processing`);
	const sortedSheet = workbook.addWorksheet('sorted_temp');
  
	// Copy header row first
	sortedSheet.addRow(taskSheet.getRow(1).values);
  
	// Add sorted data rows
	rows.forEach(row => sortedSheet.addRow(row.values));
  
	return { sheet: sortedSheet, isTemp: true };
}

/**
 * Main task processing function that converts Excel rows to database-ready task objects
 * Handles field mapping, attribute assignment, data type conversion, and ID normalization
 * 
 * @param {Object} taskSheet - Excel worksheet containing task data
 * @param {Array} mappings - Field mapping configurations with data types
 * @param {Object} effectiveMapping - Resolved column mapping (dbField -> excelHeader)
 * @param {Array} headers - Excel sheet headers (normalized to lowercase)
 * @param {Object} attrMap - Attribute value mappings for standardization
 * @param {Object} attrIds - Resolved attribute IDs by category
 * @param {string} taskIdField - Primary task ID field for dependency resolution
 * @param {Object} workbook - Excel workbook for optional sorting operations
 * @returns {Map} - Map of processed tasks (taskId -> taskObject)
 */
function processTasksAndAssignAttributes(taskSheet, mappings, effectiveMapping, headers, attrMap, attrIds, taskIdField, workbook = null) {
	const tasksMap = new Map();
  
	// Sort by created_at if workbook provided and field exists
	let processingInfo = { sheet: taskSheet, isTemp: false };
	if (workbook) {
		processingInfo = sortTasksByCreatedAt(taskSheet, effectiveMapping, headers, workbook);
	}
  
	// Pre-compute data type mappings and checklist field
	const dataTypes = {};
	mappings.forEach(m => { if (m.destinationColumn) dataTypes[m.destinationColumn] = m.dataType; });
	const checklistField = Object.keys(effectiveMapping).find(k => dataTypes[k] === 'jsonb');
  
	// Pre-compute default attribute IDs for unmapped fields
	const defaultAttrIds = {
		priority_id: attrIds.priority?.[DEFAULT_ATTRIBUTES.PRIORITY] || null,
		status_id: attrIds.status?.[DEFAULT_ATTRIBUTES.STATUS] || null,
		type_id: attrIds.type?.[DEFAULT_ATTRIBUTES.TYPE] || null
	};
  
	// Pre-compute case-insensitive attribute mapping lookup for optimization
	const caseInsensitiveAttrMap = {};
	Object.keys(attrMap).forEach(category => {
		caseInsensitiveAttrMap[category] = {};
		Object.keys(attrMap[category] || {}).forEach(key => {
			const normalizedKey = (key || '').toLowerCase().trim();
			if (normalizedKey) {
				caseInsensitiveAttrMap[category][normalizedKey] = attrMap[category][key];
			}
		});
	});
  
	processingInfo.sheet.eachRow((row, i) => {
		if (i === 1) return; // Skip header
    
		const task = {};
		let checklistData = null;
		let statusName = null;
    
		// STEP 1: Process all mapped fields
		for (const [destField, srcField] of Object.entries(effectiveMapping)) {
			let value = row.getCell(headers.indexOf(srcField) + 1).value;
      
			// Apply data type conversions
			if (dataTypes[destField] === 'date') {
				value = toDateObject(value);
			} else if (dataTypes[destField] === 'string' && typeof value === 'string') {
				value = value.trim();
			} else if (dataTypes[destField] === 'jsonb' && value) {
				checklistData = value; // Process later with status context
				value = null;
			}
      
			// Handle assignee: take first from array/comma-separated, clean brackets
			if (destField === 'assignee' && value) {
				// Handle different formats: array, string with brackets, plain string
				if (Array.isArray(value)) {
					value = value[0];
				} else if (typeof value === 'string') {
					// Handle comma-separated values
					value = value.split(',')[0].trim();
				}
				// Always clean brackets and extra whitespace regardless of format
				value = value.toString().replace(/[\[\]"']/g, '').trim();
			}
      
			// Handle created_by: store for later use in history/reporter
			if (destField === 'changed_by' && value) {
				task.created_by_name = Array.isArray(value) ? value[0] : value.toString().split(',')[0].trim();
			}
      
			// Handle comment: extract first comment from string or JSON array
			if (destField === 'comment') {
				const commentData = extractFirstComment(value);
				// Only set comment if there's actual text content
				if (commentData.text) {
					task.comment = commentData.text;
					task.comment_by = commentData.by; // Store commenter for later use
				}
				value = commentData.text; // Will be null if no valid comment
			}
      
			task[destField] = value ?? null;
      
			// STEP 2: Process attributes inline (priority, status, type)
			const attrCategory = Object.keys(attributeCategories).find(cat => 
				attributeCategories[cat].has(destField)
			);
      
			if (attrCategory) {
				if (value && (value || '').toString().toLowerCase().trim() !== 'null') {
					// Convert to string and apply case insensitive mapping (safe trim)
					const stringValue = (value || '').toString().toLowerCase().trim();
					// Use pre-computed case-insensitive lookup
					const mappedValue = caseInsensitiveAttrMap[attrCategory]?.[stringValue] || value;
					const normalizedValue = (mappedValue || '').toString().toLowerCase().trim();
					task[destField] = String(attrIds[attrCategory]?.[normalizedValue] ?? null);

					// Capture status for checklist processing
					if (attrCategory === 'status' && task[destField] !== 'null') {
						statusName = normalizedValue;
					}
          
					if (task[destField] === 'null') {
						console.warn(`Missing ${attrCategory} ID for '${normalizedValue}', row ${i}`);
					}
				} else {
					// Set default values
					const defaults = { 
						priority: DEFAULT_ATTRIBUTES.PRIORITY, 
						status: DEFAULT_ATTRIBUTES.STATUS, 
						type: DEFAULT_ATTRIBUTES.TYPE 
					};
					const defaultValue = defaults[attrCategory];
					const defaultId = attrIds[attrCategory]?.[defaultValue];
					task[destField] = String(defaultId ?? null);
					if (attrCategory === 'status') statusName = defaultValue;
				}
			}
		}
    
		// STEP 2.5: Set defaults for unmapped attribute fields
		if (!task.priority_id) task.priority_id = String(defaultAttrIds.priority_id ?? null);
		if (!task.status_id) { 
			task.status_id = String(defaultAttrIds.status_id ?? null);
			if (!statusName) statusName = DEFAULT_ATTRIBUTES.STATUS;
		}
		if (!task.type_id) task.type_id = String(defaultAttrIds.type_id ?? null);
    
		// STEP 3: Process checklist with status-based completion
		if (checklistData && checklistField) {
			task[checklistField] = processChecklistData(checklistData, statusName);
		}
    
		// STEP 4: Process labels
		processLabels(task, attrIds);
    
		// STEP 5: Normalize IDs and validate
		const taskId = normalizeTaskId(task[taskIdField], i);
		if (!taskId) return; // Skip invalid rows
    
		normalizeParentId(task);
		tasksMap.set(taskId, task);
	});
  
	// Clean up temporary worksheet if created
	if (processingInfo.isTemp && workbook) {
		workbook.removeWorksheet('sorted_temp');
	}
  
	return tasksMap;
}

/**
 * Processes checklist data from various formats into standardized array
 * @param {*} data - Raw checklist data (string, JSON, array)
 * @param {string} statusName - Current task status name
 * @returns {Array} - Formatted checklist items with completion status
 */
function processChecklistData(data, statusName) {
	let items = [];
  
	// Handle different input formats
	if (typeof data === 'string') {
		if (data.trim().startsWith('{')) {
			// Try to parse as JSON object
			try {
				const parsed = JSON.parse(data);
				// Extract checklist from various possible properties
				const extracted = parsed.Checklist || parsed.checklist || Object.values(parsed).flat();
				items = Array.isArray(extracted) ? extracted : [];
			} catch (e) {
				// JSON parsing failed - fallback to semicolon split
				items = data.split(';');
			}
		} else {
			// Plain string - split by semicolons
			items = data.split(';');
		}
	} else if (Array.isArray(data)) {
		// Already an array - use as-is
		items = data;
	}
  
	// Clean and filter checklist items
	items = items
		.filter(item => item && typeof item === 'string' && item.trim()) // Remove empty/invalid items
		.map(item => item.trim()); // Trim whitespace
  
	// Determine completion status based on task status
	// Items are incomplete if task is 'to do' or 'in progress'
	const completed = !(statusName && 
    (statusName.includes(DEFAULT_ATTRIBUTES.STATUS) || 
     statusName.includes(DEFAULT_ATTRIBUTES.STATUS_IN_PROGRESS)));
  
	// Return standardized checklist format
	return items.map(text => ({ text, completed }));
}

/**
 * Processes task labels from various formats and resolves label IDs
 * Handles array, comma-separated, and bracket-enclosed label formats
 * 
 * @param {Object} task - Task object to modify (adds labels and label_ids arrays)
 * @param {Object} attrIds - Attribute IDs lookup table for label ID resolution
 */
function processLabels(task, attrIds) {
	// Handle missing labels
	if (!task.labels) {
		task.labels = [];
		task.label_ids = [];
		return;
	}
  
	// Parse labels from different formats
	const labels = Array.isArray(task.labels)
	// Array format: clean brackets and trim each item
		? task.labels.map(l => l.toString().replace(/[\[\]]/g, '').trim()).filter(Boolean)
	// String format: split by comma/semicolon, clean brackets, and trim
		: task.labels.toString().split(/[,;]/).map(l => l.replace(/[\[\]]/g, '').trim()).filter(Boolean);
  
	// Update task with cleaned labels array
	task.labels = labels;
  
	// Resolve label names to IDs for database storage
	task.label_ids = labels
		.map(l => attrIds.labels?.[l.toLowerCase()]) // Look up ID by lowercase name
		.filter(Boolean)                            // Remove undefined/null IDs
		.map(String);                              // Convert to strings
}

/**
 * Normalizes and validates task ID
 * @param {*} id - Raw task ID value
 * @param {number} rowNum - Row number for error reporting
 * @returns {string|null} - Normalized ID or null if invalid
 */
function normalizeTaskId(id, rowNum) {
	// Convert to string and trim whitespace
	const normalized = String(id ?? '').trim();
  
	// Validate that ID is not empty
	if (!normalized) {
		console.warn(`Skipping row ${rowNum}: missing task ID`);
		return null;
	}
  
	return normalized;
}

/**
 * Normalizes parent ticket ID for dependency resolution
 * Converts empty strings, 'null', 'undefined' to actual null values
 * 
 * @param {Object} task - Task object to modify (updates parent_ticket_id field)
 */
function normalizeParentId(task) {
	let parent = task.parent_ticket_id;
  
	// Only process string values
	if (typeof parent === 'string') {
		parent = parent.trim().toLowerCase();
    
		// Convert various "empty" representations to actual null
		task.parent_ticket_id = (parent === '' || parent === 'null' || parent === 'undefined') 
			? null                    // No parent relationship
			: String(parent);         // Keep as string for ID lookup
	}
	// Leave non-string values (null, numbers) unchanged
}

/**
 * Extracts comment text and commenter from various Excel comment formats
 * Handles JSON arrays, plain text, and structured comment data
 * 
 * @param {*} value - Comment data from Excel (string, JSON array, or object)
 * @returns {Object} - {text: string|null, by: string|null}
 */
function extractFirstComment(value) {
	// Handle empty/null values
	if (!value || value === 'null' || value === '') return { text: null, by: null };
  
	if (typeof value === 'string') {
		const trimmed = value.trim();
		if (!trimmed || trimmed === 'null') return { text: null, by: null };
    
		// Check if it's JSON array format
		if (trimmed.startsWith('[')) {
			try {
				const comments = JSON.parse(trimmed);
        
				// Process array of comment objects
				if (Array.isArray(comments) && comments.length > 0) {
					const firstComment = comments[0];
          
					// Validate comment structure and content
					if (firstComment && firstComment.text && firstComment.text.trim()) {
						return {
							text: firstComment.text.trim(),
							by: (firstComment.by && firstComment.by.trim()) || null // Optional commenter
						};
					}
				}
        
				// Empty array or no valid comments
				return { text: null, by: null };
			} catch (e) {
				// JSON parsing failed - treat as regular string
				return { text: trimmed, by: null };
			}
		}
    
		// Regular string comment (not JSON)
		return { text: trimmed, by: null };
	}
  
	// Non-string input
	return { text: null, by: null };
}

module.exports = {
	DB_FIELDS,
	attributeCategories,
	toProperCase,
	toDateObject,
	ensureEnvVars,
	loadAttributeMapping,
	loadFieldMapping,
	loadRelationsMapping,
	getRelationByChildAndFK,
	buildDynamicWhereClause,
	bulkInsertAttributes,
	fetchCriticalIds,
	buildEffectiveMapping,
	UserIdCache,
	fetchExistingAndInsertNewAttributes,
	processTasksAndAssignAttributes
};