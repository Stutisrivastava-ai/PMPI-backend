// services/authService.js
const bcrypt = require('bcrypt');
const dbUtil = require('@wmp-pmpi/pmpi-db');
const { Users, RefreshToken, Tokens, Tenants, Role } = dbUtil.getDbServices();
const { roles, workspaces } = dbUtil.getDbModels();
const { signAccessToken, signRefreshToken } = require('../utils/jwt');
const { TOKEN_EXPIRY, HTTP_STATUS, TOKEN_TYPES, AUTH_ERROR_MESSAGES, USER_STATUS, PASSWORD_CONSTANTS, ERROR_MESSAGES, SUCCESS_MESSAGES } = require('../utils/constants');
const crypto = require('crypto');
const { Op } = require('sequelize');
const { sendForgotPasswordEmail } = require('../utils/emailService/emailService');
const { generateRandomPassword, validateMicrosoftTokens, parseFullName } = require('../utils/common');
const Logger = require('../../Logger');
const logger = Logger.getInstance('authService');

/**
 * Finds a user by their email address.
 * @param {string} email - The email address of the user to find.
 * @returns {Promise<Object|null>} A user object if found, or null if not found.
 * @throws {Error} Throws an error if the query fails.
 */
async function findUserByEmail(email) {
	try {
		return await Users.getUserDetailByQuery({
			attributes: ['id', 'first_name', 'last_name', 'email', 'status'],
			where: { email: email.toLowerCase() }
		});
	} catch (error) {
		logger.error('authService.js: findUserByEmail() error: ', error);
		throw error;
	}
}

/**
 * Generic function to get user full name
 */
function getUserFullName(user) {
	return user.last_name ? `${user.first_name} ${user.last_name}` : user.first_name;
}




/**
 * Authenticates user login with email and password
 * Validates credentials, generates access and refresh tokens
 * Updates last login timestamp and returns user data with tokens
 * @param {string} email - User's email address
 * @param {string} password - User's password
 * @returns {Object} Login response with user data and tokens
 * @throws {Error} 401 for invalid credentials, 403 for inactive user
 */
async function login(email, password) {
	try {
		const user = await Users.getUserDetailByQuery({
			attributes: ['id', 'workspace_id', 'password_hash', 'status', 'role_id', 'first_name', 'last_name', 'email'],
			include: [
				{
					model: roles,
					as: 'Role',
					attributes: ['name']
				},
				{
					model: workspaces,
					as: 'Workspace',
					attributes: ['name', 'description']
				}
			],
			where: { email }
		});

		if (!user) {
			throw { status: HTTP_STATUS.UNAUTHORIZED, message: ERROR_MESSAGES.INVALID_CREDENTIALS };
		}

		// check user status
		if (user.status !== 'ACTIVE') {
			throw { status: HTTP_STATUS.FORBIDDEN, message: ERROR_MESSAGES.USER_NOT_ACTIVE };
		}

		const valid = await bcrypt.compare(password, user.password_hash);
		if (!valid) {
			throw { status: HTTP_STATUS.UNAUTHORIZED, message: ERROR_MESSAGES.INVALID_CREDENTIALS };
		}

		// Build access token payload
		const payload = {
			sub: user.id,
			userId: user.id,
			role: user.role_id,
			workspace_id: user.workspace_id || null
		};

		const accessToken = signAccessToken(payload);
		const refreshToken = signRefreshToken({ sub: user.id });

		// persist refresh token (production: store hashed token)
		const expiresAt = new Date(Date.now() + TOKEN_EXPIRY.REFRESH_TOKEN_EXPIRY);
		await RefreshToken.createRefreshToken({
			token_hash: refreshToken,
			user_id: user.id,
			expires_at: expiresAt
		});

		// update last_login
		await Users.updateUserDetailsByQuery({ where: { id: user.id }}, { last_login: new Date() });

		return {
			status: 'true',
			message: SUCCESS_MESSAGES.LOGIN_SUCCESSFUL,
			data: {
				id: user.id,
				first_name: user.first_name,
				last_name: user.last_name,
				email: user.email,
				role: user.Role ? user.Role.name : null,
				workspace_name: user.Workspace ? user.Workspace.name : null,
				workspace_id: user.workspace_id,
				description: user.Workspace ?  user.Workspace.description: null,
				accessToken,
				refreshToken
			} 
		};
	} catch (err) {
		logger.error('authService.js: login() error: ', err);
		throw err;
	}
}

/**
 * Refreshes access token using valid refresh token
 * @param {string} refreshToken - Valid refresh token
 * @returns {Object} New access token
 * @throws {Error} 401 for invalid or expired refresh token
 */
