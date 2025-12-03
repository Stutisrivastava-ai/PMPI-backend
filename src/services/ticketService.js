const Logger = require('../../Logger');
const logger = Logger.getInstance('ticketService');
const dbUtil = require('@wmp-pmpi/pmpi-db');
const { Ticket, TicketUser, Project, TicketAttribute, TicketComment, TicketWorklogs, TicketHistory, Files, TicketRelationship } = dbUtil.getDbServices();
const { users, projects, ticket_attributes, tickets } = dbUtil.getDbModels();
const Sequelize = require('sequelize');
const { Op } = require('sequelize');
const { TICKET_ATTRIBUTE_TYPES, FILE_STATUS, USER_STATUS, ERROR_MESSAGES, SUCCESS_MESSAGES, BULK_ACTION_CATEGORIES, TICKET_HISTORY_ACTIONS } = require('../utils/constants');
const { getAccessUrlByKey } = require('./fmsService');
const { formatTicketNumber } = require('../utils/common');

/**
 * Append status to project's status_order
 * @param {string} project_id - Project ID
 * @param {string} status_id - Status UUID to append
 */
async function appendStatusToOrder(project_id, status_id) {
	try {
		const project = await Project.getProjectDetailByQuery({ 
			attributes: ['status_order'], 
			where: { id: project_id } 
		});
		if (project) {
			const currentOrder = project.status_order || [];
			await Project.updateProjectDetailsByQuery(
				{ where: { id: project_id } },
				{ status_order: [...currentOrder, status_id] }
			);
		}
	} catch (err) {
		logger.error('ticketService.js: appendStatusToOrder() error: ', err);
		throw err;
	}
}

/**
 * Remove status from project's status_order
 * @param {string} project_id - Project ID
 * @param {string} status_id - Status UUID to remove
 */
async function removeStatusFromOrder(project_id, status_id) {
	try {
		const project = await Project.getProjectDetailByQuery({ 
			attributes: ['status_order'], 
			where: { id: project_id } 
		});
		if (project && project.status_order) {
			const updatedOrder = project.status_order.filter(id => id !== status_id);
			await Project.updateProjectDetailsByQuery(
				{ where: { id: project_id } },
				{ status_order: updatedOrder }
			);
		}
	} catch (err) {
		logger.error('ticketService.js: removeStatusFromOrder() error: ', err);
	}
}

/**
 * Update project's status order
 * @param {string} project_id - Project ID
 * @param {Array<string>} status_order - New status order array
 */
async function updateStatusOrder(project_id, status_order) {
	try {
		await Project.updateProjectDetailsByQuery(
			{ where: { id: project_id } },
			{ status_order }
		);
		return { message: SUCCESS_MESSAGES.STATUS_ORDER_UPDATED_SUCCESS };
	} catch (err) {
		logger.error('ticketService.js: updateStatusOrder() error: ', err);
		throw err;
	}
}

/**
 * Process attachments and refresh URLs if expired
 * Checks expiry and regenerates Azure blob URLs when needed
 */
async function processAttachments(entity, updateService) {
	if (!entity.attachments || !Array.isArray(entity.attachments)) return entity;
  
	try {
		const now = new Date();
		const lastDownloadedAt = entity.last_downloaded_at;
    
		// Check if URLs need refresh (if last_downloaded_at is past current time)
		if (!lastDownloadedAt || now > new Date(lastDownloadedAt)) {
			const processedAttachments = await Promise.all(
				entity.attachments.map(async (attachment) => {
					try {
						const urlResult = await getAccessUrlByKey(attachment.key);
						return {
							...attachment,
							url: urlResult.url
						};
					} catch (error) {
						logger.error(`ticketService.js: processAttachments() error: ${ERROR_MESSAGES.ATTACHMENT_URL_GENERATION_FAILED(attachment.key)}:`, error);
						return attachment;
					}
				})
			);
      
			// Update ticket with new URLs and extend expiry by 24 hours
			const updateData = {
				attachments: processedAttachments,
				last_downloaded_at: new Date(now.getTime() + (24 * 60 * 60 * 1000))
			};
      
			await updateService({ where: { id: entity.id } }, updateData);
			entity.attachments = processedAttachments;
		}
	} catch (error) {
		logger.error(`ticketService.js: processAttachments() error: ${ERROR_MESSAGES.ATTACHMENT_PROCESSING_ERROR}:`, error);
		entity.attachments = [];
	}
  
	return entity;
}

/**
 * Soft delete attachments by updating file status
 * Marks files for cleanup without immediate deletion
 */
async function softDeleteAttachments(attachments) {
	if (!Array.isArray(attachments) || attachments.length === 0) return;

	try {
		// Extract keys from attachments
		const keys = attachments.map(att => att.key).filter(Boolean);
		if (keys.length > 0) {
			// Update matching files by key
			await Files.updateFileDetailsByQuery(
				{
					where: { key: keys }
				},
				{
					status: FILE_STATUS.SOFT_DELETE,
				}
			);
		}
	} catch (error) {
		logger.error(`ticketService.js: softDeleteAttachments() error: ${ERROR_MESSAGES.ATTACHMENT_SOFT_DELETE_ERROR}:`, error);
	}
}

/**
 * Compare attachments and soft delete removed ones
 * Identifies removed files and marks them for cleanup
 */
async function handleAttachmentChanges(currentAttachments, newAttachments) {
	if (!Array.isArray(currentAttachments) || currentAttachments.length === 0) return;
	if (!Array.isArray(newAttachments)) newAttachments = [];

	try {
		// Get keys from new attachments
		const newKeys = new Set(newAttachments.map(att => att.key).filter(Boolean));
    
		// Find removed attachments (exist in current but not in new)
		const removedAttachments = currentAttachments.filter(att => att.key && !newKeys.has(att.key));
    
		// Soft delete removed attachments
		if (removedAttachments.length > 0) {
			await softDeleteAttachments(removedAttachments);
		}
	} catch (error) {
		logger.error(`ticketService.js: handleAttachmentChanges() error: ${ERROR_MESSAGES.ATTACHMENT_CHANGES_ERROR}:`, error);
	}
}

/**
 * Create ticket history record
 * Maintains audit trail for all ticket operations
 */
async function createTicketHistory(ticket_id, changed_by, action_type, old_value = null, new_value = null, remarks = null) {
	try {
		await TicketHistory.createTicketHistory({
			ticket_id,
			changed_by,
			action_type,
			old_value,
			new_value,
			remarks
		});
	} catch (err) {
		logger.error('ticketService.js: createTicketHistory() error: ', err);
	}
}

/**
 * Creates a new ticket and associates assignees if provided
 * @param {Object} params - The ticket creation parameters
 * @param {string} params.title - The title of the ticket
 * @param {string} params.type_id - The type UUID of the ticket
 * @param {string} params.priority_id - The priority UUID of the ticket
 * @param {string} params.status_id - The status UUID of the ticket
 * @param {string} params.project_id - The ID of the project this ticket belongs to
 * @param {string} params.due_date - Due date of the ticket
 * @param {string} params.start_date - Start date of the ticket
 * @param {string} params.description - Description of the ticket
 * @param {Array<string>} params.assignee - Array of user IDs to assign to ticket
 * @param {string} parent_ticket_id - The UUID of the parent ticket if this is a sub-ticket
 * @param {Array} attachments - Array of attachment objects
 * @param {Array<string>} labels - Array of label UUIDs
 * @returns {Promise<void>}
 */
async function createTicket({ title, type_id, priority_id, status_id, project_id, due_date, start_date, description = '', assignee, parent_ticket_id, attachments, labels, checklist, marked_as_completed, estimate_time_in_minutes }, user_id) {
	try {
		// Generate sequential ticket number for project
		const project = await Project.getProjectDetailByQuery({
			attributes: ['last_ticket_number'],
			where: { id: project_id }
		});
    
		const nextTicketNumber = (project.last_ticket_number || 0) + 1;
    
		// Build ticket data with auto-generated number
		const ticketData = {
			title,
			type_id,
			priority_id,
			status_id,
			project_id,
			end_date: due_date,
			ticket_number: nextTicketNumber,
			start_date,
			description,
			reporter_id: user_id,
			checklist,
			estimate_time_in_minutes
		};

		if (marked_as_completed !== undefined) {
			ticketData.marked_as_completed = marked_as_completed;
		}

		if (attachments && attachments.length > 0) {
			ticketData.attachments = attachments;
		}
    
		if(labels && labels.length > 0) {
			ticketData.labels = labels;
		}
    
		if (parent_ticket_id) {
			ticketData.parent_ticket_id = parent_ticket_id;
		}
    
		// Create ticket record
		const ticket = await Ticket.createTicket(ticketData);

		// Log creation in audit trail
		createTicketHistory(ticket.id, user_id, TICKET_HISTORY_ACTIONS.CREATED, null, {
			title, type_id, priority_id, status_id, project_id, due_date, start_date, description,estimate_time_in_minutes, attachments: attachments || [], labels: labels || []
		}, 'Ticket created');

		// Update project counter for next ticket
		await Project.updateProjectDetailsByQuery(
			{ where: { id: project_id } },
			{ last_ticket_number: nextTicketNumber }
		);

		// Assign users to ticket if provided
		if(assignee && assignee.length > 0) {
			const ticketUsers = assignee.map(userId => ({
				ticket_id: ticket.id,
				user_id: userId
			}));
			await TicketUser.bulkCreateTicketUser(ticketUsers);
		}

		return;
	} catch (err) {
		logger.error('ticketService.js: createTicket() error: ', err);
		throw err;
	}
}

