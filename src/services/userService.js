// services/userService.js
const bcrypt = require('bcrypt');
const dbUtil = require('@wmp-pmpi/pmpi-db');
const { Users, Role, SpaceUser } = dbUtil.getDbServices();
const { roles, users } = dbUtil.getDbModels();
const { Op, Sequelize } = require('sequelize');
const { generateRandomPassword } = require('../utils/common');
const { HTTP_STATUS, TOKEN_TYPES, USER_STATUS, ERROR_MESSAGES, SUCCESS_MESSAGES } = require('../utils/constants');
const authService = require('./authService');
const { sendWelcomeEmail } = require('../utils/emailService/emailService');
const Logger = require('../../Logger');
const logger = Logger.getInstance('userService');

/**
 * Retrieves a paginated list of users with their details including role information
 * Supports name-based search across first and last names
 * @param {number} page - The page number for pagination (default: 1)
 * @param {number} limit - Number of users per page (default: 15)
 * @returns {Object} Object containing total count and array of formatted user objects
 */
async function listUsers(page = 1, limit = 15, name) {
	try {
		const offset = (page - 1) * limit;
		const whereClause = {
			status: { [Op.ne]: USER_STATUS.SOFT_DELETE },
		};
		// Enable search across both name fields with partial matching
		if(name) {
			const searchTerm = name.trim();
			const searchWords = searchTerm.split(/\s+/).filter(word => word.length > 0);
			
			if (searchWords.length === 1) {
				// Single word search - check in first name, last name, or full name
				whereClause[Op.or] = [
					{ first_name: { [Op.iLike]: `%${searchTerm}%` } },
					{ last_name: { [Op.iLike]: `%${searchTerm}%` } },
					Sequelize.where(
						Sequelize.fn('CONCAT', 
							Sequelize.fn('COALESCE', Sequelize.col('first_name'), ''),
							' ',
							Sequelize.fn('COALESCE', Sequelize.col('last_name'), '')
						),
						{ [Op.iLike]: `%${searchTerm}%` }
					)
				];
			} else {
				// Multi-word search - all words must exist in the full name
				const fullNameConditions = searchWords.map(word => 
					Sequelize.where(
						Sequelize.fn('CONCAT', 
							Sequelize.fn('COALESCE', Sequelize.col('first_name'), ''),
							' ',
							Sequelize.fn('COALESCE', Sequelize.col('last_name'), '')
						),
						{ [Op.iLike]: `%${word}%` }
					)
				);
				whereClause[Op.and] = fullNameConditions;
			}
		}

		// Get total count for pagination
		const totalCount = await Users.getUserDetailsByQuery({ attributes: ['id'], where: whereClause }).then(users => users.length);

		// Fetch paginated users with role info
		const users = await Users.getUserDetailsByQuery({
			attributes: ['id', 'first_name', 'last_name', 'email', 'status', 'last_login'],
			include: [
				{
					model: roles,
					as: 'Role',
					attributes: ['name']
				}
			],
			where: whereClause,
			order: [['first_name', 'ASC']],
			limit,
			offset
		});

		// Format user data for response
		const formattedUsers = users.map(u => ({
			id: u.id,
			first_name: u.first_name,
			last_name: u.last_name,
			email: u.email,
			last_login: u.last_login,
			role: u.Role ? u.Role.name : null,
			status: u.status
		}));

		return {
			total: totalCount,
			users: formattedUsers
		};
	} catch (err) {
		logger.error('userService.js: listUsers() error: ', err);
		throw err;
	}
}

/**
 * Creates a new user with the provided details
 * Generates random password and validates role assignment
 * @param {Object} params - The user creation parameters
 * @param {string} params.first_name - User's first name
 * @param {string} params.last_name - User's last name (optional)
 * @param {string} params.email - User's email address
 * @param {string} params.roleName - Name of the role to assign
 * @param {string} params.workspace_id - ID of the workspace
 * @param {boolean} params.send_mail - Whether to send welcome email
 * @param {string} params.inviter_id - ID of the user who is inviting 
 * @returns {Object} Created user object with basic details
 * @throws {Error} If role name is invalid or user creation fails
 */