async function refreshAccessToken(refreshToken) {
	try {
		// Verify and find refresh token in database
		const tokenRecord = await RefreshToken.getRefreshTokenDetailByQuery({
			where: { token_hash: refreshToken }
		});

		if (!tokenRecord || new Date() > tokenRecord.expires_at) {
			throw { status: HTTP_STATUS.UNAUTHORIZED, message: ERROR_MESSAGES.INVALID_REFRESH_TOKEN };
		}

		// Get user details
		const user = await Users.getUserDetailByQuery({
			attributes: ['id', 'workspace_id', 'role_id', 'status'],
			where: { id: tokenRecord.user_id }
		});

		if (!user || user.status !== 'ACTIVE') {
			throw { status: HTTP_STATUS.UNAUTHORIZED, message: ERROR_MESSAGES.USER_NOT_FOUND_OR_INACTIVE };
		}

		// Generate new access token
		const payload = {
			sub: user.id,
			userId: user.id,
			role: user.role_id,
			workspace_id: user.workspace_id || null
		};

		const newAccessToken = signAccessToken(payload);

		return {
			status: 'true',
			message: ERROR_MESSAGES.TOKEN_REFRESHED_SUCCESS,
			data: {
				accessToken: newAccessToken
			}
		};
	} catch (err) {
		logger.error('authService.js: refreshAccessToken() error: ', err);
		throw err;
	}
}

/**
 * Generate secure token
 */
async function generateToken() {
	const token = crypto.randomBytes(32).toString('hex');
	const tokenHash = await bcrypt.hash(token, 10);
	return { token, tokenHash };
}

/**
 * Create token for user - returns merged token
 */
async function createToken(userId, type, customExpiry = null) {
	const { token, tokenHash } = await generateToken();
	const expiry = customExpiry || TOKEN_EXPIRY[type] || TOKEN_EXPIRY.PASSWORD_RESET;
	const expiredAt = new Date(Date.now() + expiry);

	const tokenRecord = await Tokens.createToken({
		user_id: userId,
		token_hash: tokenHash,
		type,
		expired_at: expiredAt
	});

	return `${tokenRecord.id}.${token}`;
}

/**
 * Verifies a merged token (tokenId.token) of a specific type.
 * Returns validity status and associated user ID if valid.
 *
 * @param {string} mergedToken - The merged token string (id.token).
 * @param {string} type - The token type to verify (e.g. 'reset_password').
 * @returns {Promise<{valid: boolean, userId: string|null, reason?: string}>}
 */
async function verifyToken(mergedToken, type) {
	try {
		const tokenParts = mergedToken.split('.');
		if (tokenParts.length !== 2) {
			logger.error(`authService.js: verifyToken(): ${ERROR_MESSAGES.INVALID_TOKEN_FORMAT}:`, tokenParts.length);
			return { valid: false, userId: null, reason: 'Invalid token format' };
		}

		const tokenId = tokenParts[0];
		const token = tokenParts[1];

		if (!tokenId || !token) {
			logger.error(`authService.js: verifyToken(): ${ERROR_MESSAGES.MISSING_TOKEN_PARTS}:`, { tokenId, token });
			return { valid: false, userId: null, reason: 'Invalid token format' };
		}

		const tokenRecord = await Tokens.getTokenDetailByQuery({
			where: {
				id: tokenId,
				type,
				used_at: null,
				expired_at: { [Op.gt]: new Date() }
			}
		});

		if (!tokenRecord) {
			logger.error(`authService.js: verifyToken(): ${ERROR_MESSAGES.TOKEN_NOT_FOUND_DB} for ID:`, tokenId);
			return { valid: false, userId: null, reason: 'Token not found or expired' };
		}

		// Verify bcrypt hash
		const isValid = await bcrypt.compare(token, tokenRecord.token_hash);
		if (!isValid) {
			logger.error(`authService.js: verifyToken(): ${ERROR_MESSAGES.TOKEN_HASH_MISMATCH} for token:`, token.substring(0, 10) + '...');
			return { valid: false, userId: null, reason: 'Invalid token' };
		}

		// Mark token as used
		await Tokens.updateTokenDetailsByQuery(
			{ where: { id: tokenRecord.id } },
			{ used_at: new Date() }
		);

		return {
			valid: true,
			userId: tokenRecord.user_id
		};
	} catch (error) {
		logger.error(`authService.js: verifyToken(): ${ERROR_MESSAGES.TOKEN_VERIFICATION_EXCEPTION}:`, error);
		return { valid: false, userId: null, reason: 'Token verification failed' };
	}
}