/**
 * Retrieves tickets with pagination and search functionality
 * @param {number} page - Page number for pagination
 * @param {number} limit - Number of items per page
 * @param {string} search - Search term for title, project name, assignee
 * @param {string} status - Status filter
 * @param {string} project_id - Project filter (mandatory)
 * @param {string} priority - Priority filter
 * @param {string} assignee - Assignee filter
 * @param {string} type - Ticket type filter
 * @returns {Promise<Object>} Grouped tickets by status
 */
async function getTickets(page = 1, limit = 15, search, status, project_id, priority, assignee, type, labels) {
	try {
		const offset = (page - 1) * limit;

		// Base where clause for tickets filtered by project
		const baseWhereClause = { project_id , ticket_status: { [Op.ne]: 'SOFT_DELETE' }};

		// Additional filters except status and pagination for count query
		if (priority) baseWhereClause.priority_id = priority;
		if (type) baseWhereClause.type_id = type;

		// Parse labels array if provided
		let labelIds;
		if (labels) {
			labelIds = Array.isArray(labels)
				? labels
				: labels
					.split(',')
					.map((id) => id.trim())
					.filter(Boolean);
			if (labelIds.length > 0) {
				baseWhereClause.labels = { [Op.overlap]: labelIds };
			}
		}

		// Search condition extraction helper
		const createSearchCondition = () => {
			if (!search) return undefined;
			// Extract numeric suffix for ticket number (removing prefix -> this is done because on UI the ticket number includes prefix but on database we are only storing the number), e.g. 'DU-218' -> 218
			const ticketNumberMatch = search.match(/(\d+)$/);
			const searchNum = ticketNumberMatch
				? parseInt(ticketNumberMatch[1])
				: NaN;

			if (!isNaN(searchNum)) {
				return {
					[Op.or]: [
						{ title: { [Op.iLike]: `%${search}%` } }, // search whole string in title as before
						{ ticket_number: searchNum }, // search numeric part in ticket_number
					],
				};
			}
			// Non-numeric, search by title only
			return { title: { [Op.iLike]: `%${search}%` } };
		};

		// Include clause for related models (common)
		const includeClause = [
			{ model: projects, as: 'project', attributes: ['name', 'ticket_number_prefix'] },
			{ model: ticket_attributes, as: 'priority', attributes: ['name'] },
			{ model: ticket_attributes, as: 'status', attributes: ['name'] },
			{ model: ticket_attributes, as: 'type', attributes: ['name'] },
			{
				model: users,
				as: 'users',
				attributes: ['id', 'first_name', 'last_name'],
				through: { attributes: [] },
				required: false
			},
			{
				model: dbUtil.getDbModels().tickets,
				as: 'parent_ticket',
				attributes: ['ticket_number'],
				required: false
			},
		];
		if (assignee) {
			includeClause.push({
				model: dbUtil.getDbModels().ticket_users,
				as: 'assignees',
				where: { user_id: assignee },
				required: true,
				attributes: []
			});
		}

		// Build total count per status query with filters
		let searchNum = null;
		if (search) {
			const ticketNumberMatch = search.match(/(\d+)$/);
			searchNum = ticketNumberMatch ? parseInt(ticketNumberMatch[1]) : null;
		}

		const replacements = {
			project_id,
			priority,
			type,
			assignee,
			searchLike: `%${search}%`,
			searchNum: searchNum,
		};

		// Add individual label parameters for array of labels
		if (labelIds && labelIds.length > 0) {
			labelIds.forEach((labelId, i) => {
				replacements[`label${i}`] = labelId;
			});
		}
		if (status) {
			replacements.status = status;
		}

		// Build the WHERE clauses array (including status conditionally)
		const countWhereClauses = ['t.project_id = :project_id', 't.ticket_status != \'SOFT_DELETE\''];
		if (priority) countWhereClauses.push('t.priority_id = :priority');
		if (type) countWhereClauses.push('t.type_id = :type');
		if (labels && labelIds.length > 0)
			countWhereClauses.push(
				`t.labels && ARRAY[${labelIds
					.map((_, i) => `:label${i}`)
					.join(',')}]::uuid[]`
			);
		if (assignee)
			countWhereClauses.push(
				'EXISTS (SELECT 1 FROM ticket_users tu WHERE tu.ticket_id = t.id AND tu.user_id = :assignee)'
			);
		if (search) {
			if (searchNum !== null) {
				countWhereClauses.push(
					'(t.title ILIKE :searchLike OR t.ticket_number = :searchNum)'
				);
			} else {
				countWhereClauses.push('t.title ILIKE :searchLike');
			}
		}
		if (status) countWhereClauses.push('t.status_id = :status');

		const totalCounts = await dbUtil.getQueryHelper().query(
			`SELECT t.status_id, ta.name as status_name, COUNT(t.id) as count
       FROM tickets t
       JOIN ticket_attributes ta ON t.status_id = ta.id
       WHERE ${countWhereClauses.join(' AND ')}
       GROUP BY t.status_id, ta.name`,
			{
				replacements,
				type: dbUtil.getDbUtils().Connection.getDbInstance().QueryTypes.SELECT,
			}
		);

		// Total ticket count over project (no filters except project_id)
		const totalTicketCountResult = await Ticket.getTicketDetailsByQuery({
			attributes: [[Sequelize.fn('COUNT', Sequelize.col('id')), 'total_count']],
			where: { project_id, ticket_status: { [Op.ne]: 'SOFT_DELETE' } },
		});
		const totalTicketCount =
      totalTicketCountResult[0]?.dataValues?.total_count || 0;

		// Initialize groupedTickets with counts
		const groupedTickets = {};
		totalCounts.forEach(({ status_name, count }) => {
			groupedTickets[status_name || 'Unknown Status'] = {
				total: parseInt(count),
				tickets: [],
			};
		});

		// Fetch tickets pagination per status group using Promise.all for parallel execution
		const statusPromises = totalCounts.map(
			async ({ status_id, status_name }) => {
				const name = status_name || 'Unknown Status';
				const statusWhereClause = { ...baseWhereClause };

				// Apply search filters if present
				if (search) {
					const searchCondition = createSearchCondition();
					if (searchCondition[Op.or]) {
						statusWhereClause[Op.or] = searchCondition[Op.or];
					} else {
						Object.assign(statusWhereClause, searchCondition);
					}
				}

				// Apply status filter or restrict to current status_id in loop
				if (status) {
					// If a status filter is applied (user wants tickets of one status only)
					if (status_id === status) {
						// For the status group matching the filter, set where condition to that status
						statusWhereClause.status_id = status;
					} else {
						// For all other status groups, no tickets will be fetched (empty array)
						return { name, tickets: [] };
					}
				} else {
					// If no status filter is applied, fetch tickets for the current status group
					statusWhereClause.status_id = status_id;
				}

				// Fetch paginated tickets per status group
				const statusTickets = await Ticket.getTicketDetailsByQuery({
					attributes: [
						'id',
						'title',
						'end_date',
						'ticket_number',
						'created_at',
						'marked_as_completed',
						'estimate_time_in_minutes',
						[
							Sequelize.literal(`(
              SELECT COUNT(*) FROM tickets AS sub_tickets WHERE sub_tickets.parent_ticket_id = tickets.id and sub_tickets.ticket_status != 'SOFT_DELETE'
            )`),
							'sub_task_count',
						],
						[
							Sequelize.literal(`(
              SELECT json_agg(jsonb_build_object('id', ta.id, 'name', ta.name, 'colour', ta.colour))
              FROM ticket_attributes ta WHERE ta.id = ANY(tickets.labels)
            )`),
							'labelObjects',
						],
						[
							Sequelize.literal(`(
              SELECT json_agg(jsonb_build_object(
                'id', related_id,
                'title', related_title,
                'ticket_number', related_ticket_number,
                'project_prefix', project_prefix,
                'project_name', project_name,
                'relationship_type', rel_name,
                'relationship_type_id', rel_type_id,
                'relationship_id', rel_id
              ))
              FROM (
                SELECT tr.related_ticket_id as related_id, rt.title as related_title, rt.ticket_number as related_ticket_number, rp.ticket_number_prefix as project_prefix, rp.name as project_name, rta.name as rel_name, rta.id as rel_type_id, tr.id as rel_id
                FROM ticket_relationships tr
                JOIN tickets rt ON tr.related_ticket_id = rt.id
                JOIN projects rp ON rt.project_id = rp.id
                JOIN ticket_attributes rta ON tr.relationship_type_id = rta.id
                WHERE tr.ticket_id = tickets.id AND rt.ticket_status != 'SOFT_DELETE'
                UNION ALL
                SELECT tr.ticket_id as related_id, rt.title as related_title, rt.ticket_number as related_ticket_number, rp.ticket_number_prefix as project_prefix, rp.name as project_name, inv_rta.name as rel_name, inv_rta.id as rel_type_id, tr.id as rel_id
                FROM ticket_relationships tr
                JOIN tickets rt ON tr.ticket_id = rt.id
                JOIN projects rp ON rt.project_id = rp.id
                JOIN ticket_attributes rta ON tr.relationship_type_id = rta.id
                JOIN ticket_attributes inv_rta ON rta.inverse_id = inv_rta.id
                WHERE tr.related_ticket_id = tickets.id AND rt.ticket_status != 'SOFT_DELETE'
              ) combined_relations
            )`),
							'linkedTickets',
						],
					],
					include: includeClause,
					where: statusWhereClause,
					order: [['created_at', 'DESC']],
					limit,
					offset,
				});

				// Map tickets for this status
				const tickets = statusTickets.map((ticket) => {
					const ticketData = {
						id: ticket.id,
						title: ticket.title,
						due_date: ticket.end_date,
						priority: ticket.priority ? ticket.priority.name : null,
						project: ticket.project ? ticket.project.name : null,
						ticket_number: formatTicketNumber(
							ticket.project?.ticket_number_prefix,
							ticket.project?.name,
							ticket.ticket_number
						),
						labels: ticket.dataValues?.labelObjects || [],
						linked_tickets: (() => {
							const linkedTickets = ticket.dataValues?.linkedTickets || [];
							const grouped = {};
							linkedTickets.forEach(link => {
								if (!grouped[link.relationship_type]) {
									grouped[link.relationship_type] = {
										relationship_type_id: link.relationship_type_id,
										tickets: []
									};
								}
								const { formatTicketNumber } = require('../utils/common');
								grouped[link.relationship_type].tickets.push({ 
									id: link.id, 
									title: link.title, 
									ticket_number: formatTicketNumber(link.project_prefix, link.project_name, link.ticket_number),
									relationship_id: link.relationship_id
								});
							});
							return grouped;
						})(),
						marked_as_completed: ticket.marked_as_completed,
						estimate_time_in_minutes: ticket.estimate_time_in_minutes,
						assignee: ticket.users && ticket.users.length > 0
							? `${ticket.users[0].first_name || ''} ${ticket.users[0].last_name || ''}`.trim()
							: '',
						sub_task_count: parseInt(ticket.dataValues?.sub_task_count || 0)
					};
					if (ticket.parent_ticket) {
						ticketData.parent_ticket_number = formatTicketNumber(
							ticket.project?.ticket_number_prefix,
							ticket.project?.name,
							ticket.parent_ticket.ticket_number
						);
					}
					return ticketData;
				});

				return { name, tickets };
			}
		);

		// Execute all status queries in parallel with error handling
		const statusResults = await Promise.allSettled(statusPromises);

		// Assign results to groupedTickets, handling any failures
		statusResults.forEach((result, index) => {
			if (result.status === 'fulfilled') {
				const { name, tickets } = result.value;
				groupedTickets[name].tickets = tickets;
			} else {
				logger.error(
					`Failed to fetch tickets for status group ${index}:`,
					result.reason
				);
				// Keep empty tickets array for failed status groups
			}
		});
		return { groupedTickets, totalTicketCount };
	} catch (err) {
		logger.error('ticketService.js: getTickets() error: ', err);
		throw err;
	}
}

