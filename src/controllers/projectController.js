const Logger = require('../../Logger');
const logger = Logger.getInstance('projectController');
const projectService = require('../services/projectService');
const { getRoleName } = require('../services/rolesService');
const { HTTP_STATUS, ERROR_MESSAGES, SUCCESS_MESSAGES, TICKET_PREFIX, USER_ROLES } = require('../utils/constants');

/**
 * Create a new project with the provided details
 * @param {Object} req - Express request object containing name, space_id, lead_id, description, due_date and members in body
 * @param {Object} res - Express response object
 * @returns {Object} Response with status and message
 */
async function create(req, res) {
	try {
		const { name, space_id, lead_id, description, due_date, members, ticket_number_prefix } = req.body;
    
		// Trim and normalize user inputs
		const trimmedName = name?.trim().replace(/\s+/g, ' ');
		const trimmedDescription = description?.trim();
		const trimmedPrefix = ticket_number_prefix?.trim().toUpperCase();
    
		if (!trimmedName || !space_id || !lead_id || !trimmedPrefix) {
			return res.status(HTTP_STATUS.BAD_REQUEST).json({ status: false, error: ERROR_MESSAGES.ALL_FIELDS_REQUIRED });
		}

		if (trimmedPrefix.length < TICKET_PREFIX.MIN_LENGTH || trimmedPrefix.length > TICKET_PREFIX.MAX_LENGTH || !TICKET_PREFIX.VALIDATION_REGEX.test(trimmedPrefix)) {
			return res.status(HTTP_STATUS.BAD_REQUEST).json({ status: false, error: ERROR_MESSAGES.INVALID_PREFIX_FORMAT });
		}

		const project = await projectService.createProject({ 
			name: trimmedName, 
			space_id, 
			lead_id, 
			description: trimmedDescription || undefined, 
			due_date, 
			members, 
			ticket_number_prefix: trimmedPrefix
		});
		res.status(HTTP_STATUS.CREATED).json({
			status: true,
			message: SUCCESS_MESSAGES.DATA_CREATED_SUCCESSFULLY
		});

		// Set default status order asynchronously after response
		setImmediate(() => {
			projectService.setDefaultStatusOrder(project.id).catch(err => {
				logger.error('projectController.js: setDefaultStatusOrder() async error: ', err);
			});
		});
	} catch (err) {
		logger.error('projectController.js: create() error: ', err);
		const status = err.status || HTTP_STATUS.INTERNAL_SERVER_ERROR;
		res.status(status).json({ status: false, error: err.message || ERROR_MESSAGES.SERVER_ERROR });
	}
}

/**
 * Get projects for a specific space
 * @param {Object} req - Express request object containing space_id in query
 * @param {Object} res - Express response object
 * @returns {Object} Response with status, message and projects data
 */
async function getProjects(req, res) {
	try {
		const projects = await projectService.getProjects(req.user?.workspace_id);
		res.json({
			status: true,
			message: SUCCESS_MESSAGES.DATA_FETCHED_SUCCESSFULLY,
			data: projects
		});
	} catch (err) {
		logger.error('projectController.js: getProjects() error: ', err);
		const status = err.status || HTTP_STATUS.INTERNAL_SERVER_ERROR;
		res.status(status).json({ status: false, error: err.message || ERROR_MESSAGES.SERVER_ERROR });
	}
}

/**
 * Update project details including name, description, lead, due_date and members
 * @param {Object} req - Express request object containing project_id in params and update fields in body
 * @param {Object} res - Express response object
 * @returns {Object} Response with status and message
 */
async function updateProject(req, res) {
	try {
		const { project_id } = req.params;
		const { name, description, ticket_number_prefix, ...otherFields } = req.body;

		// Trim and normalize user inputs
		const updateData = { ...otherFields };
		if (name?.trim()) updateData.name = name.trim().replace(/\s+/g, ' ');
		if (description?.trim()) updateData.description = description.trim();
		const trimmedPrefix = ticket_number_prefix?.trim()?.toUpperCase();
		if (trimmedPrefix) {
			if (trimmedPrefix.length < TICKET_PREFIX.MIN_LENGTH || trimmedPrefix.length > TICKET_PREFIX.MAX_LENGTH || !TICKET_PREFIX.VALIDATION_REGEX.test(trimmedPrefix)) {
				return res.status(HTTP_STATUS.BAD_REQUEST).json({ status: false, error: ERROR_MESSAGES.INVALID_PREFIX_FORMAT });
			}
			updateData.ticket_number_prefix = trimmedPrefix;
		}

		const result = await projectService.updateProject(project_id, updateData);
		res.json({
			status: true,
			message: result.message
		});
	} catch (err) {
		logger.error('projectController.js: updateProject() error: ', err);
		const status = err.status || HTTP_STATUS.INTERNAL_SERVER_ERROR;
		res.status(status).json({ status: false, error: err.message || ERROR_MESSAGES.SERVER_ERROR });
	}
}

