const Logger = require('../../Logger');
const logger = Logger.getInstance('spaceController');
const spaceService = require('../services/spaceService');
const { HTTP_STATUS, ERROR_MESSAGES, SUCCESS_MESSAGES } = require('../utils/constants');

/**
 * Create a new space with the provided details
 * @param {Object} req - Express request object containing name, workspace_id, lead_id, description and members in body
 * @param {Object} res - Express response object
 * @returns {Object} Response with status and message
 */
async function create(req, res) {
	try {
		const { name, workspace_id, lead_id, description, members } = req.body;
    
		// Trim and normalize user inputs
		const trimmedName = name?.trim().replace(/\s+/g, ' ');
		const trimmedDescription = description?.trim();
    
		if (!trimmedName || !workspace_id || !lead_id) {
			return res.status(HTTP_STATUS.BAD_REQUEST).json({ status: false, error: ERROR_MESSAGES.ALL_FIELDS_REQUIRED });
		}

		await spaceService.createSpace({ 
			name: trimmedName, 
			workspace_id, 
			lead_id, 
			description: trimmedDescription || undefined, 
			members 
		});
		res.status(HTTP_STATUS.CREATED).json({
			status: true,
			message: SUCCESS_MESSAGES.DATA_CREATED_SUCCESSFULLY
		});
	} catch (err) {
		logger.error('spaceController.js: create() error: ', err);
		const status = err.status || HTTP_STATUS.INTERNAL_SERVER_ERROR;
		res.status(status).json({ status: false, error: err.message || ERROR_MESSAGES.SERVER_ERROR });
	}
}

/**
 * Get spaces with pagination and optional name filter
 * @param {Object} req - Express request object containing query parameters
 * @param {Object} res - Express response object
 * @returns {Object} Response with status, message and spaces data
 */
async function getSpaces(req, res) {
	try {
		const { page, limit, name } = req.query;
		const response = await spaceService.getSpaces(page, limit, name, req.user?.workspace_id);
		res.json({
			status: true,
			message: SUCCESS_MESSAGES.DATA_FETCHED_SUCCESSFULLY,
			data: response
		});
	} catch (err) {
		logger.error('spaceController.js: getSpaces() error: ', err);
		const status = err.status || HTTP_STATUS.INTERNAL_SERVER_ERROR;
		res.status(status).json({ status: false, error: err.message || ERROR_MESSAGES.SERVER_ERROR });
	}
}

/**
 * Update space details including name, description, lead and members
 * @param {Object} req - Express request object containing space_id in params and update fields in body
 * @param {Object} res - Express response object
 * @returns {Object} Response with status and message
 */
async function updateSpace(req, res) {
	try {
		const { space_id } = req.params;
		const { name, description, lead_id, members } = req.body;

		// Trim and normalize user inputs
		const updateData = { lead_id, members };
		if (name?.trim()) updateData.name = name.trim().replace(/\s+/g, ' ');
		if (description?.trim()) updateData.description = description.trim();

		const result = await spaceService.updateSpace(space_id, updateData);
		res.json({
			status: true,
			message: result.message
		});
	} catch (err) {
		logger.error('spaceController.js: updateSpace() error: ', err);
		const status = err.status || HTTP_STATUS.INTERNAL_SERVER_ERROR;
		res.status(status).json({ status: false, error: err.message || ERROR_MESSAGES.SERVER_ERROR });
	}
}

/**
 * Delete a space by its ID
 * @param {Object} req - Express request object containing space_id in params
 * @param {Object} res - Express response object
 * @returns {Object} Response with status and message
 */
async function deleteSpace(req, res) {
	try {
		const { space_id } = req.params;
		const result = await spaceService.deleteSpace(space_id);
		res.json({
			status: true,
			message: result.message
		});
	} catch (err) {
		logger.error('spaceController.js: deleteSpace() error: ', err);
		const status = err.status || HTTP_STATUS.INTERNAL_SERVER_ERROR;
		res.status(status).json({ status: false, error: err.message || ERROR_MESSAGES.SERVER_ERROR });
	}
}

/**
 * Get all available widgets
 * @param {Object} req - Express request object
 * @param {Object} res - Express response object
 * @returns {Object} Response with status, message and widgets data
 */
async function getWidgets(req, res) {
	try {
		const widgets = await spaceService.getWidgets(req.user?.workspace_id);
		res.json({
			status: true,
			message: SUCCESS_MESSAGES.DATA_FETCHED_SUCCESSFULLY,
			data: widgets
		});
	} catch (err) {
		logger.error('spaceController.js: getWidgets() error: ', err);
		const status = err.status || HTTP_STATUS.INTERNAL_SERVER_ERROR;
		res.status(status).json({ status: false, error: err.message || ERROR_MESSAGES.SERVER_ERROR });
	}
}

module.exports = { create, getSpaces, updateSpace, deleteSpace, getWidgets };