/**
 * This function is use to get project dropdowns including id, name for ticket form and filters
 * @param {*} user_id 
 * @returns 
 */
const getProjectDropdowns = async(user_id) => {
	try{
		// Fetch user's accessible projects
		const userProjects = await dbUtil.getQueryHelper().query(
			`SELECT p.id, p.name FROM projects p 
       JOIN project_users pu ON p.id = pu.project_id 
       WHERE pu.user_id = :user_id`,
			{
				replacements: { user_id },
				type: dbUtil.getDbUtils().Connection.getDbInstance().QueryTypes.SELECT
			}
		);
		return userProjects.map(p => ({ id: p.id, name: p.name }));
	} catch(error){
		logger.error('ticketService.js: getProjectDropdowns() error: ', error);
		throw error;
	}
};

/**
 * Get SQL query for dropdown data
 */
// eslint-disable-next-line no-unused-vars
function getDropdownsQuery(typeCategory, priorityCategory, statusCategory, labels_category) {
	return `
    SELECT 
      (
        SELECT JSON_AGG(
          JSON_BUILD_OBJECT(
            'id', id,
            'name', name,
            'status', CASE WHEN project_id IS NULL THEN 'DEFAULT' ELSE NULL END
          ) ORDER BY name
        )
        FROM ticket_attributes 
        WHERE category = :type_category 
          AND (project_id IS NULL OR project_id = :project_id)
      ) AS type,
      (
        SELECT JSON_AGG(
          JSON_BUILD_OBJECT(
            'id', id,
            'name', name,
            'status', CASE WHEN project_id IS NULL THEN 'DEFAULT' ELSE NULL END
          ) ORDER BY name
        )
        FROM ticket_attributes 
        WHERE category = :priority_category 
          AND (project_id IS NULL OR project_id = :project_id)
      ) AS priority,
      (
        SELECT JSON_AGG(
          JSON_BUILD_OBJECT(
            'id', ta.id,
            'name', ta.name,
            'status', CASE WHEN ta.project_id IS NULL THEN 'DEFAULT' ELSE NULL END
          )
          ORDER BY 
            COALESCE(array_position(p.status_order, ta.id), 999),
            ta.created_at
        )
        FROM ticket_attributes ta
        LEFT JOIN (SELECT id, status_order FROM projects WHERE id = :project_id) p ON 1=1
        WHERE ta.category = :status_category 
          AND (ta.project_id IS NULL OR ta.project_id = :project_id)
      ) AS status,
      (
        SELECT JSON_AGG(
          JSON_BUILD_OBJECT(
            'id', id,
            'name', name,
            'colour', colour,
            'status', CASE WHEN project_id IS NULL THEN 'DEFAULT' ELSE NULL END
          ) ORDER BY name
        )
        FROM ticket_attributes 
        WHERE category = :labels_category 
          AND (project_id IS NULL OR project_id = :project_id)
      ) AS labels,
      (
        SELECT JSON_AGG(
          JSON_BUILD_OBJECT(
            'id', id,
            'name', name,
            'colour', colour
          ) ORDER BY name
        )
        FROM ticket_attributes 
        WHERE category = :relationship_category 
          AND (project_id IS NULL OR project_id = :project_id)
      ) AS relationship_types,
      (
        SELECT JSON_AGG(
          JSON_BUILD_OBJECT(
            'id', u.id,
            'name', CASE 
              WHEN u.last_name IS NOT NULL AND u.last_name != '' 
              THEN CONCAT(u.first_name, ' ', u.last_name)
              ELSE u.first_name 
            END
          ) ORDER BY u.first_name
        )
        FROM users u 
        JOIN project_users pu ON u.id = pu.user_id 
        WHERE pu.project_id = :project_id AND u.status = :status
      ) AS assignees
  `;
}

/**
 * Get dropdown data for ticket forms
 * @param {string} project_id - The ID of the project
 * @returns {Promise<Object>} Object containing type, priority, status, and assignees options
 */
async function getDropdowns(project_id) {
	try {
		const query = getDropdownsQuery();
		const result = await dbUtil.getQueryHelper().query(query, {
			replacements: { 
				project_id, 
				status: USER_STATUS.ACTIVE,
				type_category: TICKET_ATTRIBUTE_TYPES.TYPE,
				priority_category: TICKET_ATTRIBUTE_TYPES.PRIORITY,
				status_category: TICKET_ATTRIBUTE_TYPES.STATUS,
				labels_category: TICKET_ATTRIBUTE_TYPES.LABELS,
				relationship_category: TICKET_ATTRIBUTE_TYPES.RELATIONSHIP_TYPE
			},
			type: dbUtil.getDbUtils().Connection.getDbInstance().QueryTypes.SELECT
		});

		const data = result[0];

		return {
			type: data.type || [],
			priority: data.priority || [],
			status: data.status || [],
			labels: data.labels || [],
			relationship_types: data.relationship_types || [],
			assignees: data.assignees || []
		};
	} catch (err) {
		logger.error('ticketService.js: getDropdowns() error: ', err);
		throw err;
	}
}

/**
 * Updates an existing ticket and its assignees
 * @param {string} id - The ID of the ticket to update
 * @param {Object} params - The ticket update parameters
 * @param {string} params.title - Updated title of the ticket
 * @param {string} params.type_id - Updated type UUID of the ticket
 * @param {string} params.priority_id - Updated priority UUID of the ticket
 * @param {string} params.status_id - Updated status UUID of the ticket
 * @param {string} params.due_date - Updated due date of the ticket
 * @param {string} params.start_date - Updated start date of the ticket
 * @param {string} params.description - Updated description of the ticket
 * @param {Array<string>} params.assignee - Updated array of user IDs to assign to ticket
 * @param {Array<string>} params.labels - Updated array of label UUIDs
 * @returns {Promise<Object>} Updated ticket object
 */
