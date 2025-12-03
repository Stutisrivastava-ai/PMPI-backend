const Logger = require('../../Logger');
const logger = Logger.getInstance('ticketController');
const ticketService = require('../services/ticketService');
const { getRoleName } = require('../services/rolesService');
const { HTTP_STATUS, ERROR_MESSAGES, SUCCESS_MESSAGES, BULK_ACTION_CATEGORIES, USER_ROLES } = require('../utils/constants');

/**
 * Create a new ticket with the provided details
 * @param {Object} req - Express request object containing ticket details in body
 * @param {Object} res - Express response object
 * @returns {Object} Response with status and message
 */
async function create(req, res) {
	try {
		const { title, type_id, priority_id, status_id, project_id, due_date, start_date, description, assignee, parent_ticket_id, attachments, labels, checklist, marked_as_completed, estimate_time_in_minutes } = req.body;
    
		// Trim and normalize user inputs
		const trimmedTitle = title?.trim().replace(/\s+/g, ' ');
		const trimmedDescription = description?.trim();
    
		// Validate required fields
		if (!trimmedTitle || !project_id || !status_id) {
			return res.status(HTTP_STATUS.BAD_REQUEST).json({ status: false, error: ERROR_MESSAGES.ALL_FIELDS_REQUIRED });
		}

		// Create ticket with all provided data
		await ticketService.createTicket({ 
			title: trimmedTitle, 
			type_id, 
			priority_id, 
			status_id, 
			project_id, 
			due_date, 
			start_date, 
			description: trimmedDescription || undefined, 
			assignee, 
			parent_ticket_id, 
			attachments, 
			labels, 
			checklist, 
			marked_as_completed,
			estimate_time_in_minutes
		}, req.user?.userId);
    
		// Return success response
		res.status(HTTP_STATUS.CREATED).json({
			status: true,
			message: SUCCESS_MESSAGES.DATA_CREATED_SUCCESSFULLY
		});
	} catch (err) {
		logger.error('ticketController.js: create() error: ', err);
		const status = err.status || HTTP_STATUS.INTERNAL_SERVER_ERROR;
		res.status(status).json({ status: false, error: err.message || ERROR_MESSAGES.SERVER_ERROR });
	}
}

/**
 * Get tickets with pagination and search functionality
 * @param {Object} req - Express request object containing query parameters
 * @param {Object} res - Express response object
 * @returns {Object} Response with status, message and grouped tickets data with pagination
 */
async function getTickets(req, res) {
	try {
		const { page = 1, limit = 15, search, status, priority, assignee, type, labels } = req.query;
		const { project_id } = req.params;
    
		// Validate required project ID
		if (!project_id) {
			return res.status(HTTP_STATUS.BAD_REQUEST).json({ status: false, error: ERROR_MESSAGES.PROJECT_ID_REQUIRED });
		}

		// Fetch tickets grouped by status
		const { groupedTickets, totalTicketCount } = await ticketService.getTickets(parseInt(page), parseInt(limit), search, status, project_id, priority, assignee, type, labels);
    
		// Format response data for each status group
		const responseData = {};
		Object.keys(groupedTickets).forEach(statusName => {
			const statusData = groupedTickets[statusName];
			responseData[statusName] = {
				total: statusData.total,
				tickets: statusData.tickets
			};
		});
    
		// Return grouped tickets
		res.json({
			status: true,
			message: SUCCESS_MESSAGES.DATA_FETCHED_SUCCESSFULLY,
			data: {
				...responseData,
				total_ticket_count: totalTicketCount
			}
		});
	} catch (err) {
		logger.error('ticketController.js: getTickets() error: ', err);
		const status = err.status || HTTP_STATUS.INTERNAL_SERVER_ERROR;
		res.status(status).json({ status: false, error: err.message || ERROR_MESSAGES.SERVER_ERROR });
	}
}

/**
 * Get dropdown data for ticket forms
 * @param {Object} req - Express request object
 * @param {Object} res - Express response object
 * @returns {Object} Response with status, message and dropdown data
 */
