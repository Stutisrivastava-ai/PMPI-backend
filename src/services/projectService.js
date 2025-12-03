const dbUtil = require('@wmp-pmpi/pmpi-db');
const { Project, ProjectUser } = dbUtil.getDbServices();
const { users, spaces } = dbUtil.getDbModels();
const { Op } = require('sequelize');
const { HTTP_STATUS, SUCCESS_MESSAGES, ERROR_MESSAGES, DEFAULT_STATUS_ORDER, TICKET_ATTRIBUTE_TYPES } = require('../utils/constants');
const Logger = require('../../Logger');
const logger = Logger.getInstance('projectService');


/**
 * Set default status order for a project
 * The default order is: To Do, In Progress, Blocked, Review, Closed
 * @param {string} project_id - The ID of the project
 */
async function setDefaultStatusOrder(project_id) {
	try {
		// Build CASE statement dynamically based on DEFAULT_STATUS_ORDER.NAMES
		const orderCases = DEFAULT_STATUS_ORDER.NAMES
			.map((name, index) => `WHEN '${name}' THEN ${index + 1}`)
			.join(' ');

		// Construct the query
		const query = `
			SELECT id FROM ticket_attributes
			WHERE category = :category
			AND project_id IS NULL
			AND name IN (:names)
			ORDER BY CASE name ${orderCases} END
		`;

		// Execute query
		const statusUuids = await dbUtil.getQueryHelper().query(query, {
			replacements: {
				category: TICKET_ATTRIBUTE_TYPES.STATUS,
				names: DEFAULT_STATUS_ORDER.NAMES
			},
			type: dbUtil.getDbUtils().Connection.getDbInstance().QueryTypes.SELECT
		});

		// Update project status_order if records are found
		if (statusUuids.length > 0) {
			const statusOrder = statusUuids.map(row => row.id);
			await Project.updateProjectDetailsByQuery(
				{ where: { id: project_id } },
				{ status_order: statusOrder }
			);
		}
	} catch (err) {
		logger.error('projectService.js: setDefaultStatusOrder() error: ', err);
	}
}

/**
 * Creates a new project and associates members if provided
 * @param {Object} params - The project creation parameters
 * @param {string} params.name - The name of the project
 * @param {string} params.space_id - The ID of the space this project belongs to
 * @param {string} params.lead_id - The ID of the project lead
 * @param {string} params.description - Description of the project
 * @param {string} [params.due_date] - Optional due date of the project
 * @param {Array<string>} params.members - Array of user IDs to add as project members
 * @returns {Promise<Object>} Created project with ID
 */
async function createProject({ name, space_id, lead_id, description, due_date, members, ticket_number_prefix }) {
	try {
		// Create project
		const projectData = {
			name,
			description,
			space_id,
			lead_id,
			ticket_number_prefix
		};
		// Add due_date only if provided
		if (due_date) {
			projectData.due_date = due_date;
		}
    
		const project = await Project.createProject(projectData);

		if(members && members.length > 0) {
			const projectUsers = members.map(member => ({
				project_id: project.id,
				user_id: member
			}));
			await ProjectUser.bulkCreateProjectUser(projectUsers);
		}
		else {
			await ProjectUser.createProjectUser({
				project_id: project.id,
				user_id: lead_id
			});
		}

		return { id: project.id };
	} catch (err) {
		logger.error('projectService.js: createProject() error: ', err);
		if (err.name === 'SequelizeUniqueConstraintError' && err.fields?.ticket_number_prefix) {
			throw { status: HTTP_STATUS.BAD_REQUEST, message: ERROR_MESSAGES.TICKET_PREFIX_ALREADY_EXISTS };
		}
		throw err;
	}
}

/**
 * Retrieves projects with lead name and user count
 * @param {string} space_id - The ID of the space to filter projects
 * @returns {Promise<Array>} Array of formatted projects
 */
async function getProjects(workspace_id) {
	try {
		const projects = await Project.getProjectDetailsByQuery({
			attributes: ['id', 'name', 'description', 'status', 'due_date', 'lead_id', 'ticket_number_prefix'],
			include: [
				{
					model: spaces,
					as: 'space',
					attributes: ['name'],
					where: { workspace_id }
				},
				{
					model: users,
					as: 'lead',
					attributes: ['first_name', 'last_name']
				},
				{
					model: users,
					as: 'users',
					attributes: ['id'],
					through: { attributes: [] }
				}
			],
			order: [['name', 'ASC']]
		});

		const groupedProjects = {};
    
		projects.forEach(project => {
			const spaceName = project.space ? project.space.name : 'Unknown Space';
      
			if (!groupedProjects[spaceName]) {
				groupedProjects[spaceName] = [];
			}
      
			groupedProjects[spaceName].push({
				id: project.id,
				name: project.name,
				description: project.description,
				lead_name: project.lead ? project.lead.last_name ? `${project.lead.first_name} ${project.lead.last_name}` : project.lead.first_name : null,
				total_users: project.users ? project.users.length : 0, //u.last_name ? `${u.first_name} ${u.last_name}` : u.first_name
				status: project.status,
				due_date: project.due_date,
				ticket_number_prefix: project.ticket_number_prefix
			});
		});
    
		return groupedProjects;
	} catch (err) {
		logger.error('projectService.js: getProjects() error: ', err);
		throw err;
	}
}

