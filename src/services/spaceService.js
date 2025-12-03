const Logger = require('../../Logger');
const logger = Logger.getInstance('spaceService');
const dbUtil = require('@wmp-pmpi/pmpi-db');
const { Space, SpaceUser } = dbUtil.getDbServices();
const { users } = dbUtil.getDbModels();
const { Sequelize, Op } = require('sequelize');
const { HTTP_STATUS, PROJECT_STATUS, ERROR_MESSAGES, SUCCESS_MESSAGES } = require('../utils/constants');

/**
 * Creates a new space and associates members if provided
 * @param {Object} params - The space creation parameters
 * @param {string} params.name - The name of the space
 * @param {string} params.workspace_id - The ID of the workspace this space belongs to
 * @param {string} params.lead_id - The ID of the space lead/owner
 * @param {string} params.description - Description of the space
 * @param {Array<string>} params.members - Array of user IDs to add as space members
 * @returns {Promise<void>}
 */
async function createSpace({ name, workspace_id, lead_id, description, members }) {
	try {
		// Create space
		const space = await Space.createSpace({
			name,
			description,
			workspace_id,
			owner_id: lead_id
		});

		if(members && members.length > 0) {
			const spaceUsers = [];
			spaceUsers.push(...members.map(member => ({
				space_id: space.id,
				user_id: member
			})));
			await SpaceUser.bulkCreateSpaceUser(spaceUsers);
		}

		return;
	} catch (err) {
		logger.error('spaceService.js: createSpace() error: ', err);
		throw err;
	}
}

/**
 * Retrieves a paginated list of spaces with optional name filtering
 * @param {number} page - The page number for pagination (default: 1)
 * @param {number} limit - Number of items per page (default: 15) 
 * @param {string} name - Optional name filter to search spaces
 * @returns {Promise<Object>} Object containing total count and array of formatted spaces
 */
async function getSpaces(page = 1, limit = 15, name, workspace_id) {
	try {
		const offset = (page - 1) * limit;
		const whereClause = { workspace_id };
    
		if (name) {
			whereClause.name = { [Op.iLike]: `%${name}%` };
		}

		const totalCount = await Space.getSpaceDetailsByQuery({ 
			attributes: ['id'], 
			where: whereClause
		}).then(spaces => spaces.length);

		const spaces = await Space.getSpaceDetailsByQuery({
			attributes: [
				'id', 'name', 'description', 'owner_id', 'created_at',
				[
					Sequelize.literal(`(
          SELECT COUNT(*) 
          FROM projects 
          WHERE projects.space_id = "spaces".id AND projects.status = '${PROJECT_STATUS.ACTIVE}'
        )`),
					'project_count'
				]
			],
			include: [
				{
					model: users,
					as: 'owner',
					attributes: ['first_name', 'last_name']
				},
				{
					model: users,
					as: 'users',
					attributes: ['id', 'first_name', 'last_name'],
					through: { attributes: [] }
				}
			],
			where: whereClause,
			order: [['name', 'ASC']],
			limit,
			offset
		});

		const formattedSpaces = spaces.map(space => ({
			id: space.id,
			name: space.name,
			description: space.description,
			owner_name: space.owner ? `${space.owner.first_name} ${space.owner.last_name}` : null,
			user_count: space.users ? space.users.length : 0,
			project_count: parseInt(
				space.project_count ?? space.dataValues?.project_count ?? 0
			),
			users: space.users ? space.users.sort((a, b) => a.first_name.localeCompare(b.first_name)).map(user => ({
				id: user.id,
				name: user.last_name ? `${user.first_name} ${user.last_name}` : `${user.first_name}`,
			})) : [],
			created_at: space?.dataValues?.created_at || space?.created_at
		}));

		return {
			total: totalCount,
			spaces: formattedSpaces
		};
	} catch (err) {
		logger.error('spaceService.js: getSpaces() error: ', err);
		throw err;
	}
}