async function updateTicket(id, { title, type_id, priority_id, status_id, due_date, start_date, description, assignee, attachments, labels, checklist, marked_as_completed, estimate_time_in_minutes }, user_id) {
	try {
		// Get current ticket data for history
		const currentTicket = await Ticket.getTicketDetailByQuery({ where: { id } });
    
		// Process attachment updates (soft delete removed files)
		if (attachments !== undefined) {
			await handleAttachmentChanges(currentTicket.attachments, attachments);
		}
		// Build update object with provided fields
		const updateData = {};
		if (title) updateData.title = title;
		if (type_id) updateData.type_id = type_id;
		if (priority_id) updateData.priority_id = priority_id;
		if (status_id) updateData.status_id = status_id;
		if (due_date) updateData.end_date = due_date;
		if (start_date) updateData.start_date = start_date;
		if (description) updateData.description = description;
		if (attachments !== undefined) {
			updateData.attachments = attachments;
		}
		if (labels !== undefined) {
			updateData.labels = labels;
		}
		if(checklist !== undefined){
			updateData.checklist = checklist;
		}
		if (marked_as_completed !== undefined) {
			updateData.marked_as_completed = marked_as_completed;
		}
		if (estimate_time_in_minutes !== undefined) {
			updateData.estimate_time_in_minutes = estimate_time_in_minutes;
		}

		// Apply updates to ticket
		await Ticket.updateTicketDetailsByQuery({ where: { id } }, updateData);

		// Log changes in audit trail
		const oldValues = {
			title: currentTicket.title,
			type_id: currentTicket.type_id,
			priority_id: currentTicket.priority_id,
			status_id: currentTicket.status_id,
			due_date: currentTicket.due_date,
			start_date: currentTicket.start_date,
			description: currentTicket.description,
			estimate_time_in_minutes: currentTicket.estimate_time_in_minutes
		};
    
		// Only include attachments in history if they're being updated
		if (attachments !== undefined) {
			oldValues.attachments = currentTicket.attachments || [];
		}
		// Only include labels in history if they're being updated
		if (labels !== undefined) {
			oldValues.labels = currentTicket.labels || [];
		}

		// Only include checklist in history if they're being updated
		if(checklist !== undefined){
			oldValues.checklist = currentTicket.checklist;
		}

		// Only include marked_as_completed in history if it's being updated
		if (marked_as_completed !== undefined) {
			oldValues.marked_as_completed = currentTicket.marked_as_completed;
		}

		createTicketHistory(
			id,
			user_id,
			TICKET_HISTORY_ACTIONS.UPDATED,
			oldValues,
			updateData,
			'Ticket updated'
		);

		// Update ticket assignees if provided
		if (assignee) {
			// Clear current assignments
			await TicketUser.deleteTicketUserDetailsByQuery({ where: { ticket_id: id } });
      
			// Set new assignments
			if (assignee.length > 0) {
				const ticketUsers = assignee.map(userId => ({
					ticket_id: id,
					user_id: userId
				}));
				await TicketUser.bulkCreateTicketUser(ticketUsers);
			}
		}

		return { message: SUCCESS_MESSAGES.TICKET_UPDATED_SUCCESS };
	} catch (err) {
		logger.error('ticketService.js: updateTicket() error: ', err);
		throw err;
	}
}

/**
 * Deletes a ticket and its associated data
 * @param {string} id - The ID of the ticket to delete
 * @returns {Promise<Object>} Success message
 */
async function deleteTicket(id) {
	try {
		// Soft Delete ticket (cascade will handle relationships)
		await Ticket.updateTicketDetailsByQuery(
			{ 
				where: { id }
			},
			{
				ticket_status: TICKET_HISTORY_ACTIONS.SOFT_DELETED,
				deleted_at: new Date()
			} 
		);
		return { message: SUCCESS_MESSAGES.TICKET_DELETED_SUCCESS };
	} catch (err) {
		logger.error('ticketService.js: deleteTicket() error: ', err);
		throw err;
	}
}

/**
 * Create or update dropdown option (upsert)
 * @param {string} id - Optional dropdown ID (for update)
 * @param {Object} params - Dropdown parameters
 * @param {string} params.name - Name of the dropdown option
 * @param {string} params.category - Category (type, priority, status, labels)
 * @param {string} params.colour - Color for labels (mandatory for labels category)
 * @returns {Promise<Object>} Created/updated dropdown option
 */
async function upsertDropdown(id, { name, category, project_id, colour }) {
	try {
		if (!Object.values(TICKET_ATTRIBUTE_TYPES).includes(category)) {
			throw new Error(ERROR_MESSAGES.INVALID_CATEGORY);
		}
    
		// Validate color is provided for labels
		if (category === TICKET_ATTRIBUTE_TYPES.LABELS && !colour) {
			throw new Error(ERROR_MESSAGES.COLOUR_REQUIRED_FOR_LABELS);
		}
    
		const updateData = { name, category };
		if (colour) updateData.colour = colour;
    
		if (id) { // for existing attributes
			await TicketAttribute.updateTicketAttributeDetailsByQuery({ 
				where: { 
					id,
					project_id: {
						[Op.not]: null
					}
				}
			}, updateData);
			return { message: SUCCESS_MESSAGES.DROPDOWN_UPDATED_SUCCESS };
		} else {
			const dropdown = await TicketAttribute.createTicketAttribute({ ...updateData, project_id });
			
			// If creating a status, append to project's status_order
			if (category === TICKET_ATTRIBUTE_TYPES.STATUS && project_id) {
				await appendStatusToOrder(project_id, dropdown.id);
			}
			
			return dropdown;
		}
	} catch (err) {
		logger.error('ticketService.js: upsertDropdown() error: ', err);
		throw err;
	}
}

/**
 * Delete a dropdown option
 * @param {string} id - Dropdown ID
 * @returns {Promise<Object>} Success message
 */
async function deleteDropdown(id) {
	try {
		// Get the attribute details before deletion
		const attribute = await TicketAttribute.getTicketAttributeDetailByQuery({ where: { id } });
		
		await TicketAttribute.deleteTicketAttributeDetailsByQuery({ 
			where: { 
				id,
				project_id: {
					[Op.not]: null
				}
			} 
		});
		
		// If deleting a status, remove from project's status_order
		if (attribute?.category === TICKET_ATTRIBUTE_TYPES.STATUS && attribute.project_id) {
			await removeStatusFromOrder(attribute.project_id, id);
		}
		
		return { message: SUCCESS_MESSAGES.DROPDOWN_DELETED_SUCCESS };
	} catch (err) {
		logger.error('ticketService.js: deleteDropdown() error: ', err);
		throw err;
	}
}

/**
 * Create a new comment for a ticket
 * @param {string} ticket_id - The ID of the ticket
 * @param {string} comment - The comment text
 * @param {string} user_id - The ID of the user creating the comment
 * @param {Array} attachments - Array of attachment objects
 * @returns {Promise<Object>} Created comment
 */
async function createComment(ticket_id, comment, user_id, attachments) {
	try {
		// Build comment data
		const commentData = {
			ticket_id,
			comment,
			user_id
		};
    
		// Add attachments if provided
		if (attachments && attachments.length > 0) {
			commentData.attachments = attachments;
		}
    
		// Create comment record
		await TicketComment.createTicketComment(commentData);
    
		// Log comment in audit trail
		createTicketHistory(ticket_id, user_id, TICKET_HISTORY_ACTIONS.COMMENT_ADDED, null, { comment }, 'Comment added');
    
		return;
	} catch (err) {
		logger.error('ticketService.js: createComment() error: ', err);
		throw err;
	}
}

/**
 * Get comments for a ticket
 * @param {string} ticket_id - The ID of the ticket
 * @returns {Promise<Array>} Array of comments
 */
async function getComments(ticket_id) {
	try {
		const comments = await TicketComment.getTicketCommentDetailsByQuery({
			where: { ticket_id },
			include: [{
				model: users,
				as: 'user',
				attributes: ['first_name', 'last_name']
			}],
			order: [['created_at', 'DESC']]
		});
    
		const processedComments = await Promise.all(
			comments.map(async (comment) => {
				await processAttachments(comment, TicketComment.updateTicketCommentDetailsByQuery.bind(TicketComment));
				return {
					comment_id: comment.id,
					user_id: comment.user_id,
					comment: comment.comment,
					attachments: comment.attachments || [],
					created_at: comment.created_at,
					user_name: comment.user ? `${comment.user.first_name}${comment.user.last_name ? ' ' + comment.user.last_name : ''}` : null
				};
			})
		);
    
		return processedComments;
	} catch (err) {
		logger.error('ticketService.js: getComments() error: ', err);
		throw err;
	}
}

/**
 * Delete a comment
 * @param {string} comment_id - The ID of the comment to delete
 * @returns {Promise<Object>} Success message
 */
async function deleteComment(comment_id, user_id) {
	try {
		// Get current comment for history
		const currentComment = await TicketComment.getTicketCommentDetailByQuery({ where: { id: comment_id } });
    
		// Clean up comment attachments
		if (currentComment?.attachments?.length > 0) {
			await softDeleteAttachments(currentComment.attachments);
		}
    
		// Delete comment record
		await TicketComment.deleteTicketCommentDetailsByQuery({ where: { id: comment_id } });
    
		// Log deletion in audit trail
		createTicketHistory(currentComment.ticket_id, user_id, TICKET_HISTORY_ACTIONS.COMMENT_DELETED, 
			{ comment: currentComment.comment }, null, 'Comment deleted');
    
		return { message: SUCCESS_MESSAGES.COMMENT_DELETED_SUCCESS };
	} catch (err) {
		logger.error('ticketService.js: deleteComment() error: ', err);
		throw err;
	}
}

/**
 * Update a comment
 * @param {string} comment_id - The ID of the comment to update
 * @param {string} comment - The updated comment text
 * @param {Array} attachments - Updated attachments array
 */