async function getDropdowns(req, res) {
	try {
		const { project_id } = req.query;
    
		if (!project_id) {
			return res.status(HTTP_STATUS.BAD_REQUEST).json({ status: false, error: ERROR_MESSAGES.PROJECT_ID_REQUIRED });
		}

		// Fetch dropdown options
		const dropdowns = await ticketService.getDropdowns(project_id);
    
		// Return dropdown data
		res.json({
			status: true,
			message: SUCCESS_MESSAGES.DATA_FETCHED_SUCCESSFULLY,
			data: dropdowns
		});
	} catch (err) {
		logger.error('ticketController.js: getDropdowns() error: ', err);
		const status = err.status || HTTP_STATUS.INTERNAL_SERVER_ERROR;
		res.status(status).json({ status: false, error: err.message || ERROR_MESSAGES.SERVER_ERROR });
	}
}

/**
 * Get project dropdown data for ticket forms
 * @param {Object} req - Express request object
 * @param {Object} res - Express response object
 * @returns {Object} Response with project dropdown data
 */
async function getProjectDropdowns(req, res) {
	try {
		// Fetch dropdown options for user
		const dropdowns = await ticketService.getProjectDropdowns(req.user?.userId);
    
		// Return project dropdown data
		res.json({
			status: true,
			message: SUCCESS_MESSAGES.DATA_FETCHED_SUCCESSFULLY,
			data: dropdowns
		});
	} catch (err) {
		logger.error('ticketController.js: getProjectDropdowns() error: ', err);
		const status = err.status || HTTP_STATUS.INTERNAL_SERVER_ERROR;
		res.status(status).json({ status: false, error: err.message || ERROR_MESSAGES.SERVER_ERROR });
	}
}

/**
 * Search tickets by title or ticket number
 * @param {Object} req - Express request object
 * @param {Object} res - Express response object
 * @returns {Object} Response with search results
 */
async function searchTickets(req, res) {
	try {
		const { project_id } = req.params;
		const { search, limit = 20 } = req.query;

		if (!project_id) {
			return res.status(HTTP_STATUS.BAD_REQUEST).json({ status: false, error: ERROR_MESSAGES.PROJECT_ID_REQUIRED });
		}

		const tickets = await ticketService.searchTickets(project_id, search?.trim(), parseInt(limit));

		res.json({
			status: true,
			message: SUCCESS_MESSAGES.DATA_FETCHED_SUCCESSFULLY,
			data: tickets
		});
	} catch (err) {
		logger.error('ticketController.js: searchTickets() error: ', err);
		const status = err.status || HTTP_STATUS.INTERNAL_SERVER_ERROR;
		res.status(status).json({ status: false, error: err.message || ERROR_MESSAGES.SERVER_ERROR });
	}
}

/**
 * Update ticket details including title, type, priority, status, dates and assignees
 * @param {Object} req - Express request object containing ticket_id in params and update fields in body
 * @param {Object} res - Express response object
 * @returns {Object} Response with status and message
 */
async function updateTicket(req, res) {
	try {
		const { ticket_id } = req.params;
		const { title, type_id, priority_id, status_id, due_date, start_date, description, assignee, attachments, labels, checklist, marked_as_completed, estimate_time_in_minutes } = req.body;

		// Trim and normalize user inputs
		const updateData = {
			type_id, priority_id, status_id, due_date, start_date, assignee, attachments, labels, checklist, marked_as_completed, estimate_time_in_minutes
		};
		if (title?.trim()) updateData.title = title.trim().replace(/\s+/g, ' ');
		if (description?.trim()) updateData.description = description.trim();

		// Update ticket with provided fields
		const result = await ticketService.updateTicket(ticket_id, updateData, req.user?.userId);
    
		// Return update result
		res.json({
			status: true,
			message: result.message
		});
	} catch (err) {
		logger.error('ticketController.js: updateTicket() error: ', err);
		const status = err.status || HTTP_STATUS.INTERNAL_SERVER_ERROR;
		res.status(status).json({ status: false, error: err.message || ERROR_MESSAGES.SERVER_ERROR });
	}
}

/**
 * Delete a ticket by ID
 * @param {Object} req - Express request object containing ticket_id in params
 * @param {Object} res - Express response object
 * @returns {Object} Response with status and message
 */
