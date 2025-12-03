const dbUtil = require('@wmp-pmpi/pmpi-db');
const { ExecuteQuery } = require('@wmp-pmpi/pmpi-db').getDbUtils();
const { generateExcel } = require('../utils/exportUtils');
const { HTTP_STATUS, ERROR_MESSAGES, TIMESHEET_CONSTANTS } = require('../utils/constants');
const { formatTicketNumber } = require('../utils/common');
const Logger = require('../../Logger');
const logger = Logger.getInstance('timesheetService');

/**
 * Get timesheet data for users within specified date range and projects
 * @param {string} fromDate - Start date (YYYY-MM-DD)
 * @param {string} toDate - End date (YYYY-MM-DD)
 * @param {string} userIds - Comma-separated user IDs or "all"
 * @param {string} projectIds - Comma-separated project IDs or "all"
 * @param {string} requestingUserId - ID of user making the request
 * @returns {Promise<Array>} Array of user timesheet data
 */
async function getTimesheetData(fromDate, toDate, userIds, projectIds, requestingUserId) {
	try {
		// Set defaults and normalize user input
		userIds = userIds ? userIds.toString().trim().toLowerCase() : TIMESHEET_CONSTANTS.ALL_FILTER;
		projectIds = projectIds ? projectIds.toString().trim().toLowerCase() : TIMESHEET_CONSTANTS.ALL_FILTER;
    
		// Build dynamic query based on parameters to minimize database calls
		let projectFilter = '';
		let userFilter = '';
		const replacements = { fromDate, toDate, requestingUserId };

		// Handle project filtering
		if (projectIds === TIMESHEET_CONSTANTS.ALL_FILTER) {
			projectFilter = `AND t.project_id IN (
        SELECT DISTINCT project_id FROM project_users WHERE user_id = :requestingUserId
      )`;
		} else {
			const requestedProjectIds = projectIds.split(',').map(id => id.trim());
			projectFilter = `AND t.project_id IN (
        SELECT project_id FROM project_users 
        WHERE user_id = :requestingUserId AND project_id IN (:requestedProjectIds)
      )`;
			replacements.requestedProjectIds = requestedProjectIds;
		}

		// Handle user filtering - only fetch when "all", otherwise use provided IDs
		if (userIds === TIMESHEET_CONSTANTS.ALL_FILTER) {
			userFilter = `AND tw.user_id IN (
        SELECT DISTINCT user_id FROM project_users pu
        WHERE pu.project_id IN (
          SELECT DISTINCT project_id FROM project_users WHERE user_id = :requestingUserId
        )
      )`;
		} else {
			const quotedUserIds = userIds.split(',').map(id => `'${id.trim()}'`).join(',');
			userFilter = `AND tw.user_id IN (${quotedUserIds})`;
		}

		// Single query using JSON subqueries to return structured data
		const result = await ExecuteQuery.query(`
  SELECT 
    (
      SELECT JSON_AGG(user_data)
      FROM (
        SELECT 
          tw.user_id AS id,
          CASE 
            WHEN u.last_name IS NOT NULL AND u.last_name != '' 
            THEN CONCAT(u.first_name, ' ', u.last_name)
            ELSE u.first_name 
          END AS name,
          COUNT(DISTINCT tw.ticket_id) AS total_tasks,
          SUM(tw.time_spent_minutes) AS total_time_minutes
        FROM ticket_worklogs tw
        JOIN users u ON tw.user_id = u.id
        JOIN tickets t ON tw.ticket_id = t.id
        WHERE tw.log_date >= :fromDate 
          AND tw.log_date <= :toDate
          ${projectFilter}
          ${userFilter}
        GROUP BY tw.user_id, u.first_name, u.last_name
      ) AS user_data
    ) AS users,

    (
      SELECT JSON_AGG(daily_data)
      FROM (
        SELECT 
          TO_CHAR(date_series, 'Dy, Mon DD') AS date,
          COALESCE(SUM(tw.time_spent_minutes), 0) AS daily_minutes
        FROM (
          SELECT generate_series(:fromDate::date, :toDate::date, '1 day'::interval)::date AS date_series
        ) dates
        LEFT JOIN ticket_worklogs tw ON tw.log_date = dates.date_series
        LEFT JOIN tickets t ON tw.ticket_id = t.id AND (
          t.project_id IN (
            SELECT DISTINCT project_id FROM project_users WHERE user_id = :requestingUserId
          )
          ${projectIds !== TIMESHEET_CONSTANTS.ALL_FILTER ? `AND t.project_id IN (${replacements.requestedProjectIds ? ':requestedProjectIds' : 'NULL'})` : ''}
        )
        WHERE tw.id IS NULL OR (
          tw.log_date >= :fromDate 
          AND tw.log_date <= :toDate
          ${userIds !== TIMESHEET_CONSTANTS.ALL_FILTER ? `AND tw.user_id IN (${userIds.split(',').map(id => `'${id.trim()}'`).join(',')})` : `AND tw.user_id IN (
            SELECT DISTINCT user_id FROM project_users pu
            WHERE pu.project_id IN (
              SELECT DISTINCT project_id FROM project_users WHERE user_id = :requestingUserId
            )
          )`}
        )
        GROUP BY dates.date_series
        ORDER BY dates.date_series
      ) AS daily_data
    ) AS daily_summary,

    (
      SELECT SUM(tw.time_spent_minutes) AS total_minutes
      FROM ticket_worklogs tw
      JOIN tickets t ON tw.ticket_id = t.id
      WHERE tw.log_date >= :fromDate 
        AND tw.log_date <= :toDate
        ${projectFilter}
        ${userFilter}
    ) AS total_minutes
`, {
			replacements,
			type: dbUtil.getDbUtils().Connection.getDbInstance().QueryTypes.SELECT
		});


		const data = result[0];
		// Format response
		return {
			users: (data.users || []).map(user => ({
				id: user.id,
				name: user.name,
				total_tasks: parseInt(user.total_tasks) || 0,
				total_time: formatTime(parseInt(user.total_time_minutes) || 0)
			})),
			total_working_hours: formatTime(parseInt(data.total_minutes) || 0),
			daily_summary: (data.daily_summary || []).map(day => ({
				date: day.date,
				working_hours: formatTime(parseInt(day.daily_minutes) || 0)
			}))
		};

	} catch (err) {
		logger.error('timesheetService.js: getTimesheetData() error: ', err);
		throw err;
	}
}