/**
 * Delete a project by its ID
 * @param {Object} req - Express request object containing project_id in params
 * @param {Object} res - Express response object
 * @returns {Object} Response with status and message
 */
async function deleteProject(req, res) {
	try {
		const { project_id } = req.params;
		const result = await projectService.deleteProject(project_id);
		res.json({
			status: true,
			message: result.message
		});
	} catch (err) {
		logger.error('projectController.js: deleteProject() error: ', err);
		const status = err.status || HTTP_STATUS.INTERNAL_SERVER_ERROR;
		res.status(status).json({ status: false, error: err.message || ERROR_MESSAGES.SERVER_ERROR });
	}
}

/**
 * Get dropdown data for project forms
 * @param {Object} req - Express request object containing optional project_id in query
 * @param {Object} res - Express response object
 * @returns {Object} Response with status, message and dropdown data
 */
async function getDropdowns(req, res) {
	try {
		const { project_id } = req.query;
		const workspace_id = req.user?.workspace_id;

		const dropdowns = await projectService.getDropdowns(workspace_id, project_id);
		res.json({
			status: true,
			message: SUCCESS_MESSAGES.DATA_FETCHED_SUCCESSFULLY,
			data: dropdowns
		});
	} catch (err) {
		logger.error('projectController.js: getDropdowns() error: ', err);
		const status = err.status || HTTP_STATUS.INTERNAL_SERVER_ERROR;
		res.status(status).json({ status: false, error: err.message || ERROR_MESSAGES.SERVER_ERROR });
	}
}

/**
 * Get existing ticket prefixes for validation
 * @param {Object} req - Express request object
 * @param {Object} res - Express response object
 * @returns {Object} Response with existing prefixes
 */
async function getExistingPrefixes(req, res) {
	try {
		const workspace_id = req.user?.workspace_id;
    
		if (!workspace_id) {
			return res.status(HTTP_STATUS.BAD_REQUEST).json({ 
				status: false, 
				error: ERROR_MESSAGES.WORKSPACE_ID_REQUIRED 
			});
		}

		const prefixes = await projectService.getExistingPrefixes(workspace_id);
    
		res.json({
			status: true,
			message: SUCCESS_MESSAGES.PREFIXES_FETCHED_SUCCESS,
			data: prefixes
		});
	} catch (err) {
		logger.error('projectController.js: getExistingPrefixes() error: ', err);
		const status = err.status || HTTP_STATUS.INTERNAL_SERVER_ERROR;
		res.status(status).json({ status: false, error: err.message || ERROR_MESSAGES.SERVER_ERROR });
	}
}

/**
 * Update project status order
 * @param {Object} req - Express request object containing project_id in params and status_order in body
 * @param {Object} res - Express response object
 * @returns {Object} Response with status and message
 */
async function updateStatusOrder(req, res) {
	try {
		const { project_id } = req.params;
		const { status_order } = req.body;

		// Check if user has admin or pm role
		const roleName = await getRoleName(req.user?.role);
		if (!roleName || (roleName.toLowerCase() !== USER_ROLES.ADMIN && roleName.toLowerCase() !== USER_ROLES.PM)) {
			return res.status(HTTP_STATUS.FORBIDDEN).json({ 
				status: false, 
				error: ERROR_MESSAGES.INVALID_CREDENTIALS
			});
		}

		if (!status_order || !Array.isArray(status_order)) {
			return res.status(HTTP_STATUS.BAD_REQUEST).json({ 
				status: false, 
				error: ERROR_MESSAGES.STATUS_ORDER_ARRAY_REQUIRED 
			});
		}

		const ticketService = require('../services/ticketService');
		const result = await ticketService.updateStatusOrder(project_id, status_order);
		
		res.json({
			status: true,
			message: result.message
		});
	} catch (err) {
		logger.error('projectController.js: updateStatusOrder() error: ', err);
		const status = err.status || HTTP_STATUS.INTERNAL_SERVER_ERROR;
		res.status(status).json({ status: false, error: err.message || ERROR_MESSAGES.SERVER_ERROR });
	}
}

module.exports = { create, getProjects, updateProject, deleteProject, getDropdowns, getExistingPrefixes, updateStatusOrder };