async function deleteTicket(req, res) {
	try {
		const { ticket_id } = req.params;
    
		// Delete ticket and cleanup attachments
		const result = await ticketService.deleteTicket(ticket_id, req.user?.userId);
    
		// Return deletion result
		res.json({
			status: true,
			message: result.message
		});
	} catch (err) {
		logger.error('ticketController.js: deleteTicket() error: ', err);
		const status = err.status || HTTP_STATUS.INTERNAL_SERVER_ERROR;
		res.status(status).json({ status: false, error: err.message || ERROR_MESSAGES.SERVER_ERROR });
	}
}

/**
 * Create or update dropdown option (upsert)
 * Handles both creation (no dropdown_id) and updates (with dropdown_id)
 * Supports color field for labels (mandatory for labels category)
 */
async function upsertDropdown(req, res) {
	try {
		const { dropdown_id } = req.params;
		const { name, category, project_id, colour } = req.body;
    
		// Trim and normalize user inputs
		const trimmedName = name?.trim().replace(/\s+/g, ' ');
		const trimmedCategory = category?.trim();
    
		// Validate required fields
		if (!trimmedName || !trimmedCategory) {
			return res.status(HTTP_STATUS.BAD_REQUEST).json({ status: false, error: ERROR_MESSAGES.NAME_CATEGORY_REQUIRED });
		}
    
		// Create or update dropdown option
		const result = await ticketService.upsertDropdown(dropdown_id, { name: trimmedName, category: trimmedCategory, project_id, colour });
		const statusCode = dropdown_id ? HTTP_STATUS.OK : HTTP_STATUS.CREATED;
    
		// Return operation result
		res.status(statusCode).json({
			status: true,
			message: result.message || SUCCESS_MESSAGES.DATA_CREATED_SUCCESSFULLY,
			data: result.id ? result : undefined
		});
	} catch (err) {
		logger.error('ticketController.js: upsertDropdown() error: ', err);
		const status = err.status || HTTP_STATUS.INTERNAL_SERVER_ERROR;
		res.status(status).json({ status: false, error: err.message || ERROR_MESSAGES.SERVER_ERROR });
	}
}

/**
 * Delete a dropdown option
 * Only allows deletion of project-specific dropdowns (not default system ones)
 */
async function deleteDropdown(req, res) {
	try {
		const { dropdown_id } = req.params;
    
		// Delete dropdown option
		const result = await ticketService.deleteDropdown(dropdown_id);
    
		// Return deletion result
		res.json({
			status: true,
			message: result.message
		});
	} catch (err) {
		logger.error('ticketController.js: deleteDropdown() error: ', err);
		const status = err.status || HTTP_STATUS.INTERNAL_SERVER_ERROR;
		res.status(status).json({ status: false, error: err.message || ERROR_MESSAGES.SERVER_ERROR });
	}
}

/**
 * Create a new comment for a ticket
 * Supports optional file attachments
 */
async function createComment(req, res) {
	try {
		const { ticket_id } = req.params;
		const { comment, attachments } = req.body;
		const user_id = req.user?.userId;
    
		// Trim user input
		const trimmedComment = comment?.trim();
    
		// Validate required fields
		if (!trimmedComment || !user_id) {
			return res.status(HTTP_STATUS.BAD_REQUEST).json({ status: false, error: ERROR_MESSAGES.ALL_FIELDS_REQUIRED });
		}
    
		// Create comment with optional attachments
		await ticketService.createComment(ticket_id, trimmedComment, user_id, attachments);
    
		// Return success response
		res.status(HTTP_STATUS.CREATED).json({
			status: true,
			message: SUCCESS_MESSAGES.DATA_CREATED_SUCCESSFULLY
		});
	} catch (err) {
		logger.error('ticketController.js: createComment() error: ', err);
		const status = err.status || HTTP_STATUS.INTERNAL_SERVER_ERROR;
		res.status(status).json({ status: false, error: err.message || ERROR_MESSAGES.SERVER_ERROR });
	}
}

/**
 * Get comments for a ticket
 * Returns comments with user info and processed attachment URLs
 */
async function getComments(req, res) {
	try {
		const { ticket_id } = req.params;
    
		// Fetch comments for ticket
		const comments = await ticketService.getComments(ticket_id);
    
		// Return comments list
		res.json({
			status: true,
			message: SUCCESS_MESSAGES.DATA_FETCHED_SUCCESSFULLY,
			data: comments
		});
	} catch (err) {
		logger.error('ticketController.js: getComments() error: ', err);
		const status = err.status || HTTP_STATUS.INTERNAL_SERVER_ERROR;
		res.status(status).json({ status: false, error: err.message || ERROR_MESSAGES.SERVER_ERROR });
	}
}

