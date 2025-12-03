const cron = require('node-cron');
const { deleteOldSoftDeletedFiles, deleteOldSoftDeletedTickets } = require('./fileCleanupService');
const { SUCCESS_MESSAGES } = require('../src/utils/constants');
const Logger = require('../Logger');
const logger = Logger.getInstance('cronScheduler');

/**
 * Schedules daily cleanup job for soft-deleted files
 * Runs at midnight to clean up files marked for deletion
 */
const crons = async () => {
	const cronExpression = '0 0 * * *'; // Daily at midnight (00:00)
	cron.schedule(cronExpression, async () => {
		logger.info(`cronScheduler.js: crons(): ${SUCCESS_MESSAGES.CRON_JOB_STARTED}`);
		await deleteOldSoftDeletedFiles();
	});
	
	cron.schedule(cronExpression, async () => {
		logger.info(`cronScheduler.js: crons(): ${SUCCESS_MESSAGES.CRON_JOB_STARTED}`);
		await deleteOldSoftDeletedTickets();
	});
	
};

module.exports = crons;