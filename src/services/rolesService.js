const dbUtil = require('@wmp-pmpi/pmpi-db'); // from DB repo
const { Op } = require('sequelize');
const Logger = require('../../Logger');
const logger = Logger.getInstance('rolesService');
const { Role } = dbUtil.getDbServices();

/**
 * Finds role details by name
 * @param {string} name - The name of the role to search for
 * @returns {Promise} Promise that resolves to role details containing id and name
 */
exports.findByNameAndId = async (name) => {
	const whereClause = {};
	if (name) {
		whereClause.name = { [Op.iLike]: `%${name}%` };
	}
	return Role.getRoleDetailsByQuery({ 
		attributes: ['id', 'name'],
		where: whereClause,
		order: [['name', 'ASC']],
	});
};

/**
 * Get role name by role ID
 * @param {string} role_id - User's role ID
 * @returns {Promise<string|null>} Role name or null if not found
 */
exports.getRoleName = async (role_id) => {
	try {
		if (!role_id) return null;
		const roleResult = await Role.getRoleDetailsByQuery({
			attributes: ['name'],
			where: {id: role_id}
		});
		return roleResult[0]?.name || null;
	} catch (err) {
		logger.error('rolesService.js: getRoleName() error: ', err);
		return null;
	}
};
