const Logger = require('../../Logger');
const logger = Logger.getInstance('userController');
// controllers/userController.js
const userService = require('../services/userService');
const { HTTP_STATUS, ERROR_MESSAGES, SUCCESS_MESSAGES } = require('../utils/constants');

/**
 * List users with pagination
 * @param {Object} req - Express request object containing query parameters for page and limit
 * @param {Object} res - Express response object
 * @returns {Object} JSON response with user list data
 */
async function list(req, res) {
	try {
		const response = await userService.listUsers(req.query?.page, req.query?.limit, req.query?.name, req.user?.workspace_id);
		res.json({
			status: true,
			message: SUCCESS_MESSAGES.DATA_FETCHED_SUCCESSFULLY,
			data: response
		});
	} catch (err) {
		logger.error('userController.js:  list() error: ', err);
		res.status(HTTP_STATUS.INTERNAL_SERVER_ERROR).json({ status: false, error: err.message || ERROR_MESSAGES.SERVER_ERROR });
	}
}

/**
 * Create a new user
 * @param {Object} req - Express request object containing user data in body
 * @param {Object} res - Express response object
 * @returns {Object} JSON response with created user data
 */
async function create(req, res) {
	try {
		const { first_name, last_name, email, role, workspace_id, send_mail } = req.body;
    
		// Trim and normalize user inputs
		const trimmedFirstName = first_name?.trim().replace(/\s+/g, ' ');
		const trimmedLastName = last_name?.trim().replace(/\s+/g, ' ');
		const trimmedEmail = email?.trim();
    
		if (!trimmedFirstName || !trimmedEmail || !role || !workspace_id) {
			return res.status(HTTP_STATUS.BAD_REQUEST).json({ status: false, error: ERROR_MESSAGES.ALL_FIELDS_REQUIRED });
		}

		const user = await userService.createUser({ 
			first_name: trimmedFirstName, 
			last_name: trimmedLastName || undefined, 
			email: trimmedEmail, 
			roleName: role, 
			workspace_id, 
			send_mail, 
			inviter_id: req.user?.userId 
		});
		res.status(HTTP_STATUS.CREATED).json({
			status: true,
			message: SUCCESS_MESSAGES.DATA_CREATED_SUCCESSFULLY,
			data: user
		});
	} catch (err) {
		logger.error('userController.js:  create() error: ', err);
		const status = err.status || HTTP_STATUS.INTERNAL_SERVER_ERROR;
		res.status(status).json({ status: false, error: err.message || ERROR_MESSAGES.SERVER_ERROR });
	}
}

/**
 * Update an existing user
 * @param {Object} req - Express request object containing user_id in params and update data in body
 * @param {Object} res - Express response object
 * @returns {Object} JSON response with updated user data
 */
async function update(req, res) {
	try {
		const { user_id } = req.params;
		const { first_name, last_name, email, role, status } = req.body;

		// Trim and normalize user inputs
		const updateData = {};
		if (first_name?.trim()) updateData.first_name = first_name.trim().replace(/\s+/g, ' ');
		if (last_name?.trim()) updateData.last_name = last_name.trim().replace(/\s+/g, ' ');
		if (email?.trim()) updateData.email = email.trim();
		if (role) updateData.roleName = role;
		if (status) updateData.status = status;

		const user = await userService.updateUser(user_id, updateData);
		res.json({
			status: true,
			message: SUCCESS_MESSAGES.DATA_FETCHED_SUCCESSFULLY,
			data: user
		});
	} catch (err) {
		logger.error('userController.js: update() error: ', err);
		const status = err.status || HTTP_STATUS.INTERNAL_SERVER_ERROR;
		res.status(status).json({ status: false, error: err.message || ERROR_MESSAGES.SERVER_ERROR });
	}
}

/**
 * Delete a user
 * @param {Object} req - Express request object containing user_id in params
 * @param {Object} res - Express response object
 * @returns {Object} JSON response with deletion status
 */
async function deleteUser(req, res) {
	try {
		const { user_id } = req.params;
		const result = await userService.deleteUser(user_id);
		res.json({
			status: true,
			message: result.message
		});
	} catch (err) {
		const status = err.status || HTTP_STATUS.INTERNAL_SERVER_ERROR;
		res.status(status).json({ status: false, error: err.message || ERROR_MESSAGES.SERVER_ERROR });
	}
}

/**
 * Get all users without pagination
 * @param {Object} req - Express request object containing optional space_id query parameter
 * @param {Object} res - Express response object
 * @returns {Object} JSON response with all users data
 */
async function getAllUsers(req, res) {
	try {
		const { space_id } = req.query;
		const users = await userService.getAllUsers(req.user?.workspace_id, space_id);
		res.json({
			status: true,
			message: SUCCESS_MESSAGES.DATA_FETCHED_SUCCESSFULLY,
			data: users
		});
	} catch (err) {
		logger.error('userController.js: getAllUsers() error: ', err);
		res.status(HTTP_STATUS.INTERNAL_SERVER_ERROR).json({ status: false, error: err.message || ERROR_MESSAGES.SERVER_ERROR });
	}
}

module.exports = { list, create, update, deleteUser, getAllUsers };