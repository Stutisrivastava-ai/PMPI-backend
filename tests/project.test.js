require('dotenv').config();
const request = require('supertest');
const projectController = require('../src/controllers/projectController');
const projectService = require('../src/services/projectService');
const { HTTP_STATUS, SUCCESS_MESSAGES } = require('../src/utils/constants');

// Import optimized helpers
const {
	COMMON_IDS,
	testData,
	mockResponses,
	errorScenarios,
	edgeCases,
	setupMocks,
	teardownMocks,
	expectSuccess,
	expectCreated,
	expectBadRequest,
	expectServerError,
	expectUpdated,
	expectDeleted,
	mockServiceSuccess,
	mockServiceError,
	createMissingFieldTest,
	createTrimTest,
	mockAuthMiddleware
} = require('./helpers');

// Mock services using helper
jest.mock('../src/services/projectService');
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
app.get('/projects', projectController.getProjects);
app.post('/projects', projectController.create);
app.get('/projects/dropdowns', projectController.getDropdowns);
app.put('/projects/:project_id', projectController.updateProject);
app.delete('/projects/:project_id', projectController.deleteProject);

describe('Project API Tests', () => {
	beforeEach(setupMocks);
	afterEach(teardownMocks);
	afterAll(() => jest.clearAllTimers());

	describe('POST /projects - Create Project', () => {
		test('should create project successfully', async () => {
			mockServiceSuccess(projectService, 'createProject');

			const response = await request(app)
				.post('/projects')
				.send(testData.validProject);

			expectCreated(response);
			expect(projectService.createProject).toHaveBeenCalledWith(testData.validProject);
		});

		test('should trim and normalize project name', async () => {
			mockServiceSuccess(projectService, 'createProject');
			const { trimmedData, expectedData } = createTrimTest(testData.validProject, ['name', 'description']);

			await request(app)
				.post('/projects')
				.send(trimmedData);

			expect(projectService.createProject).toHaveBeenCalledWith(expectedData);
		});

		test('should fail when name is missing', async () => {
			const { data } = createMissingFieldTest('name', testData.validProject);
			const response = await request(app)
				.post('/projects')
				.send(data);

			expectBadRequest(response);
		});

		test('should fail when name is empty string', async () => {
			const response = await request(app)
				.post('/projects')
				.send(testData.emptyStringFields);

			expectBadRequest(response);
		});

		test('should fail when name is only whitespace', async () => {
			const response = await request(app)
				.post('/projects')
				.send(testData.whitespaceFields);

			expectBadRequest(response);
		});

		test('should fail when space_id is missing', async () => {
			const { data } = createMissingFieldTest('space_id', testData.validProject);
			const response = await request(app)
				.post('/projects')
				.send(data);

			expectBadRequest(response);
		});

		test('should fail when lead_id is missing', async () => {
			const { data } = createMissingFieldTest('lead_id', testData.validProject);
			const response = await request(app)
				.post('/projects')
				.send(data);

			expectBadRequest(response);
		});

		test('should handle service error', async () => {
			mockServiceError(projectService, 'createProject', errorScenarios.databaseError);

			const response = await request(app)
				.post('/projects')
				.send(testData.validProject);

			expectServerError(response, errorScenarios.databaseError.message);
		});

		test('should handle service error with custom status', async () => {
			const customError = errorScenarios.customError(HTTP_STATUS.BAD_REQUEST, 'Invalid space_id');
			mockServiceError(projectService, 'createProject', customError);

			const response = await request(app)
				.post('/projects')
				.send(testData.validProject);

			expectBadRequest(response, customError.message);
		});
	});

	describe('GET /projects - Get Projects', () => {
		test('should get projects successfully', async () => {
			mockServiceSuccess(projectService, 'getProjects', mockResponses.mockProjects);

			const response = await request(app).get('/projects');

			expectSuccess(response, mockResponses.mockProjects);
			expect(projectService.getProjects).toHaveBeenCalledWith(COMMON_IDS.WORKSPACE_ID);
		});

		test('should handle service error', async () => {
			mockServiceError(projectService, 'getProjects', errorScenarios.databaseError);

			const response = await request(app).get('/projects');

			expectServerError(response, errorScenarios.databaseError.message);
		});

		test('should handle empty projects list', async () => {
			mockServiceSuccess(projectService, 'getProjects', edgeCases.emptyObject);

			const response = await request(app).get('/projects');

			expectSuccess(response, edgeCases.emptyObject);
		});
	});

	describe('PUT /projects/:project_id - Update Project', () => {
		test('should update project successfully', async () => {
			mockServiceSuccess(projectService, 'updateProject', mockResponses.successMessage(SUCCESS_MESSAGES.DATA_UPDATED_SUCCESSFULLY));

			const response = await request(app)
				.put(`/projects/${COMMON_IDS.PROJECT_ID}`)
				.send(testData.updateProject);

			expectUpdated(response);
			expect(projectService.updateProject).toHaveBeenCalledWith(COMMON_IDS.PROJECT_ID, testData.updateProject);
		});

		test('should trim and normalize updated fields', async () => {
			mockServiceSuccess(projectService, 'updateProject', mockResponses.successMessage(SUCCESS_MESSAGES.DATA_UPDATED_SUCCESSFULLY));

			await request(app)
				.put(`/projects/${COMMON_IDS.PROJECT_ID}`)
				.send(testData.projectTrimData);

			expect(projectService.updateProject).toHaveBeenCalledWith(COMMON_IDS.PROJECT_ID, testData.projectTrimExpected);
		});

		test('should handle partial updates', async () => {
			mockServiceSuccess(projectService, 'updateProject', mockResponses.successMessage(SUCCESS_MESSAGES.DATA_UPDATED_SUCCESSFULLY));

			await request(app)
				.put(`/projects/${COMMON_IDS.PROJECT_ID}`)
				.send({ status: testData.projectStatus.inactive });

			expect(projectService.updateProject).toHaveBeenCalledWith(COMMON_IDS.PROJECT_ID, { status: testData.projectStatus.inactive });
		});

		test('should handle service error', async () => {
			mockServiceError(projectService, 'updateProject', errorScenarios.notFoundError);

			const response = await request(app)
				.put('/projects/invalid-id')
				.send(testData.updateProject);

			expect(response.status).toBe(HTTP_STATUS.NOT_FOUND);
			expect(response.body.status).toBe(false);
			expect(response.body.error).toBe(errorScenarios.notFoundError.message);
		});

		test('should handle empty request body', async () => {
			mockServiceSuccess(projectService, 'updateProject', mockResponses.successMessage(SUCCESS_MESSAGES.DATA_UPDATED_SUCCESSFULLY));

			const response = await request(app)
				.put(`/projects/${COMMON_IDS.PROJECT_ID}`)
				.send(edgeCases.emptyObject);

			expectUpdated(response);
			expect(projectService.updateProject).toHaveBeenCalledWith(COMMON_IDS.PROJECT_ID, edgeCases.emptyObject);
		});
	});

	describe('DELETE /projects/:project_id - Delete Project', () => {
		test('should delete project successfully', async () => {
			mockServiceSuccess(projectService, 'deleteProject', mockResponses.successMessage(SUCCESS_MESSAGES.DATA_DELETED_SUCCESSFULLY));

			const response = await request(app).delete(`/projects/${COMMON_IDS.PROJECT_ID}`);

			expectDeleted(response);
			expect(projectService.deleteProject).toHaveBeenCalledWith(COMMON_IDS.PROJECT_ID);
		});

		test('should handle project not found', async () => {
			mockServiceError(projectService, 'deleteProject', errorScenarios.notFoundError);

			const response = await request(app).delete('/projects/invalid-id');

			expect(response.status).toBe(HTTP_STATUS.NOT_FOUND);
			expect(response.body.status).toBe(false);
			expect(response.body.error).toBe(errorScenarios.notFoundError.message);
		});

		test('should handle service error', async () => {
			mockServiceError(projectService, 'deleteProject', errorScenarios.databaseError);

			const response = await request(app).delete(`/projects/${COMMON_IDS.PROJECT_ID}`);

			expectServerError(response, errorScenarios.databaseError.message);
		});
	});

	describe('GET /projects/dropdowns - Get Dropdowns', () => {
		test('should get dropdowns successfully', async () => {
			mockServiceSuccess(projectService, 'getDropdowns', mockResponses.mockDropdowns);

			const response = await request(app).get('/projects/dropdowns');

			expectSuccess(response, mockResponses.mockDropdowns);
			expect(projectService.getDropdowns).toHaveBeenCalledWith(COMMON_IDS.WORKSPACE_ID, undefined);
		});

		test('should get dropdowns with project_id', async () => {
			mockServiceSuccess(projectService, 'getDropdowns', mockResponses.mockDropdownsWithUsers);

			const response = await request(app)
				.get('/projects/dropdowns')
				.query({ project_id: COMMON_IDS.PROJECT_ID });

			expectSuccess(response, mockResponses.mockDropdownsWithUsers);
			expect(projectService.getDropdowns).toHaveBeenCalledWith(COMMON_IDS.WORKSPACE_ID, COMMON_IDS.PROJECT_ID);
		});

		test('should handle service error', async () => {
			mockServiceError(projectService, 'getDropdowns', errorScenarios.databaseError);

			const response = await request(app).get('/projects/dropdowns');

			expectServerError(response, errorScenarios.databaseError.message);
		});
	});

	describe('Edge Cases and Security Tests', () => {
		test('should handle malformed JSON', async () => {
			const response = await request(app)
				.post('/projects')
				.set('Content-Type', 'application/json')
				.send(edgeCases.malformedJson);

			expect(response.status).toBe(HTTP_STATUS.BAD_REQUEST);
		});

		test('should handle very long project name', async () => {
			mockServiceSuccess(projectService, 'createProject');
			const longData = { ...testData.validProject, name: edgeCases.longString };

			const response = await request(app)
				.post('/projects')
				.send(longData);

			expectCreated(response);
		});

		test('should handle special characters in project name', async () => {
			mockServiceSuccess(projectService, 'createProject');
			const specialData = { ...testData.validProject, name: edgeCases.specialChars };

			const response = await request(app)
				.post('/projects')
				.send(specialData);

			expectCreated(response);
		});

		test('should handle empty members array', async () => {
			mockServiceSuccess(projectService, 'createProject');
			const emptyMembersData = { ...testData.validProject, members: edgeCases.emptyArray };

			const response = await request(app)
				.post('/projects')
				.send(emptyMembersData);

			expectCreated(response);
		});

		test('should handle null values in request', async () => {
			const nullData = { ...testData.validProject, name: edgeCases.nullValue };
			const response = await request(app)
				.post('/projects')
				.send(nullData);

			expectBadRequest(response);
		});

		test('should handle undefined values in request', async () => {
			const undefinedData = { ...testData.validProject, name: edgeCases.undefinedValue };
			const response = await request(app)
				.post('/projects')
				.send(undefinedData);

			expectBadRequest(response);
		});
	});
});