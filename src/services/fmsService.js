const { getPresignedPost, getPresignedGet, deleteBlob } = require('../utils/storage/azureBlobStorage');
const { FILE_ACL, FILE_STATUS, PERMISSION, ERROR_MESSAGES, AZURE_STORAGE, FMS_FILE_CATEGORY } = require('../utils/constants');
const dbUtil = require('@wmp-pmpi/pmpi-db');
const { Files } = dbUtil.getDbServices();
const path = require('path');
const Logger = require('../../Logger');
const logger = Logger.getInstance('fmsService');

/**
 * Generates unique file path with timestamp for Azure blob storage
 * Prevents naming conflicts and organizes files by category/user
 * @param {string} fileCategory - File category (attachments, documents, etc.)
 * @param {string} fileName - Original file name
 * @param {string} userId - User ID
 * @returns {string} Formatted blob path: category/userId/timestamp_filename
 */
function handleFileName(fileCategory, fileName, userId) {
	const timestamp = Date.now();
	return `${fileCategory}/${userId}/${timestamp}_${fileName}`;
}

/**
 * Maps file category to actual Azure container name
 * Routes different file types to appropriate storage containers
 * @param {string} fileCategory - File category
 * @returns {string} Azure container name
 */
function handleContainerName(fileCategory) {
	if (fileCategory === FMS_FILE_CATEGORY.ATTACHMENTS) {
		return process.env.ATTACHMENTS_AZURE_CONTAINER_NAME;
	}
	return fileCategory;
}

/**
 * Validates if file extension is allowed
 * Prevents upload of potentially dangerous file types
 * @param {string} fileName - File name with extension
 * @returns {boolean} True if extension is allowed
 */
function validateFileExtension(fileName) {
	const ext = path.extname(fileName).toLowerCase();
	return AZURE_STORAGE.getAllowedExtensions().includes(ext);
}

/**
 * Validates file size against limits
 * Enforces storage quotas and prevents abuse
 * @param {number} fileSize - File size in bytes
 * @returns {boolean} True if size is valid
 */
function validateFileSize(fileSize) {
	return fileSize > 0 && fileSize <= AZURE_STORAGE.MAX_FILE_SIZE;
}

/**
 * Creates presigned upload URL for file upload to Azure Blob Storage
 * Validates file type, size, creates database record, and generates upload URL
 * @param {string} userId - User ID
 * @param {Object} reqBody - Request body containing file details
 * @param {string} reqBody.file_name - File name
 * @param {number} reqBody.file_size - File size in bytes
 * @param {string} reqBody.content_type - MIME type
 * @param {string} reqBody.file_category - File category
 * @returns {Promise<Object>} Upload URL, file ID, ACL, and metadata
 * @throws {Error} Validation or Azure operation errors
 */
async function createPresignedPost(userId, reqBody) {
	try {
		// Validate file metadata
		if (!reqBody.file_name || !reqBody.file_size || !reqBody.content_type || !reqBody.file_category) {
			throw new Error(ERROR_MESSAGES.FMS_MISSING_FILE_DATA(reqBody.file_name || 'unknown'));
		}

		// Check allowed file types
		if (!validateFileExtension(reqBody.file_name)) {
			throw new Error(ERROR_MESSAGES.FMS_INVALID_FILE_TYPE(reqBody.file_name));
		}

		// Enforce size limits
		if (!validateFileSize(reqBody.file_size)) {
			if (reqBody.file_size <= 0) {
				throw new Error(ERROR_MESSAGES.FMS_INVALID_FILE_SIZE(reqBody.file_name));
			}
			throw new Error(ERROR_MESSAGES.FMS_FILE_TOO_LARGE(reqBody.file_name, Math.round(AZURE_STORAGE.MAX_FILE_SIZE / (1024 * 1024))));
		}

		// Determine storage access level based on category
		let fileAcl = FILE_ACL.PUBLIC;
		const privateAclSet = process.env.PRIVATE_ACL_SET;
		if (privateAclSet && privateAclSet.split(',').includes(reqBody.file_category)) {
			fileAcl = FILE_ACL.PRIVATE;
		}

		// Build file metadata for database storage
		const preFileObj = {
			key: handleFileName(reqBody.file_category, reqBody.file_name, userId),
			file_name: Date.now() + '_' + reqBody.file_name,
			original_file_name: reqBody.file_name,
			file_size: reqBody.file_size,
			content_type: reqBody.content_type,
			bucket: handleContainerName(reqBody.file_category),
			region: process.env.AZURE_REGION,
			file_acl: fileAcl,
			uploaded_by: userId,
			status: FILE_STATUS.PENDING
		};

		// Store file metadata in database
		const fileData = await Files.createFile(preFileObj);

		// Configure Azure storage credentials based on ACL
		const isPrivate = fileAcl === FILE_ACL.PRIVATE;
		const azureFileData = {
			accountName: isPrivate ? process.env.PRIVATE_STORAGE_ACCOUNT_NAME : process.env.PUBLIC_STORAGE_ACCOUNT_NAME,
			accountKey: isPrivate ? process.env.PRIVATE_STORAGE_ACCOUNT_KEY : process.env.PUBLIC_STORAGE_ACCOUNT_KEY,
			containerName: fileData.bucket,
			blobName: fileData.key,
		};

		// Generate upload URL with SAS token
		const presignedObj = await getPresignedPost(azureFileData, PERMISSION.WRITE);
    
		// Return upload URL and file metadata
		return {
			...presignedObj,
			file_id: fileData.id,
			file_acl: fileAcl
		};
	} catch (err) {
		logger.error('fmsService.js: createPresignedPost() error: ', err);
		throw err;
	}
}