/**
 * Format time from minutes to hours and minutes
 * @param {number} minutes - Total minutes
 * @returns {string} Formatted time string (e.g., "2h 30m")
 */
function formatTime(minutes) {
	const hours = Math.floor(minutes / 60);
	const remainingMinutes = minutes % 60;
	return `${hours}h ${remainingMinutes}m`;
}

/**
 * This function is used to get worklog  details with associated tickets of a user by his id
 * @param {*} fromDate fromDate
 * @param {*} toDate toDate
 * @param {*} userId id of the user
 * @returns {Promise<Array>} Array of user worklogs data
 */
const userWorkLogById = async (fromDate, toDate, userId, projectIds, requestingUserId) => {
	try {
		if (!fromDate || !toDate) {
			throw { status: HTTP_STATUS.BAD_REQUEST, message: ERROR_MESSAGES.TIMESHEET_DATE_RANGE_REQUIRED };
		}
		// Set defaults and normalize input
		projectIds = projectIds ? projectIds.toString().trim().toLowerCase() : TIMESHEET_CONSTANTS.ALL_FILTER;
		const replacements = { fromDate, toDate, userId };
		let projectFilter = '';
		// Handle project filtering
		if (projectIds === TIMESHEET_CONSTANTS.ALL_FILTER) {
			projectFilter = `AND t.project_id IN (
        SELECT DISTINCT project_id FROM project_users WHERE user_id = :requestingUserId
      )`;
			replacements.requestingUserId = requestingUserId;
		}
		else {
			const requestedProjectIds = projectIds.split(',').map(id => id.trim());
			projectFilter = `AND t.project_id IN (
        SELECT project_id FROM project_users 
        WHERE user_id = :userId AND project_id IN (:requestedProjectIds)
      )`;
			replacements.requestedProjectIds = requestedProjectIds;
		}
    
		const query = `
    SELECT 
        tw.log_date,
        SUM(tw.time_spent_minutes) AS total_time_spent_minutes,
        t.title,
        t.ticket_number,
        t.id AS ticket_id,
        p.name AS project_name,
        p.ticket_number_prefix
    FROM ticket_worklogs AS tw
    JOIN tickets AS t ON t.id = tw.ticket_id
    JOIN projects AS p ON p.id = t.project_id
    JOIN users AS u ON u.id = tw.user_id
    WHERE tw.user_id = :userId
      AND tw.log_date >= :fromDate 
      AND tw.log_date <= :toDate
      ${projectFilter}
    GROUP BY 
        u.first_name, 
        tw.log_date, 
        t.title, 
        t.ticket_number, 
        t.id, 
        p.name,
        p.ticket_number_prefix
    ORDER BY tw.log_date DESC;
  `;
		// executing query to get data
		const results = await ExecuteQuery.query(query, {
			replacements,
			type: dbUtil.getDbUtils().Connection.getDbInstance().QueryTypes.SELECT
		});
		// Format response
		return results.map(row => ({
			ticketId: row.ticket_id,
			title: row.title,
			ticketNumber: formatTicketNumber(row.ticket_number_prefix, row.project_name, row.ticket_number),
			projectName: row.project_name,
			logDate: row.log_date,
			totalMinutes: formatTime(row.total_time_spent_minutes)
		}));

	}
	catch (err) {
		logger.error('timesheetService.js: userWorkLogById() error: ', err);
		throw err;
	}
};

