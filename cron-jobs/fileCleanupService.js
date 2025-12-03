const { FILE_STATUS, CLEANUP_CONFIG, SUCCESS_MESSAGES, TICKET_HISTORY_ACTIONS } = require('../src/utils/constants');
const { deleteBlob } = require('../src/utils/storage/azureBlobStorage');
const dbUtil = require('@wmp-pmpi/pmpi-db');
const { Files, Ticket, TicketComment } = dbUtil.getDbServices();
const { Op } = require('sequelize');
const Logger = require('../Logger');
const logger = Logger.getInstance('fileCleanupService');

/**
 * Permanently deletes files that have been soft-deleted beyond retention period
 * Removes both Azure blobs and database records
 */
const deleteOldSoftDeletedFiles = async () => {
	try {
		// Find files past retention period
		const cutoffDate = new Date(
			Date.now() - CLEANUP_CONFIG.FILE_CLEANUP_INTERVAL_MINUTES * 60000
		);
		const files = await Files.getFileDetailsByQuery({
			where: {
				status: FILE_STATUS.SOFT_DELETE,
				updated_at: {
					[Op.lt]: cutoffDate,
				},
			},
		});

		// if no files to delete, exit early
		if (files.length === 0) {
			logger.info(`fileCleanupService.js: deleteOldSoftDeletedFiles(): ${SUCCESS_MESSAGES.NO_SOFT_DELETED_FILES}`);
			return;
		}

		logger.info(`fileCleanupService.js: deleteOldSoftDeletedFiles(): ${SUCCESS_MESSAGES.FILES_FOUND_FOR_CLEANUP(files.length)}`);

		const allDeletePromises = [];

		// Delete Azure blobs in parallel
		for (const file of files) {
			if (file && file.key) {
				const isPrivate = file.file_acl === 'private';
				const deletePromise = deleteBlob({
					accountName: isPrivate ? process.env.PRIVATE_STORAGE_ACCOUNT_NAME : process.env.PUBLIC_STORAGE_ACCOUNT_NAME,
					accountKey: isPrivate ? process.env.PRIVATE_STORAGE_ACCOUNT_KEY : process.env.PUBLIC_STORAGE_ACCOUNT_KEY,
					containerName: process.env.ATTACHMENTS_AZURE_CONTAINER_NAME,
					blobName: file.key
				});
				allDeletePromises.push(deletePromise);
			}
		}

		await Promise.all(allDeletePromises);

		// Remove database records after successful blob deletion
		const deletionResult = await Files.deleteFileDetailsByQuery({
			where: {
				status: FILE_STATUS.SOFT_DELETE
			}
		});

		logger.info(`fileCleanupService.js: deleteOldSoftDeletedFiles(): ${SUCCESS_MESSAGES.FILES_DELETED_SUCCESS(deletionResult)}`);
	} catch (error) {
		logger.error('fileCleanupService.js: deleteOldSoftDeletedFiles() error: ', error);
	}
};

/**
 * this function permanently deletes tickets that have been soft-deleted beyond retention period
 * also deletes associated attachments from Files table and Azure blobs
 */
const deleteOldSoftDeletedTickets = async () => {
	try{
		// Find files past retention period
		const cutoffDate = new Date(
			Date.now() - CLEANUP_CONFIG.TICKET_CLEANUP_INTERVAL_MINUTES * 60000 // milliseconds
		);

		// fetch tickets soft-deleted before cutoff date
		const ticketsWithAttachments = await Ticket.getTicketDetailsByQuery({
			where: { 
				ticket_status: TICKET_HISTORY_ACTIONS.SOFT_DELETED,
				deleted_at: {
					[Op.lt]: cutoffDate,
				},
			},
			attributes: ['id', 'attachments'],
			raw: true
		});
		const taskIds = ticketsWithAttachments.map(ticket => ticket.id);

		// fetch comments with attachments for these soft deleted tickets
		const comments = await TicketComment.getTicketCommentDetailsByQuery({
			where: { ticket_id: taskIds, attachments: { [Op.ne]: null } },
			attributes: ['attachments'],
			raw: true
		});

		// collect all attachment keys from tickets and comments
		const commentAttachmentKeys = comments
			.filter(comment => comment.attachments?.length > 0)
			.flatMap(comment => comment.attachments.map(att => att.key))
			.filter(Boolean);
		
		const ticketAttachmentKeys = ticketsWithAttachments
			.filter(ticket => ticket.attachments?.length > 0)
			.flatMap(ticket => ticket.attachments.map(att => att.key))
			.filter(Boolean);

		const allAttachmentKeys = [...ticketAttachmentKeys, ...commentAttachmentKeys];
		
		// Soft delete all attachments in Files table
		if (allAttachmentKeys.length > 0) {
			await Files.updateFileDetailsByQuery(
				{ where: { key: allAttachmentKeys } },
				{ status: FILE_STATUS.SOFT_DELETE }
			);
		}

		// Delete tickets from DB
		await Ticket.deleteTicketDetailsByQuery({
			where: { id: taskIds }
		});
	}
	catch(err){
		logger.error('fileCleanupService.js: deleteOldSoftDeletedTickets() error: ', err);
	}
};

module.exports = { deleteOldSoftDeletedFiles, deleteOldSoftDeletedTickets };