/**
 * Delete a comment
 * Soft deletes associated attachments and creates audit trail
 */
async function deleteComment(req, res) {
	try {
		const { comment_id } = req.params;
    
		// Delete comment and cleanup attachments
		const result = await ticketService.deleteComment(comment_id, req.user?.userId);
    
		// Return deletion result
		res.json({
			status: true,
			message: result.message
		});
	} catch (err) {
		logger.error('ticketController.js: deleteComment() error: ', err);
		const status = err.status || HTTP_STATUS.INTERNAL_SERVER_ERROR;
		res.status(status).json({ status: false, error: err.message || ERROR_MESSAGES.SERVER_ERROR });
	}
}

/**
 * Get ticket details by ID
 * Returns complete ticket info including relationships and processed attachments
 */
async function getTicketById(req, res) {
	try {
		const { ticket_id } = req.params;
    
		// Fetch complete ticket details
		const ticket = await ticketService.getTicketById(ticket_id);
    
		// Return ticket data
		res.json({
			status: true,
			message: SUCCESS_MESSAGES.DATA_FETCHED_SUCCESSFULLY,
			data: ticket
		});
	} catch (err) {
		logger.error('ticketController.js: getTicketById() error: ', err);
		const status = err.status || HTTP_STATUS.INTERNAL_SERVER_ERROR;
		res.status(status).json({ status: false, error: err.message || ERROR_MESSAGES.SERVER_ERROR });
	}
}

/**
 * Update a comment
 * Handles attachment changes and maintains audit history
 */
async function updateComment(req, res) {
	try {
		const { comment_id } = req.params;
		const { comment, attachments } = req.body;
    
		// Trim user input
		const trimmedComment = comment?.trim();
    
		// Validate comment text
		if (!trimmedComment) {
			return res.status(HTTP_STATUS.BAD_REQUEST).json({ status: false, error: ERROR_MESSAGES.COMMENT_REQUIRED });
		}
    
		// Update comment with new text/attachments
		const result = await ticketService.updateComment(comment_id, trimmedComment, req.user?.userId, attachments);
    
		// Return update result
		res.json({
			status: true,
			message: result.message
		});
	} catch (err) {
		logger.error('ticketController.js: updateComment() error: ', err);
		const status = err.status || HTTP_STATUS.INTERNAL_SERVER_ERROR;
		res.status(status).json({ status: false, error: err.message || ERROR_MESSAGES.SERVER_ERROR });
	}
}

/**
 * Create a work log for a ticket
 * Records time spent with date and description for time tracking
 */
async function createWorkLog(req, res) {
	try {
		const { ticket_id } = req.params;
		const { log_date, description, time_spent } = req.body;
		const user_id = req.user?.userId;
    
		// Trim user input
		const trimmedDescription = description?.trim();
    
		// Validate required work log fields
		if (!log_date || !user_id || !trimmedDescription || !time_spent || typeof(time_spent) !== 'number') {
			return res.status(HTTP_STATUS.BAD_REQUEST).json({ status: false, error: ERROR_MESSAGES.ALL_FIELDS_REQUIRED });
		}
    
		// Create time tracking entry
		await ticketService.createWorkLog(ticket_id, log_date, trimmedDescription, time_spent, user_id);
    
		// Return success response
		res.status(HTTP_STATUS.CREATED).json({
			status: true,
			message: SUCCESS_MESSAGES.DATA_CREATED_SUCCESSFULLY
		});
	} catch (err) {
		logger.error('ticketController.js: createWorkLog() error: ', err);
		const status = err.status || HTTP_STATUS.INTERNAL_SERVER_ERROR;
		res.status(status).json({ status: false, error: err.message || ERROR_MESSAGES.SERVER_ERROR });
	}
}

/**
 * Get ticket summary with time tracking data
 * Includes total time, weekly time, averages, and work log history
 */
