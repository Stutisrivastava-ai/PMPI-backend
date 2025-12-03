const Logger = require('../../Logger');
const logger = Logger.getInstance('timesheetController');
const timesheetService = require('../services/timesheetService');
const { HTTP_STATUS, ERROR_MESSAGES, SUCCESS_MESSAGES, TIMESHEET_CONSTANTS } = require('../utils/constants');

/**
 * Get timesheet data for users within date range and projects
 * @param {Object} req - Express request object containing fromDate, toDate, userIds, projectIds in query
 * @param {Object} res - Express response object
 * @returns {Object} Response with status, message and timesheet data
 */
async function getTimesheet(req, res) {
	try {
		const { fromDate, toDate, userIds, projectIds } = req.query;

		if (!fromDate || !toDate) {
			return res.status(HTTP_STATUS.BAD_REQUEST).json({ 
				status: false, 
				error: ERROR_MESSAGES.TIMESHEET_DATE_RANGE_REQUIRED 
			});
		}

		const timesheetData = await timesheetService.getTimesheetData(
			fromDate,
			toDate,
			userIds,
			projectIds,
			req.user?.userId
		);

		res.json({
			status: true,
			message: SUCCESS_MESSAGES.TIMESHEET_DATA_FETCHED,
			data: timesheetData
		});
	} catch (err) {
		logger.error('timesheetController.js: getTimesheet() error: ', err);
		const status = err.status || HTTP_STATUS.INTERNAL_SERVER_ERROR;
		res.status(status).json({ status: false, error: err.message || ERROR_MESSAGES.SERVER_ERROR });
	}
}

/**
 * This is used to get worklog details with associated tickets of a user by his id
 * @param {*} req  - Express request object containing fromDate, toDate, userIds, projectIds in query
 * @param {*} res - Express response object
 * @returns {object} Response with status, message and user worklogs data
 */
async function userWorkLogById(req, res) {
	try {
		const { fromDate, toDate, projectIds } = req.query;
		const { user_id } = req.params;
		if (!fromDate || !toDate) {
			return res.status(HTTP_STATUS.BAD_REQUEST).json({
				status: false,
				error: 'fromDate and toDate are required'
			});
		}
		const userWorkLogsData = await timesheetService.userWorkLogById(fromDate, toDate, user_id, projectIds, req.user?.userId);
		res.json({
			status: true,
			message: SUCCESS_MESSAGES.DATA_FETCHED_SUCCESSFULLY,
			data: userWorkLogsData
		});

	} catch (err) {
		logger.error('timesheetController.js: userWorkLogById() error: ', err);
		const status = err.status || HTTP_STATUS.INTERNAL_SERVER_ERROR;
		res.status(status).json({ status: false, error: err.message || ERROR_MESSAGES.SERVER_ERROR });
	}
}


/**
 * Export timesheet data as Excel file
 * @param {Object} req - Express request object containing fromDate, toDate, userIds, projectIds in query
 * @param {Object} res - Express response object
 * @returns {Object} Excel file download
 */
async function exportTimesheet(req, res) {
	try {
		const { fromDate, toDate, userIds, projectIds } = req.query;
    
		if (!fromDate || !toDate) {
			return res.status(HTTP_STATUS.BAD_REQUEST).json({ 
				status: false, 
				error: ERROR_MESSAGES.TIMESHEET_DATE_RANGE_REQUIRED 
			});
		}

		// Generate Excel file
		const excelBuffer = await timesheetService.generateTimesheetExcel(
			fromDate, 
			toDate, 
			userIds, 
			projectIds, 
			req.user?.userId
		);

		// Set response headers for file download
		const filename = `timesheet_report_${fromDate}_to_${toDate}.xlsx`;
		res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
		res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
		res.setHeader('Content-Length', excelBuffer.length);

		// Send Excel file
		res.send(excelBuffer);

	} catch (err) {
		logger.error('timesheetController.js: exportTimesheet() error: ', err);
		const status = err.status || HTTP_STATUS.INTERNAL_SERVER_ERROR;
		res.status(status).json({ status: false, error: err.message || ERROR_MESSAGES.SERVER_ERROR });
	}
}

/**
 * Get dropdowns for timesheet filters
 * @param {Object} req - Express request object with type query parameter
 * @param {Object} res - Express response object
 * @returns {Object} Response with dropdown data
 */
async function getDropdowns(req, res) {
	try {
		const { type } = req.query;
    
		if (!type) {
			return res.status(HTTP_STATUS.BAD_REQUEST).json({
				status: false,
				error: ERROR_MESSAGES.TIMESHEET_TYPE_REQUIRED(TIMESHEET_CONSTANTS.getSupportedDropdownTypes())
			});
		}
    
		const dropdownData = await timesheetService.getTimesheetDropdowns(type, req.user?.userId);
    
		res.json({
			status: true,
			message: SUCCESS_MESSAGES.DATA_FETCHED_SUCCESSFULLY,
			data: dropdownData
		});
	} catch (err) {
		logger.error('timesheetController.js: getDropdowns() error: ', err);
		const status = err.status || HTTP_STATUS.INTERNAL_SERVER_ERROR;
		res.status(status).json({ status: false, error: err.message || ERROR_MESSAGES.SERVER_ERROR });
	}
}

module.exports = { getTimesheet, userWorkLogById, exportTimesheet, getDropdowns };