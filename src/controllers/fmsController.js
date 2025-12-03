const { createPresignedPost, updateFileAfterUpload, fetchFile, deleteFile, getAccessUrlByKey } = require('../services/fmsService');
const { HTTP_STATUS, ERROR_MESSAGES, SUCCESS_MESSAGES } = require('../utils/constants');
const Logger = require('../../Logger');
const logger = Logger.getInstance('fmsController');

/**
 * POST /file/pre/upload - Create Presigned Upload URL
 * Validates file data and generates Azure upload URL with SAS token
 */
async function createPresignedPostController(req, res) {
	try {
		const reqBody = req.body;
    
		// Validate required file metadata
		if (!reqBody.file_category || !reqBody.file_name || reqBody.file_size === undefined || reqBody.file_size === null || !reqBody.content_type) {
			return res.status(HTTP_STATUS.BAD_REQUEST).json({
				status: false,
				msg: ERROR_MESSAGES.ALL_FIELDS_REQUIRED,
				data: []
			});
		}
    
		// Generate upload URL and file record
		const result = await createPresignedPost(req.user?.userId, reqBody);
    
		// Return upload URL and metadata
		res.status(HTTP_STATUS.OK).json({
			status: true,
			msg: SUCCESS_MESSAGES.PRESIGNED_OBJECT_SUCCESS,
			data: result
		});
	} catch (error) {
		logger.error('fmsController.js: createPresignedPostController() error: ', error);
		res.status(HTTP_STATUS.INTERNAL_SERVER_ERROR).json({
			status: false,
			msg: error.message || ERROR_MESSAGES.SERVER_ERROR,
			data: []
		});
	}
}

/**
 * POST /file/post/upload - Update File After Upload
 * Confirms successful upload and sets file status to SUCCESS
 */
async function updateFileAfterUploadController(req, res) {
	try {
		const { file_id } = req.body;

		// Validate file ID
		if (!file_id) {
			return res.status(HTTP_STATUS.BAD_REQUEST).json({
				status: false,
				msg: ERROR_MESSAGES.ALL_FIELDS_REQUIRED,
				data: []
			});
		}

		// Mark file as successfully uploaded
		const result = await updateFileAfterUpload(file_id);

		// Return file data with access URL
		res.status(HTTP_STATUS.OK).json({
			status: true,
			msg: SUCCESS_MESSAGES.FILE_UPDATED_SUCCESS,
			data: result
		});
	} catch (error) {
		logger.error('fmsController.js: updateFileAfterUploadController() error: ', error);
		res.status(HTTP_STATUS.INTERNAL_SERVER_ERROR).json({
			status: false,
			msg: error.message || ERROR_MESSAGES.SERVER_ERROR,
			data: []
		});
	}
}

/**
 * GET /file/{fileId} - Fetch File URL
 * Retrieves file metadata and access URL from database
 */
async function fetchFileController(req, res) {
	try {
		const { fileId } = req.params;

		// Validate file ID parameter
		if (!fileId) {
			return res.status(HTTP_STATUS.BAD_REQUEST).json({
				status: false,
				msg: ERROR_MESSAGES.ALL_FIELDS_REQUIRED,
				data: []
			});
		}

		// Retrieve file metadata from database
		const result = await fetchFile(fileId);

		// Return file information
		res.status(HTTP_STATUS.OK).json({
			status: true,
			msg: SUCCESS_MESSAGES.FILE_FETCHED_SUCCESS,
			data: result
		});
	} catch (error) {
		logger.error('fmsController.js: fetchFileController() error: ', error);
		res.status(HTTP_STATUS.INTERNAL_SERVER_ERROR).json({
			status: false,
			msg: error.message || ERROR_MESSAGES.SERVER_ERROR,
			data: []
		});
	}
}

/**
 * DELETE /file/{key} - Delete File
 * Removes file from Azure storage and database record
 */
async function deleteFileController(req, res) {
	try {
		const { key } = req.params;

		// Delete file from Azure and database
		const result = await deleteFile(key);

		// Return deletion result
		res.status(HTTP_STATUS.OK).json({
			status: true,
			msg: SUCCESS_MESSAGES.FILE_DELETED_SUCCESS,
			data: result
		});
	} catch (error) {
		logger.error('fmsController.js: deleteFileController() error: ', error);
		res.status(HTTP_STATUS.INTERNAL_SERVER_ERROR).json({
			status: false,
			msg: error.message || ERROR_MESSAGES.SERVER_ERROR,
			data: []
		});
	}
}

/**
 * GET /file/url/{key} - Get Access URL by Key
 * Generates temporary access URL for private files
 */
async function getAccessUrlByKeyController(req, res) {
	try {
		const { key } = req.params;

		// Generate temporary access URL for file
		const result = await getAccessUrlByKey(key);

		// Return signed URL with expiry
		res.status(HTTP_STATUS.OK).json({
			status: true,
			msg: SUCCESS_MESSAGES.ACCESS_URL_GENERATED_SUCCESS,
			data: result
		});
	} catch (error) {
		logger.error('fmsController.js: getAccessUrlByKeyController() error: ', error);
		res.status(HTTP_STATUS.INTERNAL_SERVER_ERROR).json({
			status: false,
			msg: error.message || ERROR_MESSAGES.SERVER_ERROR,
			data: []
		});
	}
}

module.exports = { 
	createPresignedPost: createPresignedPostController, 
	updateFileAfterUpload: updateFileAfterUploadController, 
	fetchFile: fetchFileController,
	deleteFile: deleteFileController,
	getAccessUrlByKey: getAccessUrlByKeyController
};