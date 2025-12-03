require('dotenv').config();
const request = require('supertest');
const fmsController = require('../src/controllers/fmsController');
const fmsService = require('../src/services/fmsService');
const { HTTP_STATUS, ERROR_MESSAGES, SUCCESS_MESSAGES } = require('../src/utils/constants');

// Import optimized helpers
const {
	COMMON_IDS,
	testData,
	mockResponses,
	errorScenarios,
	edgeCases,
	setupMocks,
	teardownMocks,
	mockServiceSuccess,
	mockServiceError,
	createMissingFieldTest,
	mockAuthMiddleware
} = require('./helpers');

// Mock services using helper
jest.mock('../src/services/fmsService');
jest.mock('@wmp-pmpi/pmpi-db', () => ({
	getDbServices: () => ({
		Users: {},
		RefreshToken: {},
		Tokens: {},
		Tenants: {},
		Role: {},
		Space: {},
		SpaceUser: {},
		Project: {},
		ProjectUser: {},
		Files: {}
	}),
	getDbModels: () => ({
		roles: {},
		workspaces: {},
		users: {},
		spaces: {}
	}),
	getDbInstance: () => ({
		connectDB: jest.fn(),
		QueryTypes: { SELECT: 'SELECT' }
	}),
	getDbUtils: () => ({
		ExecuteQuery: {},
		Connection: {
			getDbInstance: () => ({
				QueryTypes: { SELECT: 'SELECT' }
			})
		}
	})
}));

// Create app using helper
const express = require('express');
const app = express();
app.use(express.json());
app.use(mockAuthMiddleware);
app.post('/file/pre/upload', fmsController.createPresignedPost);
app.post('/file/post/upload', fmsController.updateFileAfterUpload);
app.get('/file/:fileId', fmsController.fetchFile);
app.delete('/file/*', (req, res) => {
	req.params.key = req.params[0];
	fmsController.deleteFile(req, res);
});
app.get('/file/url/*', (req, res) => {
	req.params.key = req.params[0];
	fmsController.getAccessUrlByKey(req, res);
});