async function createUser({ first_name, last_name, email, roleName, workspace_id, send_mail = false, inviter_id }) {
	try {
		// Validate and resolve role name to ID
		const role = await Role.getRoleDetailByQuery({ where: { name: { [Op.iLike]: roleName } } });
		if (!role) {
			throw { status: HTTP_STATUS.BAD_REQUEST, message: ERROR_MESSAGES.INVALID_ROLE_NAME };
		}

		// Generate secure random password for new user
		const tempPassword = generateRandomPassword(12);
		const password_hash = await bcrypt.hash(tempPassword, 10);

		// Create user with normalized email
		const user = await Users.createUser({
			first_name,
			last_name: last_name || '',
			email: email.toLowerCase(),
			role_id: role.id,
			password_hash,
			workspace_id
		});

		// Send welcome email if requested (without blocking response)
		if (send_mail) {
			// Fetch inviter name as a Promise
			const inviterNamePromise = inviter_id
				? Users.getUserDetailsById(inviter_id).then(inviter => {
					if (inviter) {
						return `${inviter.first_name} ${inviter.last_name}`.trim();
					}
					return 'Someone from your team'; // default if inviter not found
				}).catch(err => {
					logger.error(`userService.js: createUser() error: ${ERROR_MESSAGES.FAILED_TO_FETCH_INVITER}:`, err);
					return 'Someone from your team'; // fallback on error
				})
				: Promise.resolve('Someone from your team'); // no inviter_id provided, default name

			// When inviter name is resolved, send the email
			inviterNamePromise
				.then(inviterName => sendUserWelcomeEmail(user, tempPassword, inviterName))
				.then(() => logger.info(`userService.js: createUser(): ${ERROR_MESSAGES.EMAIL_SENT_SUCCESSFULLY}`))
				.catch(err => logger.error(`userService.js: createUser() error: ${ERROR_MESSAGES.FAILED_TO_SEND_WELCOME_EMAIL}`, err));
		}

		// Return formatted user data
		return {
			id: user.id,
			first_name: user.first_name,
			last_name: user.last_name,
			email: user.email,
			role: roleName,
			status: user.status
		};
	} catch (err) {
		logger.error('userService.js: createUser() error: ', err);

		// Handle Sequelize unique constraint error for email
		if (
			err.name === 'SequelizeUniqueConstraintError' &&
      Array.isArray(err.errors)
		) {
			const emailError = err.errors.find(e => e.path === 'email');
			if (emailError) {
				throw {
					status: HTTP_STATUS.BAD_REQUEST,
					message: ERROR_MESSAGES.USER_ALREADY_EXISTS
				};
			}
		}
		throw err;
	}
}

/**
 * Send welcome email with password reset link
 */
async function sendUserWelcomeEmail(user, tempPassword, inviterName) {
	try {
		// Generate password reset token
		const resetToken = await authService.createToken(
			user.id, 
			TOKEN_TYPES.PASSWORD_RESET
		);
    
		const resetLink = `${process.env.FRONTEND_URL}?token=${resetToken}`;
		const userName = user.last_name ? `${user.first_name} ${user.last_name}` : user.first_name;

		await sendWelcomeEmail(user.email, {
			userName,
			tempPassword,
			resetLink, 
			inviterName
		});
	} catch (err) {
		logger.error('userService.js: sendUserWelcomeEmail() error: ', err);
	}
}

/**
 * Updates an existing user's details
 * Handles role name resolution and returns updated user data
 * @param {string} id - The ID of the user to update
 * @param {Object} updateData - Object containing fields to update
 * @param {string} [updateData.first_name] - Updated first name
 * @param {string} [updateData.last_name] - Updated last name
 * @param {string} [updateData.email] - Updated email address
 * @param {string} [updateData.roleName] - Updated role name
 * @param {string} [updateData.status] - Updated status
 * @returns {Object} Updated user object with basic details
 * @throws {Error} If role name is invalid or update fails
 */
