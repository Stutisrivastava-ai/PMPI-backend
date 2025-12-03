// controllers/authController.js
const authService = require('../services/authService');
const { HTTP_STATUS, ERROR_MESSAGES, PASSWORD_CONSTANTS, AUTH_ERROR_MESSAGES } = require('../utils/constants');
const Logger = require('../../Logger');
const logger = Logger.getInstance('authController');

/**
 * Handles user login authentication
 * @param {Object} req - Express request object containing email and password in body
 * @param {Object} res - Express response object
 * @returns {Object} JSON response with auth token on success, error message on failure
 */
async function login(req, res) {
	try {
		const { email, password } = req.body;

		// Validate required fields
		if (!email || !password) return res.status(HTTP_STATUS.BAD_REQUEST).json({ error: ERROR_MESSAGES.EMAIL_AND_PASSWORD_REQUIRED });

		const response = await authService.login(email, password);

		res.json(response);
	} catch (err) {
		logger.error('authController.js: login() error: ', err);
		const status = err.status || HTTP_STATUS.INTERNAL_SERVER_ERROR;
		const message = err.message || ERROR_MESSAGES.SERVER_ERROR;
		res.status(status).json({ status: false, error: message });
	}
}

/**
 * Handles refresh token request
 * @param {Object} req - Express request object containing refreshToken in body
 * @param {Object} res - Express response object
 * @returns {Object} JSON response with new access token
 */
async function refreshToken(req, res) {
	try {
		const { refreshToken } = req.body;

		if (!refreshToken) {
			return res.status(HTTP_STATUS.BAD_REQUEST).json({ 
				status: false, 
				error: ERROR_MESSAGES.REFRESH_TOKEN_REQUIRED 
			});
		}

		const response = await authService.refreshAccessToken(refreshToken);
		res.json(response);
	} catch (err) {
		logger.error('authController.js: refreshToken() error: ', err);
		const status = err.status || HTTP_STATUS.INTERNAL_SERVER_ERROR;
		const message = err.message || ERROR_MESSAGES.SERVER_ERROR;
		res.status(status).json({ status: false, error: message });
	}
}

/**
 * Handle password reset request with comprehensive validation
 * @param {Object} req - Express request object
 * @param {Object} req.query.token - Password reset token from email link
 * @param {Object} req.body.new_password - New password to set
 * @param {Object} res - Express response object
 * @returns {Object} JSON response with success/error status
 */
async function resetPassword(req, res) {
	try {
		const { token } = req.query;
		if (!token || typeof req.body?.new_password !== 'string' || req.body.new_password.trim().length === 0) {
			return res.status(HTTP_STATUS.BAD_REQUEST).json({ 
				status: false, 
				error: ERROR_MESSAGES.ALL_FIELDS_REQUIRED 
			});
		}

		const new_password = req.body.new_password.trim();
		if (
			new_password.length < PASSWORD_CONSTANTS.MIN_LENGTH || 
      new_password.length > PASSWORD_CONSTANTS.MAX_LENGTH
		) {
			return res.status(HTTP_STATUS.BAD_REQUEST).json({
				status: false,
				error: AUTH_ERROR_MESSAGES.PASSWORD_INVALID
			});
		}

		const response = await authService.resetPassword(token, new_password);
		res.json(response);
	} catch (err) {
		logger.error('authController.js: resetPassword() error: ', err);
		const status = err.status || HTTP_STATUS.INTERNAL_SERVER_ERROR;
		res.status(status).json({ 
			status: false, 
			error: err.message || ERROR_MESSAGES.SERVER_ERROR 
		});
	}
}

/**
 * Handles forgot password request by validating email and triggering reset email
 * 
 * Process:
 * 1. Validates email is provided in request body
 * 2. Calls authService to find user and send reset email
 * 3. Returns success message (same response regardless of user existence for security)
 * 4. Handles errors with appropriate HTTP status codes
 * 
 * @param {Object} req - Express request object
 * @param {string} req.body.email - User's email address for password reset
 * @param {Object} res - Express response object
 * @returns {Object} JSON response with success message or error
 */
async function forgotPassword(req, res) {
	try {
		const email = req.body?.email?.trim?.() || '';
		// Validate email is provided
		if (!email) {
			return res.status(HTTP_STATUS.BAD_REQUEST).json({ 
				status: false, 
				error: AUTH_ERROR_MESSAGES.EMAIL_REQUIRED 
			});
		}

		// Process forgot password request through service layer
		const response = await authService.forgotPassword(email);
		res.json(response);
	} catch (err) {
		logger.error('authController.js: forgotPassword() error: ', err);
		const status = err.status || HTTP_STATUS.INTERNAL_SERVER_ERROR;
		res.status(status).json({ 
			status: false, 
			error: err.message || ERROR_MESSAGES.SERVER_ERROR 
		});
	}
}

/**
 * Get tenant data by domain name
 * @param {Object} req - Express request object containing domain_name in params
 * @param {Object} res - Express response object
 * @returns {Object} JSON response with tenant data
 */
async function getTenantByDomain(req, res) {
	const { domain_name } = req.params;
	try {
		if (!domain_name) {
			return res.status(HTTP_STATUS.BAD_REQUEST).json({ 
				status: false, 
				error: AUTH_ERROR_MESSAGES.DOMAIN_NAME_REQUIRED 
			});
		}

		const data = await authService.getTenantByDomain(domain_name);
		res.status(HTTP_STATUS.OK).json({
			status: true,
			message: AUTH_ERROR_MESSAGES.TENANT_FOUND_SUCCESS,
			data
		});
	} catch (err) {
		logger.error(`authController.js: getTenantByDomain() error [domain: ${domain_name}]: `, err);
		const status = err.status || HTTP_STATUS.INTERNAL_SERVER_ERROR;
		const message = err.status ? err.message : AUTH_ERROR_MESSAGES.SYSTEM_ERROR;
		res.status(status).json({ status: false, error: message });
	}
}

/**
 * Handles SSO login with Microsoft authentication
 * @param {Object} req - Express request object containing SSO data in body
 * @param {Object} res - Express response object
 * @returns {Object} JSON response with user data and tokens
 */
async function ssoLogin(req, res) {
	const { email, name, tenant_id, id_token, access_token } = req.body;
	const trimmedEmail = String(email || '').trim();
  
	try {
		// Trim and validate required fields
		const trimmedName = String(name || '').trim();
    
		if (!trimmedEmail || !trimmedName || !tenant_id || !id_token || !access_token) {
			return res.status(HTTP_STATUS.BAD_REQUEST).json({ 
				status: false, 
				error: AUTH_ERROR_MESSAGES.SSO_FIELDS_REQUIRED 
			});
		}

		const data = await authService.ssoLogin({
			email: trimmedEmail,
			name: trimmedName,
			tenant_id,
			id_token,
			access_token
		});

		res.json({
			status: true,
			message: AUTH_ERROR_MESSAGES.SSO_LOGIN_SUCCESS,
			data
		});
	} catch (err) {
		logger.error(`authController.js: ssoLogin() error [email: ${trimmedEmail}]: `, err);
		const status = err.status || HTTP_STATUS.INTERNAL_SERVER_ERROR;
		const message = err.status ? err.message : AUTH_ERROR_MESSAGES.SYSTEM_ERROR;
		res.status(status).json({ status: false, error: message });
	}
}

module.exports = { login, refreshToken, resetPassword, forgotPassword, getTenantByDomain, ssoLogin };
