
const { verifyAccessToken } = require('./jwt');
const { HTTP_STATUS, ERROR_MESSAGES, AUTH_ERROR_MESSAGES, MICROSOFT_GRAPH_API, TICKET_PREFIX } = require('./constants');
const crypto = require('crypto');
const axios = require('axios');
const Logger = require('../../Logger');
const logger = Logger.getInstance('common');

/**
 * Generates a random password of specified length with letters, digits,
 * and ensures at least one special character from a limited allowed set.
 * Uses crypto for secure randomness and a single loop for efficiency.
 * 
 * @param {number} length - Length of the password (default 12)
 * @returns {string} Randomly generated password
 */
exports.generateRandomPassword = (length = 12) => {
	const lettersDigits = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';
	const specialChars = '!@#$%^&*()-_=+';
	const allChars = lettersDigits + specialChars;

	if (length < 1) return '';

	const randomBytes = crypto.randomBytes(length);
	const specialCharPos = randomBytes[0] % length;

	let resultChars = '';

	for (let i = 0; i < length; i++) {
		if (i === specialCharPos) {
			resultChars += specialChars[randomBytes[i] % specialChars.length];
		} else {
			resultChars += allChars[randomBytes[i] % allChars.length];
		}
	}

	return resultChars;
};

/**
 * Validates Microsoft Graph API tokens and retrieves user info
 * @param {string} accessToken - Microsoft access token
 * @param {string} idToken - Microsoft ID token
 * @param {string} email - User email to validate
 * @returns {Promise<Object>} User info from Microsoft Graph
 * @throws {Error} Token validation error
 */
exports.validateMicrosoftTokens = async (accessToken, idToken, email) => {
	try {
		const response = await axios.get(
			`${MICROSOFT_GRAPH_API.BASE_URL}${MICROSOFT_GRAPH_API.ME_ENDPOINT}`,
			{
				headers: {
					'Authorization': `Bearer ${accessToken}`,
					'Content-Type': 'application/json'
				},
				timeout: 10000
			}
		);

		const userInfo = response.data;

		const emailFromMicrosoft = userInfo.mail?.toLowerCase() || userInfo.userPrincipalName?.toLowerCase();

		if (emailFromMicrosoft !== email.toLowerCase()) {
			throw {
				status: HTTP_STATUS.UNAUTHORIZED,
				message: AUTH_ERROR_MESSAGES.SSO_TOKEN_VALIDATION_FAILED
			};
		}

		return userInfo;
	} catch (error) {
		logger.error('common.js: validateMicrosoftTokens() error: ', error?.message || error);

		// Handle axios response errors
		if (error.response?.status) {
			throw {
				status: error.response.status,
				message: error.response.data?.error?.message || AUTH_ERROR_MESSAGES.SSO_TOKEN_VALIDATION_FAILED
			};
		}

		// Custom or unknown errors
		throw {
			status: HTTP_STATUS.UNAUTHORIZED,
			message: AUTH_ERROR_MESSAGES.SSO_TOKEN_VALIDATION_FAILED
		};
	}
};

/**
 * Parses a full name into first and last name components
 * @param {string} fullName - Full name to parse
 * @returns {Object} Object with firstName and lastName properties
 */
exports.parseFullName = (fullName) => {
	if (!fullName || typeof fullName !== 'string') {
		return { firstName: '', lastName: '' };
	}

	const trimmedName = fullName.trim();
	if (!trimmedName) {
		return { firstName: '', lastName: '' };
	}

	const nameParts = trimmedName.split(/\s+/);
  
	if (nameParts.length === 1) {
		return { firstName: nameParts[0], lastName: '' };
	}
  
	// Take the last word as the last name
	const lastName = nameParts.pop();
	// Combine the remaining words as the first name
	const firstName = nameParts.join(' ');
	// When firstName is empty and only lastName extracted then returning lastName as firstName
	if (firstName.length === 0) {
		return { firstName: lastName, lastName: '' };
	}
  
	return { firstName, lastName };
};

/**
 * Generates ticket number prefix from project name
 * @param {string} projectName - Project name
 * @returns {string} Generated prefix (1-2 uppercase letters)
 */
exports.generateTicketPrefix = (projectName) => {
	if (!projectName) return TICKET_PREFIX.DEFAULT;
  
	const words = projectName.trim().split(/\s+/);
	const firstWord = words[0];
  
	if (words.length === 1) {
		// Single word: if only 1 letter return it, otherwise first 2 letters
		return firstWord.length === 1 ? firstWord.toUpperCase() : firstWord.slice(0, 2).toUpperCase();
	}
  
	// Multiple words: if first word is 1 letter, combine with first letter of second word
	if (firstWord.length === 1) {
		return (firstWord + words[1].charAt(0)).toUpperCase();
	}
  
	// First word has multiple letters: take first 2 letters
	return firstWord.slice(0, 2).toUpperCase();
};

/**
 * Formats ticket number with prefix
 * @param {string|null} prefix - Ticket prefix from project
 * @param {string} projectName - Project name for prefix generation if no prefix
 * @param {number} ticketNumber - Ticket number
 * @returns {string} Formatted ticket number (e.g., "DU-123")
 */
exports.formatTicketNumber = (prefix, projectName, ticketNumber) => {
	const finalPrefix = prefix !== null ? prefix : this.generateTicketPrefix(projectName);
	return `${finalPrefix}-${ticketNumber}`;
};



// Middleware to parse JWT token and add user to request
exports.authenticateToken = (req, res, next) => {
	const authHeader = req.headers['authorization'];
	const token = authHeader && authHeader.split(' ')[1];

	if (!token) {
		return res.status(HTTP_STATUS.UNAUTHORIZED).json({ 
			status: false, 
			error: ERROR_MESSAGES.INVALID_CREDENTIALS 
		});
	}

	try {
		const decoded = verifyAccessToken(token);
		req.user = decoded;
		next();
	} catch (err) {
		return res.status(HTTP_STATUS.UNAUTHORIZED).json({ 
			status: false, 
			error: ERROR_MESSAGES.INVALID_CREDENTIALS
		});
	}
};