/**
 * Updates file status to SUCCESS after successful upload to Azure
 * Sets permanent URL for public files
 * @param {string} fileId - File ID from database
 * @returns {Promise<Object>} Success status
 * @throws {Error} If file not found or update fails
 */
async function updateFileAfterUpload(fileId) {
	try {
		// Retrieve file metadata
		const fileData = await Files.getFileDetailsById(fileId);
    
		if (!fileData) {
			throw new Error(ERROR_MESSAGES.FMS_FILE_NOT_FOUND(fileId));
		}

		// Mark file as successfully uploaded and set access URL
		const updateData = { status: FILE_STATUS.SUCCESS };
		let access_url = null;
    
		if (fileData.file_acl === FILE_ACL.PUBLIC) {
			// Public files get permanent direct URLs
			const accountName = process.env.PUBLIC_STORAGE_ACCOUNT_NAME;
			access_url = `https://${accountName}.blob.core.windows.net/${fileData.bucket}/${fileData.key}`;
			updateData.url = access_url;
		} else {
			// Private files get temporary signed URLs
			const urlResult = await getAccessUrlByKey(fileData.key);
			access_url = urlResult.url;
		}

		// Update file status in database
		await Files.updateFileDetailsByQuery({ where: { id: fileId } }, updateData);
    
		// Return file info with access URL
		return {
			success: true,
			file_data: {
				id: fileData.id,
				key: fileData.key,
				original_file_name: fileData.original_file_name,
				file_name: fileData.file_name,
				access_url: access_url
			}
		};
	} catch (err) {
		logger.error('fmsService.js: updateFileAfterUpload() error: ', err);
		throw err;
	}
}

/**
 * Fetches file details from database
 * @param {string} fileId - File ID from database
 * @returns {Promise<Object>} File details
 * @throws {Error} If file not found
 */
async function fetchFile(fileId) {
	try {
		// Fetch file record from database
		const fileData = await Files.getFileDetailsById(fileId);
    
		if (!fileData) {
			throw new Error(ERROR_MESSAGES.FMS_FILE_NOT_FOUND(fileId));
		}

		return fileData;
	} catch (err) {
		logger.error('fmsService.js: fetchFile() error: ', err);
		throw err;
	}
}

/**
 * Gets access URL by file key
 * Generates temporary signed URLs for private file access
 * @param {string} key - File key/path in storage
 * @returns {Promise<Object>} Access URL and expiry
 * @throws {Error} If URL generation fails
 */
async function getAccessUrlByKey(key) {
	try {
		// Configure for private storage access
		const azureFileData = {
			accountName: process.env.PRIVATE_STORAGE_ACCOUNT_NAME,
			accountKey: process.env.PRIVATE_STORAGE_ACCOUNT_KEY,
			containerName: process.env.ATTACHMENTS_AZURE_CONTAINER_NAME,
			blobName: key,
		};

		// Generate signed URL for file access
		const result = await getPresignedGet(azureFileData);
		return { url: result.accessUrl, expiresOn: result.expiresOn };
	} catch (err) {
		logger.error('fmsService.js: getAccessUrlByKey() error: ', err);
		throw err;
	}
}

/**
 * Deletes a file from Azure Blob Storage
 * Removes both the blob and database record permanently
 * @param {string} key - key of the file to delete
 * @returns {Promise<Object>} Success status
 * @throws {Error} If file not found or deletion fails
 */
async function deleteFile(key) {
	try {
		// Find file record by key
		const fileDataArray = await Files.getFileDetailsByQuery({ where: { key } });
		if (!fileDataArray || fileDataArray.length === 0) {
			throw new Error(ERROR_MESSAGES.FMS_FILE_KEY_NOT_FOUND(key));
		}
		const file = fileDataArray[0].dataValues;
    
		// Configure Azure credentials based on file ACL
		const isPrivate = file.file_acl === FILE_ACL.PRIVATE;
		const azureFileData = {
			accountName: isPrivate ? process.env.PRIVATE_STORAGE_ACCOUNT_NAME : process.env.PUBLIC_STORAGE_ACCOUNT_NAME,
			accountKey: isPrivate ? process.env.PRIVATE_STORAGE_ACCOUNT_KEY : process.env.PUBLIC_STORAGE_ACCOUNT_KEY,
			containerName: file.bucket,
			blobName: key,
		};
    
		// Delete from Azure then remove database record
		const result = await deleteBlob(azureFileData);
		await Files.deleteFileDetailsByQuery({ where: { key } });
		return { success: result };
	} catch (err) {
		logger.error('fmsService.js: deleteFile() error: ', err);
		throw err;
	}
}

module.exports = { createPresignedPost, updateFileAfterUpload, fetchFile, deleteFile, getAccessUrlByKey };