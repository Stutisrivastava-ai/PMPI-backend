require('dotenv').config();
const request = require('supertest');
const spaceController = require('../src/controllers/spaceController');
const spaceService = require('../src/services/spaceService');
const { HTTP_STATUS, ERROR_MESSAGES, SUCCESS_MESSAGES } = require('../src/utils/constants');

// Import optimized helpers
const {
	COMMON_IDS,
	testData,
	mockResponses,
	errorScenarios,
	setupMocks,
	teardownMocks,
	expectCreated,
	expectServerError,
	mockServiceSuccess,
	mockServiceError,
	mockAuthMiddleware
} = require('./helpers');

// Mock services using helper
jest.mock('../src/services/spaceService');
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
app.post('/spaces', spaceController.create);
app.get('/spaces', spaceController.getSpaces);
app.put('/spaces/:space_id', spaceController.updateSpace);
app.delete('/spaces/:space_id', spaceController.deleteSpace);
app.get('/widgets', spaceController.getWidgets);

describe('Space API Tests', () => {
	beforeEach(setupMocks);
	afterEach(teardownMocks);
	afterAll(() => {
		jest.clearAllTimers();
	});

	describe('POST /spaces - Create Space', () => {
		test('should create space successfully', async () => {
			mockServiceSuccess(spaceService, 'createSpace');

			const response = await request(app)
				.post('/spaces')
				.send(testData.validSpace);

			expectCreated(response);
			expect(spaceService.createSpace).toHaveBeenCalledWith(testData.validSpace);
		});

		test('should create space without description and members', async () => {
			mockServiceSuccess(spaceService, 'createSpace');
			// eslint-disable-next-line no-unused-vars
			const { description: _, members: __, ...minimalData } = testData.validSpace;

			const response = await request(app)
				.post('/spaces')
				.send(minimalData);

			expectCreated(response);
			expect(spaceService.createSpace).toHaveBeenCalledWith({
				...minimalData,
				description: undefined,
				members: undefined
			});
		});

		test('should trim and normalize space name', async () => {
			spaceService.createSpace.mockResolvedValue();

			const response = await request(app)
				.post('/spaces')
				.send(testData.spaceTrimData);

			expect(response.status).toBe(HTTP_STATUS.CREATED);
			expect(spaceService.createSpace).toHaveBeenCalledWith(testData.spaceTrimExpected);
		});

		test('should return 400 when name is missing', async () => {
			const response = await request(app)
				.post('/spaces')
				.send(testData.spaceMissingName);

			expect(response.status).toBe(HTTP_STATUS.BAD_REQUEST);
			expect(response.body.status).toBe(false);
			expect(response.body.error).toBe(ERROR_MESSAGES.ALL_FIELDS_REQUIRED);
		});

		test('should return 400 when workspace_id is missing', async () => {
			const response = await request(app)
				.post('/spaces')
				.send(testData.spaceMissingWorkspace);

			expect(response.status).toBe(HTTP_STATUS.BAD_REQUEST);
			expect(response.body.error).toBe(ERROR_MESSAGES.ALL_FIELDS_REQUIRED);
		});

		test('should return 400 when lead_id is missing', async () => {
			const response = await request(app)
				.post('/spaces')
				.send(testData.spaceMissingLead);

			expect(response.status).toBe(HTTP_STATUS.BAD_REQUEST);
			expect(response.body.error).toBe(ERROR_MESSAGES.ALL_FIELDS_REQUIRED);
		});

		test('should handle service error', async () => {
			mockServiceError(spaceService, 'createSpace', errorScenarios.databaseError);

			const response = await request(app)
				.post('/spaces')
				.send(testData.validSpace);

			expectServerError(response, errorScenarios.databaseError.message);
		});
	});

	describe('GET /spaces - Get Spaces', () => {
		test('should get spaces successfully', async () => {
			spaceService.getSpaces.mockResolvedValue(mockResponses.mockSpaces);

			const response = await request(app)
				.get('/spaces')
				.query({ page: testData.spaceQuery.page, limit: testData.spaceQuery.limit });

			expect(response.status).toBe(HTTP_STATUS.OK);
			expect(response.body.status).toBe(true);
			expect(response.body.message).toBe(SUCCESS_MESSAGES.DATA_FETCHED_SUCCESSFULLY);
			expect(response.body.data).toEqual(mockResponses.mockSpaces);
			expect(spaceService.getSpaces).toHaveBeenCalledWith(testData.spaceQuery.page, testData.spaceQuery.limit, undefined, COMMON_IDS.WORKSPACE_ID);
		});

		test('should get spaces with name filter', async () => {
			spaceService.getSpaces.mockResolvedValue(mockResponses.mockSpacesFiltered);

			const response = await request(app)
				.get('/spaces')
				.query({ name: testData.spaceQuery.name });

			expect(response.status).toBe(HTTP_STATUS.OK);
			expect(response.body.data).toEqual(mockResponses.mockSpacesFiltered);
			expect(spaceService.getSpaces).toHaveBeenCalledWith(undefined, undefined, testData.spaceQuery.name, COMMON_IDS.WORKSPACE_ID);
		});

		test('should handle service error', async () => {
			spaceService.getSpaces.mockRejectedValue(errorScenarios.databaseError);

			const response = await request(app)
				.get('/spaces');

			expect(response.status).toBe(HTTP_STATUS.INTERNAL_SERVER_ERROR);
			expect(response.body.status).toBe(false);
			expect(response.body.error).toBe(errorScenarios.databaseError.message);
		});
	});

	describe('PUT /spaces/:space_id - Update Space', () => {
		test('should update space successfully', async () => {
			spaceService.updateSpace.mockResolvedValue(mockResponses.mockSpaceUpdateSuccess);

			const response = await request(app)
				.put(`/spaces/${COMMON_IDS.SPACE_ID}`)
				.send(testData.spaceUpdateData);

			expect(response.status).toBe(HTTP_STATUS.OK);
			expect(response.body.status).toBe(true);
			expect(response.body.message).toBe(SUCCESS_MESSAGES.SPACE_UPDATED_SUCCESS);
			expect(spaceService.updateSpace).toHaveBeenCalledWith(COMMON_IDS.SPACE_ID, testData.spaceUpdateData);
		});

		test('should update space with trimmed values', async () => {
			spaceService.updateSpace.mockResolvedValue(mockResponses.mockSpaceUpdateSuccess);

			const response = await request(app)
				.put(`/spaces/${COMMON_IDS.SPACE_ID}`)
				.send(testData.spaceUpdateTrimData);

			expect(response.status).toBe(HTTP_STATUS.OK);
			expect(spaceService.updateSpace).toHaveBeenCalledWith(COMMON_IDS.SPACE_ID, testData.spaceUpdateTrimExpected);
		});

		test('should handle partial updates', async () => {
			spaceService.updateSpace.mockResolvedValue(mockResponses.mockSpaceUpdateSuccess);

			const response = await request(app)
				.put(`/spaces/${COMMON_IDS.SPACE_ID}`)
				.send(testData.spacePartialUpdate);

			expect(response.status).toBe(HTTP_STATUS.OK);
			expect(spaceService.updateSpace).toHaveBeenCalledWith(COMMON_IDS.SPACE_ID, testData.spacePartialExpected);
		});

		test('should handle service error', async () => {
			spaceService.updateSpace.mockRejectedValue(errorScenarios.spaceNotFoundError);

			const response = await request(app)
				.put(`/spaces/${COMMON_IDS.SPACE_ID}`)
				.send(testData.spaceUpdateErrorData);

			expect(response.status).toBe(HTTP_STATUS.NOT_FOUND);
			expect(response.body.status).toBe(false);
			expect(response.body.error).toBe(ERROR_MESSAGES.SPACE_NOT_FOUND);
		});
	});

	describe('DELETE /spaces/:space_id - Delete Space', () => {
		test('should delete space successfully', async () => {
			spaceService.deleteSpace.mockResolvedValue(mockResponses.mockSpaceDeleteSuccess);

			const response = await request(app)
				.delete(`/spaces/${COMMON_IDS.SPACE_ID}`);

			expect(response.status).toBe(HTTP_STATUS.OK);
			expect(response.body.status).toBe(true);
			expect(response.body.message).toBe(SUCCESS_MESSAGES.SPACE_DELETED_SUCCESS);
			expect(spaceService.deleteSpace).toHaveBeenCalledWith(COMMON_IDS.SPACE_ID);
		});

		test('should handle space not found', async () => {
			spaceService.deleteSpace.mockRejectedValue(errorScenarios.spaceNotFoundError);

			const response = await request(app)
				.delete(`/spaces/${COMMON_IDS.SPACE_ID}`);

			expect(response.status).toBe(HTTP_STATUS.NOT_FOUND);
			expect(response.body.status).toBe(false);
			expect(response.body.error).toBe(ERROR_MESSAGES.SPACE_NOT_FOUND);
		});

		test('should handle service error', async () => {
			spaceService.deleteSpace.mockRejectedValue(errorScenarios.databaseError);

			const response = await request(app)
				.delete(`/spaces/${COMMON_IDS.SPACE_ID}`);

			expect(response.status).toBe(HTTP_STATUS.INTERNAL_SERVER_ERROR);
			expect(response.body.status).toBe(false);
			expect(response.body.error).toBe(errorScenarios.databaseError.message);
		});
	});

	describe('GET /widgets - Get Widgets', () => {
		test('should get widgets successfully', async () => {
			spaceService.getWidgets.mockResolvedValue(mockResponses.mockWidgets);

			const response = await request(app)
				.get('/widgets');

			expect(response.status).toBe(HTTP_STATUS.OK);
			expect(response.body.status).toBe(true);
			expect(response.body.message).toBe(SUCCESS_MESSAGES.DATA_FETCHED_SUCCESSFULLY);
			expect(response.body.data).toEqual(mockResponses.mockWidgets);
			expect(spaceService.getWidgets).toHaveBeenCalledWith(COMMON_IDS.WORKSPACE_ID);
		});

		test('should handle service error', async () => {
			spaceService.getWidgets.mockRejectedValue(errorScenarios.databaseQueryError);

			const response = await request(app)
				.get('/widgets');

			expect(response.status).toBe(HTTP_STATUS.INTERNAL_SERVER_ERROR);
			expect(response.body.status).toBe(false);
			expect(response.body.error).toBe(errorScenarios.databaseQueryError.message);
		});
	});

	describe('Edge Cases and Security Tests', () => {
		test('should handle empty name in create', async () => {
			const response = await request(app)
				.post('/spaces')
				.send(testData.spaceEmptyName);

			expect(response.status).toBe(HTTP_STATUS.BAD_REQUEST);
			expect(response.body.error).toBe(ERROR_MESSAGES.ALL_FIELDS_REQUIRED);
		});

		test('should handle very long space name', async () => {
			spaceService.createSpace.mockResolvedValue();

			const response = await request(app)
				.post('/spaces')
				.send(testData.spaceLongName);

			expect(response.status).toBe(HTTP_STATUS.CREATED);
			expect(spaceService.createSpace).toHaveBeenCalledWith(testData.spaceLongNameExpected);
		});

		test('should handle special characters in space name', async () => {
			spaceService.createSpace.mockResolvedValue();

			const response = await request(app)
				.post('/spaces')
				.send(testData.spaceSpecialChars);

			expect(response.status).toBe(HTTP_STATUS.CREATED);
			expect(spaceService.createSpace).toHaveBeenCalledWith(testData.spaceSpecialCharsExpected);
		});

		test('should handle empty members array', async () => {
			spaceService.createSpace.mockResolvedValue();

			const response = await request(app)
				.post('/spaces')
				.send(testData.spaceEmptyMembers);

			expect(response.status).toBe(HTTP_STATUS.CREATED);
			expect(spaceService.createSpace).toHaveBeenCalledWith(testData.spaceEmptyMembersExpected);
		});

		test('should handle null values in update', async () => {
			spaceService.updateSpace.mockResolvedValue(mockResponses.mockSpaceUpdateSuccess);

			const response = await request(app)
				.put(`/spaces/${COMMON_IDS.SPACE_ID}`)
				.send(testData.spaceNullUpdate);

			expect(response.status).toBe(HTTP_STATUS.OK);
			expect(spaceService.updateSpace).toHaveBeenCalledWith(COMMON_IDS.SPACE_ID, testData.spaceNullUpdateExpected);
		});

		test('should handle service error without message', async () => {
			spaceService.createSpace.mockRejectedValue(errorScenarios.emptyError);

			const response = await request(app)
				.post('/spaces')
				.send(testData.spaceBasicData);

			expect(response.status).toBe(HTTP_STATUS.INTERNAL_SERVER_ERROR);
			expect(response.body.status).toBe(false);
			expect(response.body.error).toBe(ERROR_MESSAGES.SERVER_ERROR);
		});

		test('should handle service error with custom status', async () => {
			spaceService.createSpace.mockRejectedValue(errorScenarios.customSpaceError);

			const response = await request(app)
				.post('/spaces')
				.send(testData.spaceBasicData);

			expect(response.status).toBe(HTTP_STATUS.BAD_REQUEST);
			expect(response.body.status).toBe(false);
			expect(response.body.error).toBe(errorScenarios.customSpaceError.message);
		});
	});
});