async function updateUser(id, updateData) {
	try {
		// Convert role name to ID if provided
		if (updateData.roleName) {
			const role = await Role.getRoleDetailByQuery({ where: { name: { [Op.iLike]: updateData.roleName } } });
			if (!role) {
				throw { status: HTTP_STATUS.BAD_REQUEST, message: ERROR_MESSAGES.INVALID_ROLE_NAME };
			}
			updateData.role_id = role.id;
		}

		// Normalize email if provided
		if (updateData.email) {
			updateData.email = updateData.email.toLowerCase();
		}

		// Apply updates to user record
		await Users.updateUserDetailsByQuery({ where: { id } }, updateData);

		// Fetch updated user with role info
		const updatedUser = await Users.getUserDetailByQuery({
			attributes: ['id', 'first_name', 'last_name', 'email', 'status'],
			include: [{ model: roles, as: 'Role', attributes: ['name'] }],
			where: { id }
		});

		// Return formatted updated data
		return {
			id: updatedUser.id,
			first_name: updatedUser.first_name,
			last_name: updatedUser.last_name,
			email: updatedUser.email,
			role: updatedUser.Role ? updatedUser.Role.name : null,
			status: updatedUser.status
		};
	} catch (err) {
		logger.error('userService.js: updateUser() error: ', err);
		throw err;
	}
}

/**
 * Soft deletes a user by changing their status to SOFT_DELETE
 * @param {string} id - The ID of the user to soft delete
 * @returns {Object} Success message object
 * @throws {Error} If user is not found or update fails
 */
async function deleteUser(id) {
	try {
		// Verify user exists before soft deletion
		const user = await Users.getUserDetailByQuery({
			where: { id },
			attributes: ['id', 'email', 'status'],
		});

		if (!user) {
			throw { status: HTTP_STATUS.NOT_FOUND, message: ERROR_MESSAGES.USER_NOT_FOUND };
		}

		// if the user is already soft deleted throw error
		if (user.status === USER_STATUS.SOFT_DELETE) {
			throw { status: HTTP_STATUS.BAD_REQUEST, message: ERROR_MESSAGES.USER_ALREADY_DELETED };
		}

		// Update email to avoid conflicts and perform soft delete
		const updatedEmail = `${user.email}-deleted-${Date.now()}`;
		await Users.updateUserDetailsByQuery(
			{ where: { id } },
			{
				email: updatedEmail,
				status: USER_STATUS.SOFT_DELETE,
			}
		);

		return { message: SUCCESS_MESSAGES.USER_DELETED_SUCCESS };

	} catch (err) {
		logger.error('userService.js: deleteUser() error: ', err);
		throw err;
	}
}

/**
 * Retrieves all users with basic information (id, first_name, last_name)
 * Can filter by workspace or specific space membership
 * @param {string} workspace_id - The workspace ID to filter users
 * @param {string} space_id - Optional space ID to filter users by space
 * @returns {Array} Array of user objects with id, first_name, and last_name
 */
async function getAllUsers(workspace_id, space_id) {
	try {
		let usersList;
		if (space_id) {
			// Get users who are members of specific space
			const spaceUsers = await SpaceUser.getSpaceUserDetailsByQuery({
				attributes: [],
				where: { space_id },
				include: [
					{
						model: users,
						as: 'user', 
						attributes: ['id', 'first_name', 'last_name'],
						where: { workspace_id, status: USER_STATUS.ACTIVE },
					},
				],
				order: [[{ model: users, as: 'user' }, 'first_name', 'ASC']], 
			});

			usersList = spaceUsers.map((su) => su.user); 
		} else {
			// Get all workspace users
			usersList = await Users.getUserDetailsByQuery({
				attributes: ['id', 'first_name', 'last_name'],
				where: { workspace_id, status: USER_STATUS.ACTIVE },
				order: [['first_name', 'ASC']],
			});
		}

		// Format names for dropdown display
		return usersList.map(u => ({
			id: u.id,
			name: u.last_name ? `${u.first_name} ${u.last_name}` : u.first_name
		}));
	} catch (err) {
		logger.error('userService.js: getAllUsers() error: ', err);
		throw err;
	}
}

module.exports = { listUsers, createUser, updateUser, deleteUser, getAllUsers };
