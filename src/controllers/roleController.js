const rolesService = require('../services/rolesService');
const { HTTP_STATUS, SUCCESS_MESSAGES, ERROR_MESSAGES } = require('../utils/constants');
const Logger = require('../../Logger');
const logger = Logger.getInstance('roleController');

/**
 * Get role by name and id from the query parameters
 * @param {Object} req - Express request object containing name and id in query
 * @param {Object} res - Express response object
 * @returns {Object} Role data if found
 */
exports.getRole = async (req, res) => {
	try {
		const { name } = req.query;
		const role = await rolesService.findByNameAndId(name);
		if (!role) {
			return res.status(HTTP_STATUS.NOT_FOUND).json({ message: ERROR_MESSAGES.ROLE_NOT_FOUND });
		}
		res.json({
			status: true,
			message: SUCCESS_MESSAGES.DATA_FETCHED_SUCCESSFULLY,
			data: role
		});
	} catch (error) {
		logger.error('roleController.js: getRole() error: ', error);
		const status = error.status || HTTP_STATUS.INTERNAL_SERVER_ERROR;
		res.status(status).json({ status: false, error: error.message || ERROR_MESSAGES.SERVER_ERROR });
	}
};