async function updateComment(comment_id, comment, user_id, attachments) {
	try {
		// Get current comment for history
		const currentComment = await TicketComment.getTicketCommentDetailByQuery({ where: { id: comment_id } });
    
		// Process attachment changes
		if (attachments !== undefined) {
			await handleAttachmentChanges(currentComment.attachments, attachments);
		}
    
		// Build update data
		const updateData = {};
		if (comment) updateData.comment = comment;
		if (attachments !== undefined) updateData.attachments = attachments;
    
		// Apply comment updates
		await TicketComment.updateTicketCommentDetailsByQuery({ where: { id: comment_id } }, updateData);
    
		// Log update in audit trail
		createTicketHistory(currentComment.ticket_id, user_id, TICKET_HISTORY_ACTIONS.COMMENT_UPDATED, 
			{ comment: currentComment.comment }, { comment }, 'Comment updated');
    
		return { message: SUCCESS_MESSAGES.COMMENT_UPDATED_SUCCESS };
	} catch (err) {
		logger.error('ticketService.js: updateComment() error: ', err);
		throw err;
	}
}

/**
 * Create a work log for a ticket
 * @param {string} ticket_id - The ID of the ticket
 * @param {string} log_date - The date of the work log
 * @param {string} description - Description of the work done
 * @param {number} time_spent - Time spent in minutes
 * @param {string} user_id - The ID of the user creating the work log
 */
async function createWorkLog(ticket_id, log_date, description, time_spent, user_id) {
	try {
		// Create work log record
		await TicketWorklogs.createTicketWorkLog({
			ticket_id,
			log_date,
			description,
			time_spent_minutes: time_spent,
			user_id
		});
    
		// Log work entry in audit trail
		createTicketHistory(ticket_id, user_id, TICKET_HISTORY_ACTIONS.WORKLOG_ADDED, null, { log_date, description, time_spent }, 'Work log added');
    
		return;
	} catch (err) {
		logger.error('ticketService.js: createWorkLog() error: ', err);
		throw err;
	}
}

/**
 * Get ticket summary with time tracking and comments
 * @param {string} ticket_id - The ID of the ticket
 * @returns {Promise<Object>} Ticket summary with time tracking data
 */
async function getTicketSummary(ticket_id) {
	try {
		// Get work logs
		const workLogs = await TicketWorklogs.getTicketWorkLogDetailsByQuery({
			where: { ticket_id },
			include: [{ model: users, as: 'user', attributes: ['first_name', 'last_name'] }],
			order: [['log_date', 'DESC']]
		});

		// Calculate total time spent
		const totalMinutes = workLogs.reduce((sum, log) => sum + (log.time_spent_minutes || 0), 0);
		const totalHours = Math.floor(totalMinutes / 60);
		const remainingMinutes = totalMinutes % 60;
		const totalTimeFormatted = `${totalHours}h ${remainingMinutes}m`;

		// Calculate current week's time
		const startOfWeek = new Date();
		startOfWeek.setDate(startOfWeek.getDate() - startOfWeek.getDay());
		const weeklyMinutes = workLogs
			.filter(log => new Date(log.log_date) >= startOfWeek)
			.reduce((sum, log) => sum + (log.time_spent_minutes || 0), 0);
		const weeklyHours = Math.floor(weeklyMinutes / 60);
		const weeklyRemainingMinutes = weeklyMinutes % 60;
		const weeklyTimeFormatted = `${weeklyHours}h ${weeklyRemainingMinutes}m`;

		// Calculate daily average across working days
		const uniqueDays = [...new Set(workLogs.map(log => new Date(log.log_date).toDateString()))];
		const avgMinutesPerDay = uniqueDays.length > 0 ? Math.round(totalMinutes / uniqueDays.length) : 0;
		const avgHours = Math.floor(avgMinutesPerDay / 60);
		const avgRemainingMinutes = avgMinutesPerDay % 60;
		const avgTimeFormatted = `${avgHours}h ${avgRemainingMinutes}m`;

		// Format work logs
		const formattedWorkLogs = workLogs.map(log => ({
			user_name: log.user ? `${log.user.first_name}${log.user.last_name ? ' ' + log.user.last_name : ''}` : null,
			log_date: log.log_date,
			log_id: log.id,
			user_id: log.user_id,
			message: log.description,
			time_spent: `${Math.floor(log.time_spent_minutes / 60)}h ${log.time_spent_minutes % 60}m`
		}));

		return {
			total_time_spent: totalTimeFormatted,
			weekly_time_spent: weeklyTimeFormatted,
			average_time_per_day: avgTimeFormatted,
			work_logs: formattedWorkLogs
		};
	} catch (err) {
		logger.error('ticketService.js: getTicketSummary() error: ', err);
		throw err;
	}
}

/**
 * Update a work log
 * @param {string} worklog_id - The ID of the work log to update
 * @param {string} log_date - The updated date of the work log
 * @param {string} description - Updated description of the work done
 * @param {number} time_spent - Updated time spent in minutes
 * @returns {Promise<Object>} Success message
 */
async function updateWorkLog(worklog_id, log_date, description, time_spent, user_id) {
	try {
		// Get current worklog for history
		const currentWorklog = await TicketWorklogs.getTicketWorkLogDetailByQuery({ where: { id: worklog_id } });
    
		const updateData = {};
		if (log_date) updateData.log_date = log_date;
		if (description) updateData.description = description;
		if (time_spent) updateData.time_spent_minutes = time_spent;
    
		await TicketWorklogs.updateTicketWorkLogDetailsByQuery({ where: { id: worklog_id } }, updateData);
    
		// Create ticket history
		const oldValues = {
			log_date: currentWorklog.log_date,
			description: currentWorklog.description,
			time_spent: currentWorklog.time_spent_minutes
		};
		createTicketHistory(currentWorklog.ticket_id, user_id, TICKET_HISTORY_ACTIONS.WORKLOG_UPDATED, oldValues, updateData, 'Work log updated');
    
		return { message: SUCCESS_MESSAGES.WORKLOG_UPDATED_SUCCESS };
	} catch (err) {
		logger.error('ticketService.js: updateWorkLog() error: ', err);
		throw err;
	}
}

/**
 * Delete a work log
 * @param {string} worklog_id - The ID of the work log to delete
 * @param {string} user_id - The ID of the user deleting the work log
 * @returns {Promise<Object>} Success message
 */
async function deleteWorkLog(worklog_id, user_id) {
	try {
		// Get current worklog for history
		const currentWorklog = await TicketWorklogs.getTicketWorkLogDetailByQuery({ where: { id: worklog_id } });
    
		if (!currentWorklog) {
			throw new Error(ERROR_MESSAGES.WORKLOG_NOT_FOUND);
		}
    
		await TicketWorklogs.deleteTicketWorkLogDetailsByQuery({ where: { id: worklog_id } });
    
		// Create ticket history
		createTicketHistory(currentWorklog.ticket_id, user_id, TICKET_HISTORY_ACTIONS.WORKLOG_DELETED, 
			{ log_date: currentWorklog.log_date, description: currentWorklog.description, time_spent: currentWorklog.time_spent_minutes }, 
			null, 'Work log deleted');
    
		return { message: SUCCESS_MESSAGES.WORKLOG_DELETED_SUCCESS };
	} catch (err) {
		logger.error('ticketService.js: deleteWorkLog() error: ', err);
		throw err;
	}
}

/**
 * Get ticket history for UI display
 * @param {string} ticket_id - The ID of the ticket
 * @returns {Promise<Array>} Formatted ticket history
 */