/**
 * Get detailed timesheet data for Excel export
 * @param {string} fromDate - Start date (YYYY-MM-DD)
 * @param {string} toDate - End date (YYYY-MM-DD)
 * @param {string} userIds - Comma-separated user IDs or "all"
 * @param {string} projectIds - Comma-separated project IDs or "all"
 * @param {string} requestingUserId - ID of user making the request
 * @returns {Promise<Array>} Array of detailed timesheet records
 */
async function getTimesheetExportData(fromDate, toDate, userIds, projectIds, requestingUserId) {
	try {
		// Set defaults and normalize user input
		userIds = userIds ? userIds.toString().trim().toLowerCase() : TIMESHEET_CONSTANTS.ALL_FILTER;
		projectIds = projectIds ? projectIds.toString().trim().toLowerCase() : TIMESHEET_CONSTANTS.ALL_FILTER;
    
		// Build dynamic query based on parameters
		let projectFilter = '';
		let userFilter = '';
		const replacements = { fromDate, toDate, requestingUserId };

		// Handle project filtering
		if (projectIds === TIMESHEET_CONSTANTS.ALL_FILTER) {
			projectFilter = `AND t.project_id IN (
        SELECT DISTINCT project_id FROM project_users WHERE user_id = :requestingUserId
      )`;
		} else {
			const requestedProjectIds = projectIds.split(',').map(id => id.trim());
			projectFilter = `AND t.project_id IN (
        SELECT project_id FROM project_users 
        WHERE user_id = :requestingUserId AND project_id IN (:requestedProjectIds)
      )`;
			replacements.requestedProjectIds = requestedProjectIds;
		}

		// Handle user filtering
		if (userIds === TIMESHEET_CONSTANTS.ALL_FILTER) {
			userFilter = `AND tw.user_id IN (
        SELECT DISTINCT user_id FROM project_users pu
        WHERE pu.project_id IN (
          SELECT DISTINCT project_id FROM project_users WHERE user_id = :requestingUserId
        )
      )`;
		} else {
			const quotedUserIds = userIds.split(',').map(id => `'${id.trim()}'`).join(',');
			userFilter = `AND tw.user_id IN (${quotedUserIds})`;
		}

		// Query for detailed timesheet export data
		const exportData = await ExecuteQuery.query(`
      SELECT 
        CASE 
          WHEN u.last_name IS NOT NULL AND u.last_name != '' 
          THEN CONCAT(u.first_name, ' ', u.last_name)
          ELSE u.first_name 
        END as user,
        CASE 
          WHEN p.ticket_number_prefix IS NOT NULL THEN 
            CONCAT(p.ticket_number_prefix, '-', t.ticket_number)
          ELSE 
            t.ticket_number::text
        END as task_id,
        t.title as task_title,
        p.name as project,
        CONCAT(FLOOR(tw.time_spent_minutes / 60), 'h ', (tw.time_spent_minutes % 60), 'm') as time_spent,
        TO_CHAR(tw.log_date, 'YYYY-MM-DD') as date,
        COALESCE(TO_CHAR(tw.created_at AT TIME ZONE 'Asia/Kolkata', 'HH12:MI AM'), 'N/A') as start_time,
        COALESCE(tw.description, 'No description') as description
      FROM ticket_worklogs tw
      JOIN users u ON tw.user_id = u.id
      JOIN tickets t ON tw.ticket_id = t.id
      JOIN projects p ON t.project_id = p.id
      WHERE tw.log_date >= :fromDate 
        AND tw.log_date <= :toDate
        ${projectFilter}
        ${userFilter}
      ORDER BY tw.log_date, u.first_name, t.ticket_number
    `, {
			replacements,
			type: dbUtil.getDbUtils().Connection.getDbInstance().QueryTypes.SELECT
		});

		return exportData;

	} catch (err) {
		logger.error('timesheetService.js: getTimesheetExportData() error: ', err);
		throw err;
	}
}