/**
 * Updates an existing project and its members
 * @param {string} id - The ID of the project to update
 * @param {Object} params - The project update parameters
 * @param {string} params.name - Updated name of the project
 * @param {string} params.description - Updated description of the project
 * @param {string} params.lead_id - Updated ID of the project lead
 * @param {string} params.due_date - Updated due date of the project
 * @param {Array<string>} params.members - Updated array of user IDs for project members
 * @returns {Promise<Object>} Updated project object
 */
async function updateProject(id, { name, description, lead_id, due_date, members, status, space_id, ticket_number_prefix }) {
	try {
		const updateData = {};
		if (name) updateData.name = name;
		updateData.description = description;
		if (lead_id) updateData.lead_id = lead_id;
		if (due_date) updateData.due_date = due_date;
		if (status) updateData.status = status.toUpperCase();
		if (space_id) updateData.space_id = space_id;
		if (ticket_number_prefix !== undefined) updateData.ticket_number_prefix = ticket_number_prefix;
    
		await Project.updateProjectDetailsByQuery({ where: { id } }, updateData);

		if (members) {
			// Remove existing members
			await ProjectUser.deleteProjectUserDetailsByQuery({ where: { project_id: id } });
      
			// Add new members
			if (members.length > 0) {
				const projectUsers = members.map(member => ({
					project_id: id,
					user_id: member
				}));
				await ProjectUser.bulkCreateProjectUser(projectUsers);
			}
		}

		return { message: SUCCESS_MESSAGES.DATA_UPDATED_SUCCESSFULLY };
	} catch (err) {
		logger.error('projectService.js: updateProject() error: ', err);
		if (err.name === 'SequelizeUniqueConstraintError' && err.fields?.ticket_number_prefix) {
			throw { status: HTTP_STATUS.BAD_REQUEST, message: ERROR_MESSAGES.TICKET_PREFIX_ALREADY_EXISTS };
		}
		throw err;
	}
}

/**
 * Deletes a project by ID
 * @param {string} id - The ID of the project to delete
 * @returns {Promise<Object>} Success message
 */
async function deleteProject(id) {
	try {
		const project = await Project.getProjectDetailByQuery({ where: { id } });
		if (!project) {
			throw { status: HTTP_STATUS.NOT_FOUND, message: ERROR_MESSAGES.PROJECT_NOT_FOUND };
		}

		await Project.deleteProjectDetailsByQuery({ where: { id } });
		return { message: SUCCESS_MESSAGES.DATA_DELETED_SUCCESSFULLY };
	} catch (err) {
		logger.error('projectService.js: deleteProject() error: ', err);
		throw err;
	}
}

/**
 * Get dropdown data for project forms
 * @param {string} workspace_id - The workspace ID to filter spaces
 * @param {string} project_id - Optional project ID to get current project users
 * @returns {Promise<Object>} Object containing spaces and project users
 */
async function getDropdowns(workspace_id, project_id) {
	try {
		// Get all spaces in workspace
		const spacesList = await dbUtil.getDbServices().Space.getSpaceDetailsByQuery({
			attributes: ['id', 'name'],
			where: { workspace_id, status: 'ACTIVE' },
			order: [['name', 'ASC']]
		});

		const spaces = spacesList.map(space => ({
			id: space.id,
			name: space.name
		}));

		let projectUsers = [];
		if (project_id) {
			const project = await Project.getProjectDetailByQuery({
				attributes: ['id'],
				include: [{
					model: users,
					as: 'users',
					attributes: ['id', 'first_name', 'last_name'],
					through: { attributes: [] }
				}],
				where: { id: project_id }
			});

			if (project && project.users) {
				projectUsers = project.users.map(user => ({
					id: user.id,
					name: user.last_name ? `${user.first_name} ${user.last_name}` : user.first_name
				}));
			}
		}

		return {
			spaces,
			project_users: projectUsers,
			status: ['ACTIVE', 'INACTIVE', 'COMPLETED', 'ON HOLD']
		};
	} catch (err) {
		logger.error('projectService.js: getDropdowns() error: ', err);
		throw err;
	}
}

/**
 * Get existing ticket prefixes to prevent duplicates
 * @param {string} workspace_id - The workspace ID to filter projects
 * @returns {Promise<Array>} Array of existing prefixes
 */
async function getExistingPrefixes(workspace_id) {
	try {
		const projects = await Project.getProjectDetailsByQuery({
			attributes: ['ticket_number_prefix'],
			include: [{
				model: spaces,
				as: 'space',
				attributes: [],
				where: { workspace_id }
			}],
			where: {
				ticket_number_prefix: { [Op.not]: null }
			}
		});

		return projects.map(project => project.ticket_number_prefix).filter(Boolean);
	} catch (err) {
		logger.error('projectService.js: getExistingPrefixes() error: ', err);
		throw err;
	}
}

module.exports = { createProject, getProjects, updateProject, deleteProject, getDropdowns, getExistingPrefixes, setDefaultStatusOrder };