async function getTicketHistory(ticket_id) {
	try {
		const history = await TicketHistory.getTicketHistoryDetailsByQuery({
			where: { ticket_id },
			include: [{ model: users, as: 'user', attributes: ['first_name', 'last_name'] }],
			order: [['created_at', 'DESC']]
		});

		return history.map(record => {
			let message = '';
			const userName = record.user ? `${record.user.first_name}${record.user.last_name ? ' ' + record.user.last_name : ''}` : 'Unknown User';
      
			switch (record.action_type) {
			case TICKET_HISTORY_ACTIONS.CREATED:
				message = `${userName} created the ticket`;
				break;
			case TICKET_HISTORY_ACTIONS.UPDATED: {
				const changes = [];
				// Check for linked tickets
				if (record.new_value?.linked_tickets) {
					message = `${userName} linked ${record.new_value.linked_tickets.length} ticket(s)`;
					break;
				}

				// Only show fields that actually changed
				if (record.new_value?.title && record.old_value?.title !== record.new_value.title) {
					changes.push(`title : "${record.new_value.title}"`);
				}
				if (record.new_value?.description && (record.old_value?.description || '') !== record.new_value.description) {
					changes.push(`description : "${record.new_value.description}"`);
				}
				if (record.new_value?.status_id && record.old_value?.status_id !== record.new_value.status_id) {
					changes.push('status');
				}
				if (record.new_value?.priority_id && record.old_value?.priority_id !== record.new_value.priority_id) {
					changes.push('priority');
				}
				if (record.new_value?.type_id && record.old_value?.type_id !== record.new_value.type_id) {
					changes.push('type');
				}
				if (record.new_value?.attachments && JSON.stringify(record.old_value?.attachments || null) !== JSON.stringify(record.new_value.attachments)) {
					changes.push('attachments');
				}
				if (
					record.new_value?.labels !== undefined && JSON.stringify(record.old_value?.labels || null) !== JSON.stringify(record.new_value.labels)
				) {
					changes.push('labels');
				}
				if (
					record.new_value?.marked_as_completed !== undefined && record.old_value?.marked_as_completed !== record.new_value.marked_as_completed
				) {
					if (record.new_value.marked_as_completed) {
						message = `${userName} marked ticket as completed`;
						break;
					} else {
						message = `${userName} marked ticket as incomplete`;
						break;
					}
				}
				message = `${userName} updated ${
					changes.length > 0 ? changes.join(', ') : 'ticket'
				}`;
				break;
			}
			case TICKET_HISTORY_ACTIONS.DELETED:
				message = `${userName} deleted the ticket`;
				break;
			case TICKET_HISTORY_ACTIONS.COMMENT_ADDED:
				message = `${userName} added a comment: "${record.new_value?.comment || ''}"`;
				break;
			case TICKET_HISTORY_ACTIONS.COMMENT_UPDATED:
				message = `${userName} updated a comment`;
				break;
			case TICKET_HISTORY_ACTIONS.COMMENT_DELETED:
				message = `${userName} deleted a comment`;
				break;
			case TICKET_HISTORY_ACTIONS.WORKLOG_ADDED: {
				const timeSpent = record.new_value?.time_spent;
				const timeFormatted = timeSpent ? `${Math.floor(timeSpent / 60)}h ${timeSpent % 60}m` : '';
				message = `${userName} logged ${timeFormatted} of work`;
				break;
			}
			case TICKET_HISTORY_ACTIONS.WORKLOG_UPDATED:
				message = `${userName} updated a work log`;
				break;
			case TICKET_HISTORY_ACTIONS.WORKLOG_DELETED:
				message = `${userName} deleted a work log`;
				break;
			case TICKET_HISTORY_ACTIONS.BULK_UPDATED: {
				const actions = record.new_value?.bulk_actions || [];
				const actionNames = [];
				if (actions.includes('status')) actionNames.push('status');
				if (actions.includes('assignee')) actionNames.push('assignee');
				if (actions.includes('due_date')) actionNames.push('due date');
				let actionText;
				if (actionNames.length === 1) {
					actionText = actionNames[0];
				} else if (actionNames.length === 2) {
					actionText = actionNames.join(' and ');
				} else {
					actionText = actionNames.slice(0, -1).join(', ') + ' and ' + actionNames[actionNames.length - 1];
				}
				message = `${userName} updated ${actionText} using bulk actions`;
				break;
			}
			case TICKET_HISTORY_ACTIONS.BULK_DELETED:
				message = `${userName} deleted the ticket using bulk actions`;
				break;
			case TICKET_HISTORY_ACTIONS.BULK_COMMENT_ADDED:
				message = `${userName} added a comment using bulk actions: "${record.new_value?.comment || ''}"`;
				break;
			case TICKET_HISTORY_ACTIONS.LINK_UPDATED:
				message = `${userName} updated ticket link`;
				break;
			case TICKET_HISTORY_ACTIONS.LINK_DELETED:
				message = `${userName} removed ticket link`;
				break;
			default:
				message = `${userName} performed ${record.action_type}`;
			}

			return {
				id: record.id,
				action_type: record.action_type,
				message,
				user_name: userName,
				created_at: record.createdAt || record.created_at,
			};
		});
	} catch (err) {
		logger.error('ticketService.js: getTicketHistory() error: ', err);
		throw err;
	}
}

/**
 * Get ticket details by ID
 * @param {string} ticket_id - The ID of the ticket
 * @returns {Promise<Object>} Ticket details with related data
 */
async function getTicketById(ticket_id) {
	try {
		const ticket = await Ticket.getTicketDetailByQuery({
			where: { id: ticket_id },
			attributes: [
				'id',
				'title',
				'description',
				'ticket_number',
				'start_date',
				'end_date',
				'attachments',
				'created_at',
				'updated_at',
				'labels',
				'estimate_time_in_minutes',
				'marked_as_completed',
				[
					// Subquery to fetch all label objects as JSON array
					Sequelize.literal(`(
            SELECT json_agg(json_build_object('id', ta.id, 'name', ta.name, 'colour', ta.colour))
            FROM ticket_attributes ta
            WHERE ta.id = ANY("tickets"."labels")
          )`),
					'labelObjects'
				],
				[
					Sequelize.literal(`(
            SELECT json_agg(json_build_object(
              'id', related_id,
              'title', related_title,
              'ticket_number', related_ticket_number,
              'project_prefix', project_prefix,
              'project_name', project_name,
              'relationship_type', rel_name,
              'relationship_type_id', rel_type_id,
              'relationship_id', rel_id
            ))
            FROM (
              SELECT tr.related_ticket_id as related_id, rt.title as related_title, rt.ticket_number as related_ticket_number, rp.ticket_number_prefix as project_prefix, rp.name as project_name, rta.name as rel_name, rta.id as rel_type_id, tr.id as rel_id
              FROM ticket_relationships tr
              JOIN tickets rt ON tr.related_ticket_id = rt.id
              JOIN projects rp ON rt.project_id = rp.id
              JOIN ticket_attributes rta ON tr.relationship_type_id = rta.id
              WHERE tr.ticket_id = "tickets"."id" AND rt.ticket_status != 'SOFT_DELETE'
              UNION ALL
              SELECT tr.ticket_id as related_id, rt.title as related_title, rt.ticket_number as related_ticket_number, rp.ticket_number_prefix as project_prefix, rp.name as project_name, inv_rta.name as rel_name, inv_rta.id as rel_type_id, tr.id as rel_id
              FROM ticket_relationships tr
              JOIN tickets rt ON tr.ticket_id = rt.id
              JOIN projects rp ON rt.project_id = rp.id
              JOIN ticket_attributes rta ON tr.relationship_type_id = rta.id
              JOIN ticket_attributes inv_rta ON rta.inverse_id = inv_rta.id
              WHERE tr.related_ticket_id = "tickets"."id" AND rt.ticket_status != 'SOFT_DELETE'
            ) combined_relations
          )`),
					'linkedTickets'
				],
				'checklist'
			],
			include: [
				{
					model: projects,
					as: 'project',
					attributes: ['id', ['name', 'name'],'ticket_number_prefix'],
				},
				{
					model: ticket_attributes,
					as: 'priority',
					attributes: ['id', ['name', 'name']],
				},
				{
					model: ticket_attributes,
					as: 'status',
					attributes: ['id', ['name', 'name']],
				},
				{
					model: ticket_attributes,
					as: 'type',
					attributes: ['id', ['name', 'name']],
				},
				{
					model: users,
					as: 'reporter',
					attributes: [
						'id',
						[
							Sequelize.fn(
								'concat',
								Sequelize.col('reporter.first_name'),
								' ',
								Sequelize.col('reporter.last_name')
							),
							'name',
						],
					],
				},
				{
					model: tickets,
					as: 'parent_ticket',
					attributes: [
						'id',
						'title',
						'ticket_number',
						[
							Sequelize.literal(`(
							SELECT name FROM ticket_attributes AS status_attr
							WHERE status_attr.id = parent_ticket.status_id
						)`),
							'status_name',
						],
						[
							Sequelize.literal(`(
							SELECT name FROM projects AS proj
							WHERE proj.id = parent_ticket.project_id
						)`),
							'project_name',
						],
						[
							Sequelize.literal(`(
							SELECT ticket_number_prefix FROM projects AS proj
							WHERE proj.id = parent_ticket.project_id
						)`),
							'project_prefix',
						],
					],
				},
				{
					model: users,
					as: 'users',
					attributes: [
						'id',
						[
							Sequelize.fn(
								'concat',
								Sequelize.col('users.first_name'),
								' ',
								Sequelize.col('users.last_name')
							),
							'name',
						],
					],
					through: { attributes: [] },
				},
				{
					model: tickets,
					as: 'sub_tickets',
					where: { ticket_status: { [Op.ne]: TICKET_HISTORY_ACTIONS.SOFT_DELETED } },
					required: false,
					attributes: [
						'id',
						'title',
						'ticket_number',
						'created_at',
						'estimate_time_in_minutes',
						[
							Sequelize.literal(`(
							SELECT name FROM ticket_attributes AS status_attr
							WHERE status_attr.id = sub_tickets.status_id
						)`),
							'status_name',
						],
						[
							Sequelize.literal(`(
							SELECT name FROM projects AS proj
							WHERE proj.id = sub_tickets.project_id
						)`),
							'project_name',
						],
						[
							Sequelize.literal(`(
							SELECT ticket_number_prefix FROM projects AS proj
							WHERE proj.id = sub_tickets.project_id
						)`),
							'project_prefix',
						],
						[
							Sequelize.literal(`(
                SELECT COUNT(*) FROM tickets AS nested_sub_tickets
                WHERE nested_sub_tickets.parent_ticket_id = sub_tickets.id
              )`),
							'subtask_count',
						],
					],
				},
			],
			order: [[{ model: tickets, as: 'sub_tickets' }, 'created_at']],
		});
		if (!ticket) {
			const error = new Error(ERROR_MESSAGES.TICKET_NOT_FOUND);
			error.status = 404;
			throw error;
		}

		// Refresh attachment URLs if expired
		await processAttachments(ticket, Ticket.updateTicketDetailsByQuery.bind(Ticket));
		ticket.dataValues.labels = ticket.dataValues.labelObjects || [];
		const linkedTickets = ticket.dataValues.linkedTickets || [];
		const groupedLinkedTickets = {};
		linkedTickets.forEach(link => {
			if (!groupedLinkedTickets[link.relationship_type]) {
				groupedLinkedTickets[link.relationship_type] = {
					relationship_type_id: link.relationship_type_id,
					tickets: []
				};
			}
			groupedLinkedTickets[link.relationship_type].tickets.push({ 
				id: link.id, 
				title: link.title, 
				ticket_number: formatTicketNumber(link.project_prefix, link.project_name, link.ticket_number),
				relationship_id: link.relationship_id
			});
		});
		ticket.dataValues.linked_tickets = groupedLinkedTickets;
		delete ticket.dataValues.labelObjects;
		delete ticket.dataValues.linkedTickets;
    
		// Format ticket number with prefix
		ticket.dataValues.ticket_number = formatTicketNumber(
			ticket.project?.ticket_number_prefix,
			ticket.project?.name,
			ticket.ticket_number
		);
		
		// Format parent ticket number if exists
		if (ticket.parent_ticket) {
			ticket.parent_ticket.ticket_number = formatTicketNumber(
				ticket.parent_ticket.dataValues?.project_prefix,
				ticket.parent_ticket.dataValues?.project_name,
				ticket.parent_ticket.ticket_number
			);
		}
		
		// Format sub ticket numbers if exist
		if (ticket.sub_tickets && ticket.sub_tickets.length > 0) {
			ticket.sub_tickets.forEach(subTicket => {
				subTicket.ticket_number = formatTicketNumber(
					subTicket.dataValues?.project_prefix,
					subTicket.dataValues?.project_name,
					subTicket.ticket_number
				);
			});
		}

		return ticket;
	} catch (err) {
		logger.error('ticketService.js: getTicketById() error: ', err);
		throw err;
	}
}