/**
 * Generate timesheet Excel file
 * @param {string} fromDate - Start date
 * @param {string} toDate - End date
 * @param {string} userIds - User IDs filter
 * @param {string} projectIds - Project IDs filter
 * @param {string} requestingUserId - Requesting user ID
 * @returns {Promise<Buffer>} Excel file buffer
 */
async function generateTimesheetExcel(fromDate, toDate, userIds, projectIds, requestingUserId) {
	try {
		// Get both detailed and summary data
		const [exportData, summaryData] = await Promise.all([
			getTimesheetExportData(fromDate, toDate, userIds, projectIds, requestingUserId),
			getTimesheetData(fromDate, toDate, userIds, projectIds, requestingUserId)
		]);
    
		if (!exportData || exportData.length === 0) {
			throw { status: HTTP_STATUS.NOT_FOUND, message: ERROR_MESSAGES.TIMESHEET_NO_DATA_FOUND };
		}

		// Configure multi-sheet Excel generation
		const sheets = [
			{
				data: exportData,
				headers: [
					'User',
					'Task ID', 
					'Task Title',
					'Project',
					'Time Spent',
					'Date',
					'Start Time',
					'Description'
				],
				title: `Detailed Timesheet Report (${fromDate} to ${toDate})`,
				sheetName: 'Detailed Report'
			},
			{
				data: [
					...summaryData.users.map(user => ({
						user: user.name,
						total_tasks: user.total_tasks,
						total_time: user.total_time
					})),
					{ user: '', total_tasks: '', total_time: '' },
					{ user: 'TOTAL WORKING HOURS', total_tasks: '', total_time: summaryData.total_working_hours },
					{ user: '', total_tasks: '', total_time: '' },
					{ user: 'DAILY SUMMARY', total_tasks: '', total_time: '' },
					...summaryData.daily_summary.map(day => ({
						user: day.date,
						total_tasks: '',
						total_time: day.working_hours
					}))
				],
				headers: ['User', 'Total Tasks', 'Total Time'],
				title: `Summary Report (${fromDate} to ${toDate})`,
				sheetName: 'Summary'
			}
		];

		return await generateExcel(sheets);
	} catch (err) {
		logger.error('timesheetService.js: generateTimesheetExcel() error: ', err);
		throw err;
	}
}

/**
 * Get dropdown data for timesheet filters
 * @param {string} type - Type of dropdown (e.g., 'users')
 * @param {string} userId - ID of the requesting user
 * @returns {Promise<Array>} Array of dropdown options
 */
async function getTimesheetDropdowns(type, userId) {
	try {
		const normalizedType = (type ?? '').toString().trim().toLowerCase();
		let queryResult;

		switch (normalizedType) {
		case TIMESHEET_CONSTANTS.DROPDOWN_TYPES.USERS:
			queryResult = await ExecuteQuery.query(`
          SELECT DISTINCT 
            u.id,
            CASE 
              WHEN u.last_name IS NOT NULL AND u.last_name != '' 
              THEN CONCAT(u.first_name, ' ', u.last_name)
              ELSE u.first_name 
            END AS name
          FROM users u
          JOIN project_users pu ON u.id = pu.user_id
          WHERE pu.project_id IN (
            SELECT DISTINCT project_id 
            FROM project_users 
            WHERE user_id = :userId
          )
          ORDER BY name
        `, {
				replacements: { userId },
				type: dbUtil.getDbUtils().Connection.getDbInstance().QueryTypes.SELECT
			});

			return queryResult.map(user => ({
				id: user.id,
				name: user.name
			}));

		default:
			throw new Error(ERROR_MESSAGES.INVALID_TYPE(type, TIMESHEET_CONSTANTS.getSupportedDropdownTypes()));
		}

	} catch (err) {
		logger.error('timesheetService.js: getTimesheetDropdowns() error: ', err);
		throw err;
	}
}

module.exports = { getTimesheetData, userWorkLogById, getTimesheetExportData, generateTimesheetExcel, getTimesheetDropdowns };