async function getTicketSummary(req, res) {
	try {
		const { ticket_id } = req.params;
    
		// Get time tracking summary and work logs
		const summary = await ticketService.getTicketSummary(ticket_id);
    
		// Return summary data
		res.json({
			status: true,
			message: SUCCESS_MESSAGES.DATA_FETCHED_SUCCESSFULLY,
			data: summary
		});
	} catch (err) {
		logger.error('ticketController.js: getTicketSummary() error: ', err);
		const status = err.status || HTTP_STATUS.INTERNAL_SERVER_ERROR;
		res.status(status).json({ status: false, error: err.message || ERROR_MESSAGES.SERVER_ERROR });
	}
}

/**
 * Update a work log
 * Modifies existing time tracking entries with audit trail
 */
async function updateWorkLog(req, res) {
	try {
		const { worklog_id } = req.params;
		const { log_date, description, time_spent } = req.body;
    
		// Trim user input
		const trimmedDescription = description?.trim();
    
		// Update work log entry
		const result = await ticketService.updateWorkLog(worklog_id, log_date, trimmedDescription, time_spent, req.user?.userId);
    
		// Return update result
		res.json({
			status: true,
			message: result.message
		});
	} catch (err) {
		logger.error('ticketController.js: updateWorkLog() error: ', err);
		const status = err.status || HTTP_STATUS.INTERNAL_SERVER_ERROR;
		res.status(status).json({ status: false, error: err.message || ERROR_MESSAGES.SERVER_ERROR });
	}
}

/**
 * Get ticket history
 * Returns chronological audit trail of all ticket changes
 */
async function getTicketHistory(req, res) {
	try {
		const { ticket_id } = req.params;
    
		// Fetch audit trail for ticket
		const history = await ticketService.getTicketHistory(ticket_id);
    
		// Return history records
		res.json({
			status: true,
			message: SUCCESS_MESSAGES.DATA_FETCHED_SUCCESSFULLY,
			data: history
		});
	} catch (err) {
		logger.error('ticketController.js: getTicketHistory() error: ', err);
		const status = err.status || HTTP_STATUS.INTERNAL_SERVER_ERROR;
		res.status(status).json({ status: false, error: err.message || ERROR_MESSAGES.SERVER_ERROR });
	}
}

/**
 * Delete a work log
 * Removes time tracking entry and records deletion in audit history
 */
async function deleteWorkLog(req, res) {
	try {
		const { worklog_id } = req.params;
    
		// Delete work log entry
		const result = await ticketService.deleteWorkLog(worklog_id, req.user?.userId);
    
		// Return deletion result
		res.json({
			status: true,
			message: result.message
		});
	} catch (err) {
		logger.error('ticketController.js: deleteWorkLog() error: ', err);
		const status = err.status || HTTP_STATUS.INTERNAL_SERVER_ERROR;
		res.status(status).json({ status: false, error: err.message || ERROR_MESSAGES.SERVER_ERROR });
	}
}

/**
 * Get sub tasks for a specific ticket
 * Returns list of sub tasks with basic details
 */
async function getSubTasks(req, res) {
	try {
		const { ticket_id } = req.params;
    
		// Fetch sub tasks for parent ticket
		const subTasks = await ticketService.getSubTasks(ticket_id);
    
		// Return sub tasks list
		res.json({
			status: true,
			message: SUCCESS_MESSAGES.DATA_FETCHED_SUCCESSFULLY,
			data: subTasks
		});
	} catch (err) {
		logger.error('ticketController.js: getSubTasks() error: ', err);
		const status = err.status || HTTP_STATUS.INTERNAL_SERVER_ERROR;
		res.status(status).json({ status: false, error: err.message || ERROR_MESSAGES.SERVER_ERROR });
	}
}

/**
 * Get ticket ID from formatted ticket number
 * Parses prefix-number format to find matching ticket
 */
async function getTicketIdByNumber(req, res) {
	try {
		const { ticket_number } = req.params;
    
		// Validate required ticket number parameter
		if (!ticket_number) {
			return res.status(HTTP_STATUS.BAD_REQUEST).json({ status: false, error: ERROR_MESSAGES.ALL_FIELDS_REQUIRED });
		}
    
		// Fetch ticket ID by formatted number
		const ticketId = await ticketService.getTicketIdByNumber(ticket_number);
    
		// Return ticket ID
		res.json({
			status: true,
			message: SUCCESS_MESSAGES.DATA_FETCHED_SUCCESSFULLY,
			data: { ticket_id: ticketId }
		});
	} catch (err) {
		logger.error('ticketController.js: getTicketIdByNumber() error: ', err);
		const status = err.status || HTTP_STATUS.INTERNAL_SERVER_ERROR;
		res.status(status).json({ status: false, error: err.message || ERROR_MESSAGES.SERVER_ERROR });
	}
}