/**
 * Get sub tasks for a specific ticket
 * @param {string} parent_ticket_id - The ID of the parent ticket
 * @returns {Promise<Array>} Array of sub tasks
 */
async function getSubTasks(parent_ticket_id) {
	try {
		const subTasks = await Ticket.getTicketDetailsByQuery({
			where: { parent_ticket_id, ticket_status: { [Op.ne]: TICKET_HISTORY_ACTIONS.SOFT_DELETED } },
			attributes: [
				'id',
				'title',
				'ticket_number',
				'end_date',
				'marked_as_completed',
				'created_at',
				'estimate_time_in_minutes',
				[
					Sequelize.literal(`(
            SELECT COUNT(*) FROM tickets AS sub_tickets
            WHERE sub_tickets.parent_ticket_id = tickets.id and sub_tickets.ticket_status != 'SOFT_DELETE'
          )`),
					'subtask_count'
				]
			],
			include: [
				{
					model: ticket_attributes,
					as: 'status',
					attributes: ['name']
				},
				{
					model: ticket_attributes,
					as: 'priority',
					attributes: ['name']
				},
				{
					model: users,
					as: 'users',
					attributes: ['id', 'first_name', 'last_name'],
					through: { attributes: [] },
					required: false
				},
				{
					model: projects,
					as: 'project',
					attributes: ['name', 'ticket_number_prefix']
				},
			],
			order: [['created_at']]
		});

		return subTasks.map((task) => ({
			id: task.id,
			title: task.title,
			ticket_number: formatTicketNumber(
				task.project?.ticket_number_prefix,
				task.project?.name,
				task.ticket_number
			),
			due_date: task.end_date,
			status: task.status ? task.status.name : null,
			priority: task.priority ? task.priority.name : null,
			project: task.project ? task.project.name : null,
			marked_as_completed: task.marked_as_completed,
			assignee: task.users && task.users.length > 0
				? (task.users[0].first_name || '') + ' ' + (task.users[0].last_name || '')
				: '',
			subtask_count: parseInt(task.dataValues?.subtask_count || 0),
			estimate_time_in_minutes: task.estimate_time_in_minutes,
		}));
	} catch (err) {
		logger.error('ticketService.js: getSubTasks() error: ', err);
		throw err;
	}
}

/**
 * Get ticket ID from formatted ticket number (prefix-number)
 * Parses prefix-number format and finds matching ticket by project prefix and numeric ID
 * @param {string} ticketNumber - Formatted ticket number (e.g., "DU-123")
 * @returns {Promise<string>} Ticket ID
 */
async function getTicketIdByNumber(ticketNumber) {
	try {
		// Parse ticket number format (PREFIX-NUMBER)
		const parts = ticketNumber.split('-');
		if (parts.length !== 2) {
			const error = new Error(ERROR_MESSAGES.INVALID_TICKET_NUMBER_FORMAT);
			error.status = 400;
			throw error;
		}
    
		const [prefix, number] = parts;
		const numericTicketNumber = parseInt(number);
    
		// Validate numeric part
		if (isNaN(numericTicketNumber)) {
			const error = new Error(ERROR_MESSAGES.INVALID_TICKET_NUMBER);
			error.status = 400;
			throw error;
		}
    
		// Find ticket by prefix and number
		const ticket = await Ticket.getTicketDetailByQuery({
			attributes: ['id'],
			where: { ticket_number: numericTicketNumber },
			include: [{
				model: projects,
				as: 'project',
				attributes: ['id'],
				where: { ticket_number_prefix: prefix },
				required: true
			}]
		});
    
		// Validate ticket exists
		if (!ticket) {
			const error = new Error(ERROR_MESSAGES.TICKET_NOT_FOUND);
			error.status = 404;
			throw error;
		}
    
		return ticket.id;
	} catch (err) {
		logger.error('ticketService.js: getTicketIdByNumber() error: ', err);
		throw err;
	}
}

/**
 * Bulk update tickets with multiple operations
 * Uses deferred operations pattern: core updates execute immediately for fast response,
 * while history creation and file updates run asynchronously after response is sent
 * @param {Array<string>} categories - Array of operation categories
 * @param {Array<string>} task_ids - Array of ticket IDs to update
 * @param {Object} payload - Update payload with category-specific data
 * @param {string} user_id - User performing the operation
 * @returns {Promise<Object>} Summary of successful and failed updates
 */
async function bulkUpdateTickets(categories, task_ids, payload, user_id) {
	try {
		const results = {
			total: task_ids.length,
			categories: {}
		};

		const bulkActions = {};
		const newValues = {};
		const deferredOperations = [];

		// Create promises for each category operation
		const categoryPromises = categories.map(async (category) => {
			try {
				switch (category) {
				case BULK_ACTION_CATEGORIES.CHANGE_STATUS: {
					const statusResult = await Ticket.updateTicketDetailsByQuery(
						{ where: { id: task_ids } },
						{ status_id: payload.status_id }
					);
					bulkActions.status = true;
					newValues.status_id = payload.status_id;
					return { category, success: statusResult[0] || 0, failed: task_ids.length - (statusResult[0] || 0) };
				}
				case BULK_ACTION_CATEGORIES.ASSIGN: {
					await TicketUser.deleteTicketUserDetailsByQuery({ where: { ticket_id: task_ids } });
					if (payload.assignee?.length > 0) {
						const ticketUsers = task_ids.flatMap(ticket_id => 
							payload.assignee.map(user_id => ({ ticket_id, user_id }))
						);
						await TicketUser.bulkCreateTicketUser(ticketUsers);
					}
					bulkActions.assignee = true;
					newValues.assignee = payload.assignee;
					return { category, success: task_ids.length, failed: 0 };
				}
				case BULK_ACTION_CATEGORIES.CHANGE_DUE_DATE: {
					const dueDateResult = await Ticket.updateTicketDetailsByQuery(
						{ where: { id: task_ids } },
						{ end_date: payload.due_date }
					);
					bulkActions.due_date = true;
					newValues.due_date = payload.due_date;
					return { category, success: dueDateResult[0] || 0, failed: task_ids.length - (dueDateResult[0] || 0) };
				}
				case BULK_ACTION_CATEGORIES.DELETE: {
					// Soft delete tickets immediately	
					const deleteResult = await Ticket.updateTicketDetailsByQuery(
						{ 
							where: { id: task_ids }
						},
						{
							ticket_status: TICKET_HISTORY_ACTIONS.SOFT_DELETED,
							deleted_at: new Date()
						} 
					);
					return { category, success: deleteResult || 0, failed: task_ids.length - (deleteResult || 0) };
				}
				case BULK_ACTION_CATEGORIES.ADD_COMMENT: {
					const comments = task_ids.map(ticket_id => ({
						ticket_id,
						comment: payload.comment.trim(),
						user_id,
						attachments: payload.attachments
					}));
					await TicketComment.bulkCreateTicketComment(comments);
					
					// Defer history creation
					deferredOperations.push(async () => {
						const commentHistoryEntries = task_ids.map(ticket_id => ({
							ticket_id,
							changed_by: user_id,
							action_type: TICKET_HISTORY_ACTIONS.BULK_COMMENT_ADDED,
							new_value: { comment: payload.comment.trim() },
							remarks: 'Bulk comment added'
						}));
						await TicketHistory.bulkCreateTicketHistory(commentHistoryEntries);
					});
					return { category, success: task_ids.length, failed: 0 };
				}
				}
			} catch (categoryError) {
				logger.error(`ticketService.js: bulkUpdateTickets() error for category ${category}:`, categoryError);
				return { category, success: 0, failed: task_ids.length };
			}
		});

		// Execute all category operations simultaneously
		const categoryResults = await Promise.allSettled(categoryPromises);

		// Process results
		categoryResults.forEach((result, index) => {
			if (result.status === 'fulfilled') {
				const { category, success, failed } = result.value;
				results.categories[category] = { success, failed };
			} else {
				const category = categories[index];
				logger.error(`Failed to process category ${category}:`, result.reason);
				results.categories[category] = { success: 0, failed: task_ids.length };
			}
		});

		// Defer consolidated history for update actions
		if (Object.keys(bulkActions).length > 0) {
			deferredOperations.push(async () => {
				const historyEntries = task_ids.map(ticket_id => ({
					ticket_id,
					changed_by: user_id,
					action_type: TICKET_HISTORY_ACTIONS.BULK_UPDATED,
					new_value: { ...newValues, bulk_actions: Object.keys(bulkActions) },
					remarks: 'Bulk update'
				}));
				await TicketHistory.bulkCreateTicketHistory(historyEntries);
			});
		}

		// Execute deferred operations after response
		setImmediate(() => {
			Promise.allSettled(deferredOperations.map(op => op())).catch(err => {
				logger.error('ticketService.js: bulkUpdateTickets() deferred operations error: ', err);
			});
		});

		return results;
	} catch (err) {
		logger.error('ticketService.js: bulkUpdateTickets() error: ', err);
		throw err;
	}
}