/**
 * Reset user password using secure token-based authentication
 * 
 * - Uses verifyToken function for token validation and user retrieval
 * - Securely hashes new password with bcrypt
 * - Updates user's password hash atomically
 * - Throws well-defined errors with proper status codes
 * 
 * @param {string} token - Password reset token from email link
 * @param {string} newPassword - New password to set for user
 * @returns {Object} Success response with status and message
 * @throws {Error} Validation, authentication, or database errors
 */
async function resetPassword(mergedToken, newPassword) {
	// Validate merged token
	const { valid, userId, reason } = await verifyToken(mergedToken, TOKEN_TYPES.PASSWORD_RESET);
	if (!valid) {
		logger.error(`authService.js: resetPassword(): ${AUTH_ERROR_MESSAGES.TOKEN_VALIDATION_FAILED}:`, reason);
		throw { status: HTTP_STATUS.UNAUTHORIZED, message: AUTH_ERROR_MESSAGES.INVALID_TOKEN };
	}

	try {
		const password_hash = await bcrypt.hash(newPassword, 10);
		const updateResult = await Users.updateUserDetailsByQuery(
			{ where: { id: userId } },
			{ password_hash }
		);

		if (!updateResult || updateResult[0] === 0) {
			throw {
				status: HTTP_STATUS.INTERNAL_SERVER_ERROR,
				message: ERROR_MESSAGES.PASSWORD_UPDATE_FAILED
			};
		}

		return { status: true, message: AUTH_ERROR_MESSAGES.RESET_PASSWORD_SUCCESS };
	} catch (err) {
		logger.error('authService.js: resetPassword() error: ', err);
		throw {
			status: HTTP_STATUS.INTERNAL_SERVER_ERROR,
			message: AUTH_ERROR_MESSAGES.SYSTEM_ERROR
		};
	}
}

/**
 * Handles forgot password request by sending reset email
 * 
 * Process:
 * 1. Validates user exists and is active
 * 2. Generates secure password reset token
 * 3. Creates reset link with token
 * 4. Sends forgot password email to user
 * 
 * @param {string} email - User's email address
 * @returns {Object} Success response with confirmation message
 * @throws {Error} 404 if user not found, 403 if user inactive
 */
async function forgotPassword(email) {
	try {
		// Find user by email (normalized to lowercase)
		const user = await findUserByEmail(email);
    
		// If user not found — do not reveal this information to the client for security reasons.
		// Returning a generic success message prevents attackers from determining whether an email
		// is registered in the system, thus protecting user privacy and preventing account enumeration attacks.
		if (!user) {
			logger.info(`authService.js: forgotPassword(): ${AUTH_ERROR_MESSAGES.NO_USER_FOUND_GENERIC}`);
			return { status: true, message: AUTH_ERROR_MESSAGES.FORGOT_PASSWORD_SUCCESS };
		}
    
		// Generate secure password reset token 
		const resetToken = await createToken(user.id, TOKEN_TYPES.PASSWORD_RESET);
    
		// Build password reset link for frontend
		const resetLink = `${process.env.FRONTEND_URL}/?token=${resetToken}`;
		const userName = getUserFullName(user);
    
		// Send response immediately without waiting for email send
		sendForgotPasswordEmail(user.email, { userName, resetLink })
			.then(() => logger.info(`authService.js: forgotPassword(): ${AUTH_ERROR_MESSAGES.EMAIL_SENT_SUCCESS}`))
			.catch(err => logger.error(`authService.js: forgotPassword(): ${ERROR_MESSAGES.EMAIL_SEND_FAILED}`, err));

		return { status: true, message: AUTH_ERROR_MESSAGES.FORGOT_PASSWORD_SUCCESS };
	} catch (err) {
		logger.error('authService.js: forgotPassword() error: ', err);
		throw err;
	}
}

async function getTenantByDomain(domainName) {
	try {
		const tenant = await Tenants.getTenantDetailByQuery({
			where: { domain: domainName },
			attributes: ['id', 'domain', 'microsoft_client_id', 'tenant_id', 'workspace_id']
		});
		if (!tenant) {
			throw { status: HTTP_STATUS.UNAUTHORIZED, message: AUTH_ERROR_MESSAGES.TENANT_NOT_FOUND };
		}
		return tenant;
	} catch (err) {
		logger.error('authService.js: getTenantByDomain() error: ', err);
		throw err;
	}
}



/**
 * Handles SSO login with Microsoft authentication
 * Validates tokens, finds/creates user, generates JWT tokens
 * @param {Object} ssoData - SSO login data
 * @param {string} ssoData.email - User email address
 * @param {string} ssoData.name - User full name
 * @param {string} ssoData.tenant_id - Tenant ID
 * @param {string} ssoData.id_token - Microsoft ID token
 * @param {string} ssoData.access_token - Microsoft access token
 * @returns {Object} Login response with user_id and tokens
 * @throws {Error} Authentication or validation errors
 */