describe('FMS API Tests', () => {
	beforeEach(setupMocks);
	afterEach(teardownMocks);
	afterAll(() => jest.clearAllTimers());

	describe('POST /file/pre/upload - Create Presigned Upload URL', () => {
		test('should create presigned URL successfully', async () => {
			mockServiceSuccess(fmsService, 'createPresignedPost', mockResponses.mockFileUpload);

			const response = await request(app)
				.post('/file/pre/upload')
				.send(testData.validFile);

			expect(response.status).toBe(HTTP_STATUS.OK);
			expect(response.body.status).toBe(true);
			expect(response.body.msg).toBe(SUCCESS_MESSAGES.PRESIGNED_OBJECT_SUCCESS);
			expect(response.body.data).toEqual(mockResponses.mockFileUpload);
			expect(fmsService.createPresignedPost).toHaveBeenCalledWith(COMMON_IDS.USER_ID, testData.validFile);
		});

		test('should return 400 when file_category is missing', async () => {
			const { data } = createMissingFieldTest('file_category', testData.validFile);
			const response = await request(app)
				.post('/file/pre/upload')
				.send(data);

			expect(response.status).toBe(HTTP_STATUS.BAD_REQUEST);
			expect(response.body.status).toBe(false);
			expect(response.body.msg).toBe(ERROR_MESSAGES.ALL_FIELDS_REQUIRED);
		});

		test('should return 400 when file_name is missing', async () => {
			const { data } = createMissingFieldTest('file_name', testData.validFile);
			const response = await request(app)
				.post('/file/pre/upload')
				.send(data);

			expect(response.status).toBe(HTTP_STATUS.BAD_REQUEST);
			expect(response.body.status).toBe(false);
			expect(response.body.msg).toBe(ERROR_MESSAGES.ALL_FIELDS_REQUIRED);
		});

		test('should return 400 when file_size is missing', async () => {
			const { data } = createMissingFieldTest('file_size', testData.validFile);
			const response = await request(app)
				.post('/file/pre/upload')
				.send(data);

			expect(response.status).toBe(HTTP_STATUS.BAD_REQUEST);
			expect(response.body.status).toBe(false);
			expect(response.body.msg).toBe(ERROR_MESSAGES.ALL_FIELDS_REQUIRED);
		});

		test('should return 400 when content_type is missing', async () => {
			const { data } = createMissingFieldTest('content_type', testData.validFile);
			const response = await request(app)
				.post('/file/pre/upload')
				.send(data);

			expect(response.status).toBe(HTTP_STATUS.BAD_REQUEST);
			expect(response.body.status).toBe(false);
			expect(response.body.msg).toBe(ERROR_MESSAGES.ALL_FIELDS_REQUIRED);
		});

		test('should handle service error', async () => {
			const fileError = new Error(testData.fileErrors.invalidType);
			mockServiceError(fmsService, 'createPresignedPost', fileError);

			const response = await request(app)
				.post('/file/pre/upload')
				.send(testData.validFile);

			expect(response.status).toBe(HTTP_STATUS.INTERNAL_SERVER_ERROR);
			expect(response.body.status).toBe(false);
			expect(response.body.msg).toBe(testData.fileErrors.invalidType);
		});
	});

	describe('POST /file/post/upload - Update File After Upload', () => {
		test('should update file after upload successfully', async () => {
			mockServiceSuccess(fmsService, 'updateFileAfterUpload', mockResponses.mockUpdateResult);

			const response = await request(app)
				.post('/file/post/upload')
				.send(testData.updateFileData);

			expect(response.status).toBe(HTTP_STATUS.OK);
			expect(response.body.status).toBe(true);
			expect(response.body.msg).toBe(SUCCESS_MESSAGES.FILE_UPDATED_SUCCESS);
			expect(response.body.data).toEqual(mockResponses.mockUpdateResult);
			expect(fmsService.updateFileAfterUpload).toHaveBeenCalledWith(COMMON_IDS.FILE_ID);
		});

		test('should return 400 when file_id is missing', async () => {
			const response = await request(app)
				.post('/file/post/upload')
				.send(edgeCases.emptyObject);

			expect(response.status).toBe(HTTP_STATUS.BAD_REQUEST);
			expect(response.body.status).toBe(false);
			expect(response.body.msg).toBe(ERROR_MESSAGES.ALL_FIELDS_REQUIRED);
		});

		test('should handle service error', async () => {
			const fileError = new Error(testData.fileErrors.notFound);
			mockServiceError(fmsService, 'updateFileAfterUpload', fileError);

			const response = await request(app)
				.post('/file/post/upload')
				.send(testData.updateFileData);

			expect(response.status).toBe(HTTP_STATUS.INTERNAL_SERVER_ERROR);
			expect(response.body.status).toBe(false);
			expect(response.body.msg).toBe(testData.fileErrors.notFound);
		});
	});

	describe('GET /file/:fileId - Fetch File', () => {
		test('should fetch file successfully', async () => {
			mockServiceSuccess(fmsService, 'fetchFile', mockResponses.mockFileData);

			const response = await request(app)
				.get(`/file/${COMMON_IDS.FILE_ID}`);

			expect(response.status).toBe(HTTP_STATUS.OK);
			expect(response.body.status).toBe(true);
			expect(response.body.msg).toBe(SUCCESS_MESSAGES.FILE_FETCHED_SUCCESS);
			expect(response.body.data).toEqual(mockResponses.mockFileData);
			expect(fmsService.fetchFile).toHaveBeenCalledWith(COMMON_IDS.FILE_ID);
		});

		test('should handle service error', async () => {
			const fileError = new Error(testData.fileErrors.notFound);
			mockServiceError(fmsService, 'fetchFile', fileError);

			const response = await request(app)
				.get(`/file/${COMMON_IDS.FILE_ID}`);

			expect(response.status).toBe(HTTP_STATUS.INTERNAL_SERVER_ERROR);
			expect(response.body.status).toBe(false);
			expect(response.body.msg).toBe(testData.fileErrors.notFound);
		});
	});

	describe('DELETE /file/:key - Delete File', () => {
		test('should delete file successfully', async () => {
			mockServiceSuccess(fmsService, 'deleteFile', mockResponses.mockDeleteResult);

			const response = await request(app)
				.delete(`/file/${testData.fileKey}`);

			expect(response.status).toBe(HTTP_STATUS.OK);
			expect(response.body.status).toBe(true);
			expect(response.body.msg).toBe(SUCCESS_MESSAGES.FILE_DELETED_SUCCESS);
			expect(response.body.data).toEqual(mockResponses.mockDeleteResult);
			expect(fmsService.deleteFile).toHaveBeenCalledWith(testData.fileKey);
		});

		test('should handle service error', async () => {
			const fileError = new Error(testData.fileErrors.notFound);
			mockServiceError(fmsService, 'deleteFile', fileError);

			const response = await request(app)
				.delete(`/file/${testData.fileKey}`);

			expect(response.status).toBe(HTTP_STATUS.INTERNAL_SERVER_ERROR);
			expect(response.body.status).toBe(false);
			expect(response.body.msg).toBe(testData.fileErrors.notFound);
		});
	});

	describe('GET /file/url/:key - Get Access URL by Key', () => {
		test('should get access URL successfully', async () => {
			mockServiceSuccess(fmsService, 'getAccessUrlByKey', mockResponses.mockAccessUrl);

			const response = await request(app)
				.get(`/file/url/${testData.fileKey}`);

			expect(response.status).toBe(HTTP_STATUS.OK);
			expect(response.body.status).toBe(true);
			expect(response.body.msg).toBe(SUCCESS_MESSAGES.ACCESS_URL_GENERATED_SUCCESS);
			expect(response.body.data).toEqual(mockResponses.mockAccessUrl);
			expect(fmsService.getAccessUrlByKey).toHaveBeenCalledWith(testData.fileKey);
		});

		test('should handle service error', async () => {
			const urlError = new Error(testData.fileErrors.urlFailed);
			mockServiceError(fmsService, 'getAccessUrlByKey', urlError);

			const response = await request(app)
				.get(`/file/url/${testData.fileKey}`);

			expect(response.status).toBe(HTTP_STATUS.INTERNAL_SERVER_ERROR);
			expect(response.body.status).toBe(false);
			expect(response.body.msg).toBe(testData.fileErrors.urlFailed);
		});
	});

	describe('Edge Cases and Security Tests', () => {
		test('should handle very large file names', async () => {
			mockServiceSuccess(fmsService, 'createPresignedPost', mockResponses.mockFileUpload);

			const response = await request(app)
				.post('/file/pre/upload')
				.send({
					...testData.validFile,
					file_name: edgeCases.longString + '.pdf'
				});

			expect(response.status).toBe(HTTP_STATUS.OK);
			expect(fmsService.createPresignedPost).toHaveBeenCalledWith(COMMON_IDS.USER_ID, expect.objectContaining({
				file_name: edgeCases.longString + '.pdf'
			}));
		});

		test('should handle special characters in file names', async () => {
			mockServiceSuccess(fmsService, 'createPresignedPost', mockResponses.mockFileUpload);

			const response = await request(app)
				.post('/file/pre/upload')
				.send({
					...testData.validFile,
					file_name: testData.fileNames.specialChars
				});

			expect(response.status).toBe(HTTP_STATUS.OK);
			expect(fmsService.createPresignedPost).toHaveBeenCalledWith(COMMON_IDS.USER_ID, expect.objectContaining({
				file_name: testData.fileNames.specialChars
			}));
		});

		test('should handle zero file size', async () => {
			const sizeError = new Error(testData.fileErrors.invalidSize);
			mockServiceError(fmsService, 'createPresignedPost', sizeError);

			const response = await request(app)
				.post('/file/pre/upload')
				.send({
					...testData.validFile,
					file_size: edgeCases.zeroValue
				});

			expect(response.status).toBe(HTTP_STATUS.INTERNAL_SERVER_ERROR);
			expect(response.body.msg).toBe(testData.fileErrors.invalidSize);
		});

		test('should handle negative file size', async () => {
			const sizeError = new Error(testData.fileErrors.invalidSize);
			mockServiceError(fmsService, 'createPresignedPost', sizeError);

			const response = await request(app)
				.post('/file/pre/upload')
				.send({
					...testData.validFile,
					file_size: edgeCases.negativeValue
				});

			expect(response.status).toBe(HTTP_STATUS.INTERNAL_SERVER_ERROR);
			expect(response.body.msg).toBe(testData.fileErrors.invalidSize);
		});

		test('should handle null values', async () => {
			const response = await request(app)
				.post('/file/pre/upload')
				.send({
					file_category: edgeCases.nullValue,
					file_name: edgeCases.nullValue,
					file_size: edgeCases.nullValue,
					content_type: edgeCases.nullValue
				});

			expect(response.status).toBe(HTTP_STATUS.BAD_REQUEST);
			expect(response.body.msg).toBe(ERROR_MESSAGES.ALL_FIELDS_REQUIRED);
		});

		test('should handle empty strings', async () => {
			const response = await request(app)
				.post('/file/pre/upload')
				.send({
					file_category: edgeCases.emptyString,
					file_name: edgeCases.emptyString,
					file_size: edgeCases.emptyString,
					content_type: edgeCases.emptyString
				});

			expect(response.status).toBe(HTTP_STATUS.BAD_REQUEST);
			expect(response.body.msg).toBe(ERROR_MESSAGES.ALL_FIELDS_REQUIRED);
		});

		test('should handle service error without message', async () => {
			mockServiceError(fmsService, 'createPresignedPost', errorScenarios.serverError);

			const response = await request(app)
				.post('/file/pre/upload')
				.send(testData.validFile);

			expect(response.status).toBe(HTTP_STATUS.INTERNAL_SERVER_ERROR);
			expect(response.body.status).toBe(false);
			expect(response.body.msg).toBe('Internal server error');
		});

		test('should handle URL encoded file keys', async () => {
			mockServiceSuccess(fmsService, 'deleteFile', mockResponses.mockUrlEncodedResult);

			const response = await request(app)
				.delete('/file/attachments/user-123/test%20file.pdf');

			expect(response.status).toBe(HTTP_STATUS.OK);
			expect(fmsService.deleteFile).toHaveBeenCalledWith(`attachments/user-123/${testData.fileNames.urlEncoded}`);
		});

		test('should handle Unicode characters in file names', async () => {
			mockServiceSuccess(fmsService, 'createPresignedPost', mockResponses.mockFileUpload);

			const response = await request(app)
				.post('/file/pre/upload')
				.send({
					...testData.validFile,
					file_name: testData.fileNames.unicode
				});

			expect(response.status).toBe(HTTP_STATUS.OK);
			expect(fmsService.createPresignedPost).toHaveBeenCalledWith(COMMON_IDS.USER_ID, expect.objectContaining({
				file_name: testData.fileNames.unicode
			}));
		});
	});
});