/**
 * Link tickets with relationships
 * @param {string} project_id - Project ID for validation
 * @param {string} rel - Relationship type ID
 * @param {string} tk_id - Primary ticket ID
 * @param {Array<string>} link_tk - Array of ticket IDs to link
 * @param {string} user_id - User performing the operation
 */
async function linkTickets(project_id, rel, tk_id, link_tk, user_id) {
	try {

		const relationshipRecords = link_tk.map(related_ticket_id => ({
			ticket_id: tk_id,
			related_ticket_id,
			relationship_type_id: rel
		}));

		const result = await TicketRelationship.bulkCreateTicketRelationship(relationshipRecords);

		createTicketHistory(
			tk_id,
			user_id,
			TICKET_HISTORY_ACTIONS.UPDATED,
			null,
			{ linked_tickets: link_tk, relationship_type: rel },
			`Linked ${result.length} ticket(s)`
		);

		return { total: link_tk.length, linked: result.length };
	} catch (err) {
		// Handle Sequelize unique constraint violation
		if (err.name === 'SequelizeUniqueConstraintError' || err.original?.code === '23505') {
			const error = new Error(ERROR_MESSAGES.RELATIONSHIP_ALREADY_EXISTS);
			error.status = 409;
			throw error;
		}
		// Handle self-linking constraint violation
		if (err.original?.code === '23514' && err.original?.constraint === 'check_self_link') {
			const error = new Error(ERROR_MESSAGES.TICKET_SELF_LINK_ERROR);
			error.status = 400;
			throw error;
		}
		logger.error('ticketService.js: linkTickets() error: ', err);
		throw err;
	}
}

/**
 * Update ticket relationship
 * @param {string} relationship_id - Relationship ID to update
 * @param {string} target_ticket - Target ticket ID (mandatory)
 * @param {Object} updateData - Update data containing rel and/or related_ticket_id (string)
 * @param {string} user_id - User performing the operation
 */
async function updateTicketLink(relationship_id, target_ticket, updateData, user_id) {
	try {
		const currentLink = await TicketRelationship.getTicketRelationshipDetailByQuery({ 
			where: { id: relationship_id },
			attributes: ['ticket_id', 'related_ticket_id', 'relationship_type_id']
		});
		
		if (!currentLink) {
			const error = new Error(ERROR_MESSAGES.RELATIONSHIP_NOT_FOUND);
			error.status = 404;
			throw error;
		}

		const relatedTicketId = updateData.related_ticket_id || currentLink.related_ticket_id;
		const relationshipTypeId = updateData.rel || currentLink.relationship_type_id;

		if (currentLink.ticket_id === target_ticket) {
			// Direct update for original relationship - can update fields directly
			const updateFields = {};
			if (updateData.related_ticket_id) updateFields.related_ticket_id = updateData.related_ticket_id;
			if (updateData.rel) updateFields.relationship_type_id = updateData.rel;
			
			if (Object.keys(updateFields).length > 0) {
				await TicketRelationship.updateTicketRelationshipDetailsByQuery(
					{ where: { id: relationship_id } },
					updateFields
				);
			}
		} else {
			// Delete and create for inverse relationship update
			// This happens when target_ticket != currentLink.ticket_id, meaning we're updating
			// an inverse relationship. Since only one direction is stored in DB and inverse
			// is calculated at service level, we must delete the original and create new entry
			// with the correct ticket_id to maintain relationship integrity
			await dbUtil.getDbUtils().Connection.getDbInstance().transaction(async (t) => {
				await TicketRelationship.deleteTicketRelationshipDetailsByQuery({ 
					where: { id: relationship_id }
				}, { transaction: t });
				await TicketRelationship.bulkCreateTicketRelationship([{
					ticket_id: target_ticket,
					related_ticket_id: relatedTicketId,
					relationship_type_id: relationshipTypeId
				}], { transaction: t });
			});
		}

		createTicketHistory(
			target_ticket,
			user_id,
			TICKET_HISTORY_ACTIONS.LINK_UPDATED,
			null,
			{ related_ticket_id: relatedTicketId, relationship_type: relationshipTypeId },
			null
		);

		return;
	} catch (err) {
		// Handle Sequelize unique constraint violation
		if (err.name === 'SequelizeUniqueConstraintError' || err.original?.code === '23505') {
			const error = new Error(ERROR_MESSAGES.RELATIONSHIP_ALREADY_EXISTS);
			error.status = 409;
			throw error;
		}
		// Handle self-linking constraint violation
		if (err.original?.code === '23514' && err.original?.constraint === 'check_self_link') {
			const error = new Error(ERROR_MESSAGES.TICKET_SELF_LINK_ERROR);
			error.status = 400;
			throw error;
		}
		logger.error('ticketService.js: updateTicketLink() error: ', err);
		throw err;
	}
}

/**
 * Delete ticket relationship
 * @param {string} relationship_id - Relationship ID to delete
 * @param {string} user_id - User performing the operation
 */
async function deleteTicketLink(relationship_id, user_id) {
	try {
		const currentLink = await TicketRelationship.getTicketRelationshipDetailByQuery({ 
			where: { id: relationship_id },
			attributes: ['ticket_id']
		});
		
		const deletedRows = await TicketRelationship.deleteTicketRelationshipDetailsByQuery({ 
			where: { id: relationship_id }
		});

		if (deletedRows === 0) {
			const error = new Error(ERROR_MESSAGES.RELATIONSHIP_NOT_FOUND);
			error.status = 404;
			throw error;
		}

		if (currentLink) {
			createTicketHistory(
				currentLink.ticket_id,
				user_id,
				TICKET_HISTORY_ACTIONS.LINK_DELETED,
				null,
				null,
				null
			);
		}

		return;
	} catch (err) {
		logger.error('ticketService.js: deleteTicketLink() error: ', err);
		throw err;
	}
}

/**
 * Search tickets by title or ticket number
 * @param {string} project_id - Project ID to search within
 * @param {string} search - Search term (title or ticket number with/without prefix), optional
 * @param {number} limit - Maximum number of results (default 20)
 * @returns {Promise<Array>} Array of matching tickets
 */
async function searchTickets(project_id, search, limit = 20) {
	try {
		// Build search condition if search term provided
		let searchCondition = {};
		if (search) {
			const ticketNumberMatch = search.match(/(\d+)$/);
			const searchNum = ticketNumberMatch ? parseInt(ticketNumberMatch[1]) : null;

			searchCondition = searchNum !== null
				? {
					[Op.or]: [
						{ title: { [Op.iLike]: `%${search}%` } },
						{ ticket_number: searchNum }
					]
				}
				: { title: { [Op.iLike]: `%${search}%` } };
		}

		const tickets = await Ticket.getTicketDetailsByQuery({
			attributes: [
				'id',
				'title',
				'ticket_number'
			],
			include: [
				{ model: projects, as: 'project', attributes: ['name', 'ticket_number_prefix'] }
			],
			where: {
				project_id,
				ticket_status: { [Op.ne]: 'SOFT_DELETE' },
				...searchCondition
			},
			order: [['created_at', 'DESC']],
			limit
		});

		return tickets.map(ticket => ({
			id: ticket.id,
			title: ticket.title,
			ticket_number: formatTicketNumber(
				ticket.project?.ticket_number_prefix,
				ticket.project?.name,
				ticket.ticket_number
			)
		}));
	} catch (err) {
		logger.error('ticketService.js: searchTickets() error: ', err);
		throw err;
	}
}

module.exports = { createTicket, getTickets, getDropdowns, updateTicket, deleteTicket, upsertDropdown, deleteDropdown, createComment, getComments, deleteComment, updateComment, createWorkLog, getTicketSummary, updateWorkLog, deleteWorkLog, getTicketHistory, getTicketById, getSubTasks, getProjectDropdowns, getTicketIdByNumber, updateStatusOrder, bulkUpdateTickets, linkTickets, updateTicketLink, deleteTicketLink, searchTickets };