async function ssoLogin({ email, name, tenant_id, id_token, access_token }) {
	try {
		// Validate Microsoft tokens against Graph API
		await validateMicrosoftTokens(access_token, id_token, email);

		// Find tenant with workspace details
		const tenant = await Tenants.getTenantDetailByQuery({
			where: { tenant_id: tenant_id },
			include: [
				{
					model: workspaces,
					as: 'workspace',
					attributes: ['name', 'description']
				}
			]
		});

		if (!tenant) {
			throw { status: HTTP_STATUS.UNAUTHORIZED, message: AUTH_ERROR_MESSAGES.TENANT_NOT_FOUND };
		}

		// Check if user exists by email
		let user = await Users.getUserDetailByQuery({
			attributes: ['id', 'workspace_id', 'status', 'role_id', 'first_name', 'last_name', 'email'],
			include: [
				{ model: roles, as: 'Role', attributes: ['name'] }
			],
			where: { email: email.toLowerCase() }
		});

		if (!user) {
			// Get default User role ID from database
			const userRole = await Role.getRoleDetailByQuery({
				where: { name: 'user' },
				attributes: ['id', 'name']
			});

			if (!userRole) {
				logger.error(`authService.js: ssoLogin(): ${AUTH_ERROR_MESSAGES.DEFAULT_ROLE_NOT_FOUND}`);
				throw { status: HTTP_STATUS.INTERNAL_SERVER_ERROR, message: AUTH_ERROR_MESSAGES.SYSTEM_ERROR };
			}

			// Parse full name into first and last name
			const { firstName, lastName } = parseFullName(name);

			// Generate secure random password
			const tempPassword = generateRandomPassword(PASSWORD_CONSTANTS.GENERATED_LENGTH);
			const password_hash = await bcrypt.hash(tempPassword, 10);

			// Create new user with ACTIVE status
			const newUser = await Users.createUser({
				email: email.toLowerCase(),
				first_name: firstName,
				last_name: lastName,
				role_id: userRole.id,
				password_hash,
				status: USER_STATUS.ACTIVE,
				workspace_id: tenant.workspace_id
			});

			// Set user data using known values
			user = {
				id: newUser.id,
				first_name: firstName,
				last_name: lastName,
				email: email.toLowerCase(),
				workspace_id: tenant.workspace_id,
				role_id: userRole.id,
				Role: { name: userRole.name }
			};
		} else {
			// Verify existing user is active
			if (user.status !== USER_STATUS.ACTIVE) {
				throw { status: HTTP_STATUS.FORBIDDEN, message: AUTH_ERROR_MESSAGES.USER_NOT_ACTIVE };
			}
		}

		// Generate JWT tokens with consistent payload structure
		const payload = {
			sub: user.id,
			userId: user.id,
			role: user.role_id,
			workspace_id: user.workspace_id || null
		};

		const accessTokenJWT = signAccessToken(payload);
		const refreshTokenJWT = signRefreshToken({ sub: user.id });

		// Store refresh token in database
		const expiresAt = new Date(Date.now() + TOKEN_EXPIRY.REFRESH_TOKEN_EXPIRY);
		await RefreshToken.createRefreshToken({
			token_hash: refreshTokenJWT,
			user_id: user.id,
			expires_at: expiresAt
		});

		// Update user's last login timestamp
		await Users.updateUserDetailsByQuery(
			{ where: { id: user.id } },
			{ last_login: new Date() }
		);

		return {
			id: user.id,
			first_name: user.first_name,
			last_name: user.last_name,
			email: user.email,
			role: user.Role ? user.Role.name : null,
			workspace_name: tenant?.workspace?.name || null,
			workspace_id: user.workspace_id,
			description: tenant?.workspace?.description || null,
			accessToken: accessTokenJWT,
			refreshToken: refreshTokenJWT
		};
	} catch (error) {
		logger.error('authService.js: ssoLogin() error: ', error);
    
		// Don't expose internal error details to client
		if (error.status) {
			throw error;
		}
    
		throw {
			status: HTTP_STATUS.INTERNAL_SERVER_ERROR,
			message: AUTH_ERROR_MESSAGES.SYSTEM_ERROR
		};
	}
}

module.exports = { 
	login,
	refreshAccessToken,
	createToken,
	verifyToken,
	resetPassword,
	forgotPassword,
	getTenantByDomain,
	ssoLogin
};
