const { BlobServiceClient, generateBlobSASQueryParameters, StorageSharedKeyCredential } = require('@azure/storage-blob');
const { ERROR_MESSAGES } = require('../constants');
const Logger = require('../../../Logger');
const logger = Logger.getInstance('azureBlobStorage');

module.exports = {
	/**
   * Generates a presigned URL for uploading files in Azure Blob Storage
   * Creates SAS token with 1-hour expiry for secure uploads
   * @param {Object} fileData - Information about the file and storage account
   * @param {string} [permissions='w'] - Permissions for the SAS token
   * @returns {Promise<Object>} Object containing uploadUrl, expiresOn, and key
   */
	getPresignedPost: async (fileData, permissions = 'w') => {
		try {
			const { accountName, accountKey, containerName, blobName } = fileData;

			const sharedKeyCredential = new StorageSharedKeyCredential(accountName, accountKey);

			// Set 1-hour expiry for upload URL
			const expiryDate = new Date();
			expiryDate.setHours(expiryDate.getHours() + 1);

			// Generate SAS token for upload
			const sasToken = generateBlobSASQueryParameters(
				{
					containerName,
					blobName,
					permissions,
					expiresOn: expiryDate,
				},
				sharedKeyCredential
			).toString();

			// create the blob client
			const blobServiceClient = new BlobServiceClient(`https://${accountName}.blob.core.windows.net`);
			const blobClient = blobServiceClient.getContainerClient(containerName).getBlobClient(blobName);
			const uploadUrl = `${blobClient.url}?${sasToken}`;

			return {
				uploadUrl,
				expiresOn: expiryDate.toISOString(),
				key: blobName
			};
		} catch (error) {
			logger.error('azureBlobStorage.js: getPresignedPost() error: ', error);
			throw new Error(ERROR_MESSAGES.UPLOAD_URL_GENERATION_FAILED);
		}
	},

	/**
   * Generates a presigned URL for accessing a blob in Azure Blob Storage
   * Creates read-only SAS token with 24-hour expiry for file access
   * @param {Object} fileData - Information about the file and storage account
   * @returns {Promise<Object>} Object containing accessUrl and expiresOn
   */
	getPresignedGet: async (fileData) => {
		try {
			const { accountName, accountKey, containerName, blobName } = fileData;

			const sharedKeyCredential = new StorageSharedKeyCredential(accountName, accountKey);

			// Set 24-hour expiry for access URL
			const expiryDate = new Date();
			expiryDate.setDate(expiryDate.getDate() + 1);

			// Generate read-only SAS token
			const sasToken = generateBlobSASQueryParameters(
				{
					containerName,
					blobName,
					permissions: 'r',
					expiresOn: expiryDate,
				},
				sharedKeyCredential
			).toString();

			//clreate the blob client
			const blobServiceClient = new BlobServiceClient(`https://${accountName}.blob.core.windows.net`);
			const blobClient = blobServiceClient.getContainerClient(containerName).getBlobClient(blobName);
			const accessUrl = `${blobClient.url}?${sasToken}`;

			return {
				accessUrl,
				expiresOn: expiryDate.toISOString()
			};
		} catch (error) {
			logger.error('azureBlobStorage.js: getPresignedGet() error: ', error);
			throw new Error(ERROR_MESSAGES.ACCESS_URL_GENERATION_FAILED);
		}
	},

	/**
   * Deletes a blob from Azure Storage container
   * Uses deleteIfExists to avoid errors if blob already removed
   * @param {Object} fileData - Information about the file and storage account
   * @returns {Promise<boolean>} Success status
   */
	deleteBlob: async (fileData) => {
		try {
			const { accountName, accountKey, containerName, blobName } = fileData;
      
			// Initialize Azure client with credentials
			const sharedKeyCredential = new StorageSharedKeyCredential(
				accountName,
				accountKey
			);
			const blobServiceClient = new BlobServiceClient(
				`https://${accountName}.blob.core.windows.net`,
				sharedKeyCredential
			);

			const blobClient = blobServiceClient
				.getContainerClient(containerName)
				.getBlobClient(blobName);

			// Safe deletion - won't fail if blob doesn't exist
			const deleteResponse = await blobClient.deleteIfExists();

			return deleteResponse.succeeded;
		} catch (error) {
			logger.error('azureBlobStorage.js: deleteBlob() error: ', error);
			throw new Error(ERROR_MESSAGES.BLOB_DELETE_FAILED);
		}
	},
};