/**
 * Updates an existing space and its members
 * @param {string} id - The ID of the space to update
 * @param {Object} params - The space update parameters
 * @param {string} params.name - Updated name of the space
 * @param {string} params.description - Updated description of the space
 * @param {string} params.lead_id - Updated ID of the space lead/owner
 * @param {Array<string>} params.members - Updated array of user IDs for space members
 * @returns {Promise<Object>} Updated space object
 */
async function updateSpace(id, { name, description, lead_id, members }) {
	try {
		const updateData = {};
		if (name) updateData.name = name;
		if (description) updateData.description = description;
		if (lead_id) updateData.owner_id = lead_id;

		await Space.updateSpaceDetailsByQuery({ where: { id } }, updateData);

		if (members) {
			// Remove existing members
			await SpaceUser.deleteSpaceUserDetailsByQuery({ where: { space_id: id } });
      
			// Add new members
			if (members.length > 0) {
				const spaceUsers = members.map(member => ({
					space_id: id,
					user_id: member
				}));
				await SpaceUser.bulkCreateSpaceUser(spaceUsers);
			}
		}

		return { message: SUCCESS_MESSAGES.SPACE_UPDATED_SUCCESS };
	} catch (err) {
		logger.error('spaceService.js: updateSpace() error: ', err);
		throw err;
	}
}

/**
 * Deletes a space by ID
 * @param {string} id - The ID of the space to delete
 * @returns {Promise<Object>} Success message
 */
async function deleteSpace(id) {
	try {
		const space = await Space.getSpaceDetailByQuery({ where: { id } });
		if (!space) {
			throw { status: HTTP_STATUS.NOT_FOUND, message: ERROR_MESSAGES.SPACE_NOT_FOUND };
		}

		await Space.deleteSpaceDetailsByQuery({ where: { id } });
		return { message: SUCCESS_MESSAGES.SPACE_DELETED_SUCCESS };
	} catch (err) {
		logger.error('spaceService.js: deleteSpace() error: ', err);
		throw err;
	}
}

/**
 * Get widget data with total spaces and users count
 * @returns {Promise<Object>} Object containing total spaces and users count
 */
async function getWidgets(workspace_id) {
	try {
		const totalSpaces = await Space.getSpaceDetailsByQuery({ attributes: ['id'], where: { status: 'ACTIVE', workspace_id } }).then(spaces => spaces.length);
		const totalUsers = await dbUtil.getDbUtils().ExecuteQuery.query(
			`SELECT COUNT(DISTINCT su.user_id) as count 
       FROM space_users su 
       JOIN users u ON su.user_id = u.id 
       JOIN spaces s ON su.space_id = s.id 
       WHERE u.workspace_id = :workspace_id 
       AND u.status = 'ACTIVE' 
       AND s.status = 'ACTIVE'`,
			{
				replacements: { workspace_id },
				type: dbUtil.getDbUtils().Connection.getDbInstance().QueryTypes.SELECT
			}
		).then(result => parseInt(result[0]?.count || 0));

		// Get total count of active projects in active spaces for the workspace
		const totalProjects = await dbUtil.getDbUtils().ExecuteQuery.query(
			`SELECT COUNT(p.id) as count 
       FROM projects p 
       JOIN spaces s ON p.space_id = s.id 
       WHERE s.workspace_id = :workspace_id 
       AND p.status = 'ACTIVE' 
       AND s.status = 'ACTIVE'`,
			{
				replacements: { workspace_id },
				type: dbUtil.getDbUtils().Connection.getDbInstance().QueryTypes.SELECT
			}
		).then(result => parseInt(result[0]?.count || 0));

		return {
			total_spaces: totalSpaces,
			total_users: totalUsers,
			total_projects: totalProjects
		};
	} catch (err) {
		logger.error('spaceService.js: getWidgets() error: ', err);
		throw err;
	}
}

module.exports = { createSpace, getSpaces, updateSpace, deleteSpace, getWidgets };