/**
 * Bulk update tickets with multiple categories
 * Supports change_status, assign, change_due_date, delete, add_comment
 */
async function bulkUpdateTickets(req, res) {
	try {
		const { category, task_ids, payload } = req.body;
		const user_id = req.user?.userId;

		// Validate required fields
		if (!category || !task_ids || !Array.isArray(task_ids) || task_ids.length === 0) {
			return res.status(HTTP_STATUS.BAD_REQUEST).json({ 
				status: false, 
				error: ERROR_MESSAGES.BULK_CATEGORY_TASK_IDS_REQUIRED 
			});
		}

		// Parse categories (comma-separated)
		const allCategories = category.split(',').map(c => c.trim());
		const validCategories = allCategories.filter(cat => Object.values(BULK_ACTION_CATEGORIES).includes(cat));
		const invalidCategories = allCategories.filter(cat => !Object.values(BULK_ACTION_CATEGORIES).includes(cat));
		
		// Check if at least one valid category exists
		if (validCategories.length === 0) {
			return res.status(HTTP_STATUS.BAD_REQUEST).json({ 
				status: false, 
				error: ERROR_MESSAGES.INVALID_BULK_CATEGORY(allCategories.join(', '), Object.values(BULK_ACTION_CATEGORIES).join(', ')) 
			});
		}
		
		const categories = validCategories;

		// Check user role and validate permissions
		const roleName = await getRoleName(req.user?.role);
		
		if (!roleName) {
			return res.status(HTTP_STATUS.FORBIDDEN).json({ 
				status: false, 
				error: ERROR_MESSAGES.INVALID_CREDENTIALS
			});
		}

		// User role permission check - only allow specific actions
		if (roleName.toLowerCase() === USER_ROLES.USER) {
			const allowedUserActions = [BULK_ACTION_CATEGORIES.CHANGE_STATUS, BULK_ACTION_CATEGORIES.ADD_COMMENT, BULK_ACTION_CATEGORIES.ASSIGN];
			const unauthorizedActions = categories.filter(cat => !allowedUserActions.includes(cat));
			
			if (unauthorizedActions.length > 0) {
				return res.status(HTTP_STATUS.FORBIDDEN).json({ 
					status: false, 
					error: ERROR_MESSAGES.USER_ROLE_BULK_ACTION_RESTRICTED(unauthorizedActions.join(', '))
				});
			}
		}

		// Check if delete is combined with other categories
		if (categories.includes(BULK_ACTION_CATEGORIES.DELETE) && categories.length > 1) {
			return res.status(HTTP_STATUS.BAD_REQUEST).json({ 
				status: false, 
				error: ERROR_MESSAGES.DELETE_CANNOT_COMBINE 
			});
		}

		// Validate payload based on categories
		for (const cat of categories) {
			switch (cat) {
			case BULK_ACTION_CATEGORIES.CHANGE_STATUS:
				if (!payload?.status_id) {
					return res.status(HTTP_STATUS.BAD_REQUEST).json({ 
						status: false, 
						error: ERROR_MESSAGES.STATUS_ID_REQUIRED_FOR_CHANGE_STATUS 
					});
				}
				break;
			case BULK_ACTION_CATEGORIES.ASSIGN:
				if (!payload?.assignee || !Array.isArray(payload.assignee)) {
					return res.status(HTTP_STATUS.BAD_REQUEST).json({ 
						status: false, 
						error: ERROR_MESSAGES.ASSIGNEE_REQUIRED_FOR_ASSIGN 
					});
				}
				break;
			case BULK_ACTION_CATEGORIES.CHANGE_DUE_DATE:
				if (!payload?.due_date) {
					return res.status(HTTP_STATUS.BAD_REQUEST).json({ 
						status: false, 
						error: ERROR_MESSAGES.DUE_DATE_REQUIRED_FOR_CHANGE_DUE_DATE 
					});
				}
				break;
			case BULK_ACTION_CATEGORIES.ADD_COMMENT:
				if (!payload?.comment?.trim()) {
					return res.status(HTTP_STATUS.BAD_REQUEST).json({ 
						status: false, 
						error: ERROR_MESSAGES.COMMENT_REQUIRED_FOR_ADD_COMMENT 
					});
				}
				break;
			}
		}

		// Process bulk update
		const result = await ticketService.bulkUpdateTickets(categories, task_ids, payload, user_id);

		// Return summary with warnings if invalid categories were ignored
		const message = invalidCategories.length > 0 
			? SUCCESS_MESSAGES.BULK_OPERATIONS_WITH_WARNINGS(invalidCategories.join(', '))
			: SUCCESS_MESSAGES.BULK_OPERATIONS_COMPLETED;

		res.json({
			status: true,
			message,
			data: result
		});
	} catch (err) {
		logger.error('ticketController.js: bulkUpdateTickets() error: ', err);
		const status = err.status || HTTP_STATUS.INTERNAL_SERVER_ERROR;
		res.status(status).json({ status: false, error: err.message || ERROR_MESSAGES.SERVER_ERROR });
	}
}

/**
 * Link tickets with relationships
 */
async function linkTickets(req, res) {
	try {
		const { project_id } = req.params;
		const { rel, tk_id, link_tk } = req.body;

		if (!rel || !tk_id || !link_tk || !Array.isArray(link_tk) || link_tk.length === 0) {
			return res.status(HTTP_STATUS.BAD_REQUEST).json({ 
				status: false, 
				error: ERROR_MESSAGES.ALL_FIELDS_REQUIRED 
			});
		}

		const result = await ticketService.linkTickets(project_id, rel, tk_id, link_tk, req.user?.userId);

		res.status(HTTP_STATUS.CREATED).json({
			status: true,
			message: SUCCESS_MESSAGES.DATA_CREATED_SUCCESSFULLY,
			data: result
		});
	} catch (err) {
		logger.error('ticketController.js: linkTickets() error: ', err);
		const status = err.status || HTTP_STATUS.INTERNAL_SERVER_ERROR;
		res.status(status).json({ status: false, error: err.message || ERROR_MESSAGES.SERVER_ERROR });
	}
}

/**
 * Update ticket relationship
 */
async function updateTicketLink(req, res) {
	try {
		const { relationship_id } = req.params;
		const { target_ticket, rel, related_ticket_id } = req.body;

		if (!target_ticket) {
			return res.status(HTTP_STATUS.BAD_REQUEST).json({ 
				status: false, 
				error: ERROR_MESSAGES.ALL_FIELDS_REQUIRED 
			});
		}

		await ticketService.updateTicketLink(relationship_id, target_ticket, { rel, related_ticket_id }, req.user?.userId);

		res.json({
			status: true,
			message: SUCCESS_MESSAGES.DATA_UPDATED_SUCCESSFULLY
		});
	} catch (err) {
		logger.error('ticketController.js: updateTicketLink() error: ', err);
		const status = err.status || HTTP_STATUS.INTERNAL_SERVER_ERROR;
		res.status(status).json({ status: false, error: err.message || ERROR_MESSAGES.SERVER_ERROR });
	}
}

/**
 * Delete ticket relationship
 */
async function deleteTicketLink(req, res) {
	try {
		const { relationship_id } = req.params;

		await ticketService.deleteTicketLink(relationship_id, req.user?.userId);

		res.json({
			status: true,
			message: SUCCESS_MESSAGES.DATA_DELETED_SUCCESSFULLY
		});
	} catch (err) {
		logger.error('ticketController.js: deleteTicketLink() error: ', err);
		const status = err.status || HTTP_STATUS.INTERNAL_SERVER_ERROR;
		res.status(status).json({ status: false, error: err.message || ERROR_MESSAGES.SERVER_ERROR });
	}
}

module.exports = { create, getTickets, getDropdowns, updateTicket, deleteTicket, upsertDropdown, deleteDropdown, createComment, getComments, deleteComment, updateComment, createWorkLog, getTicketSummary, updateWorkLog, deleteWorkLog, getTicketHistory, getTicketById, getSubTasks, getProjectDropdowns, getTicketIdByNumber, bulkUpdateTickets, linkTickets, updateTicketLink, deleteTicketLink, searchTickets };