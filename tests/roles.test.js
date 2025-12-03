require('dotenv').config();
const request = require('supertest');
const roleController = require('../src/controllers/roleController');
const rolesService = require('../src/services/rolesService');
const { HTTP_STATUS, ERROR_MESSAGES } = require('../src/utils/constants');

// Import optimized helpers
const {
	testData,
	mockResponses,
	errorScenarios,
	edgeCases,
	setupMocks,
	teardownMocks,
	expectSuccess,
	expectServerError,
	mockServiceSuccess,
	mockServiceError,
	mockAuthMiddleware
} = require('./helpers');

// Mock services using helper
jest.mock('../src/services/rolesService');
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
app.get('/roles', roleController.getRole);

describe('Roles API Tests', () => {
	beforeEach(setupMocks);
	afterEach(teardownMocks);
	afterAll(() => jest.clearAllTimers());

	describe('GET /roles - Get Role', () => {
		test('should get role by name successfully', async () => {
			mockServiceSuccess(rolesService, 'findByNameAndId', mockResponses.mockRoles);

			const response = await request(app)
				.get('/roles')
				.query({ name: testData.roleNames.admin });

			expectSuccess(response, mockResponses.mockRoles);
			expect(rolesService.findByNameAndId).toHaveBeenCalledWith(testData.roleNames.admin);
		});

		test('should get all roles when no name provided', async () => {
			mockServiceSuccess(rolesService, 'findByNameAndId', mockResponses.mockAllRoles);

			const response = await request(app).get('/roles');

			expectSuccess(response, mockResponses.mockAllRoles);
			expect(rolesService.findByNameAndId).toHaveBeenCalledWith(undefined);
		});

		test('should handle partial name search', async () => {
			mockServiceSuccess(rolesService, 'findByNameAndId', mockResponses.mockPartialRoles);

			const response = await request(app)
				.get('/roles')
				.query({ name: testData.roleNames.partial });

			expectSuccess(response, mockResponses.mockPartialRoles);
			expect(rolesService.findByNameAndId).toHaveBeenCalledWith(testData.roleNames.partial);
		});

		test('should handle empty name parameter', async () => {
			mockServiceSuccess(rolesService, 'findByNameAndId', mockResponses.mockRoles);

			const response = await request(app)
				.get('/roles')
				.query({ name: edgeCases.emptyString });

			expectSuccess(response, mockResponses.mockRoles);
			expect(rolesService.findByNameAndId).toHaveBeenCalledWith(edgeCases.emptyString);
		});

		test('should return 404 when role not found', async () => {
			mockServiceSuccess(rolesService, 'findByNameAndId', null);

			const response = await request(app)
				.get('/roles')
				.query({ name: testData.roleNames.nonexistent });

			expect(response.status).toBe(HTTP_STATUS.NOT_FOUND);
			expect(response.body.message || response.body.error).toBe(ERROR_MESSAGES.ROLE_NOT_FOUND);
		});

		test('should return empty array when no roles match', async () => {
			mockServiceSuccess(rolesService, 'findByNameAndId', edgeCases.emptyArray);

			const response = await request(app)
				.get('/roles')
				.query({ name: testData.roleNames.nonexistent });

			expectSuccess(response, edgeCases.emptyArray);
		});

		test('should handle service error', async () => {
			mockServiceError(rolesService, 'findByNameAndId', errorScenarios.databaseError);

			const response = await request(app)
				.get('/roles')
				.query({ name: testData.roleNames.admin });

			expectServerError(response, errorScenarios.databaseError.message);
		});

		test('should handle service error without message', async () => {
			mockServiceError(rolesService, 'findByNameAndId', errorScenarios.serverError);

			const response = await request(app)
				.get('/roles')
				.query({ name: testData.roleNames.admin });

			expect(response.status).toBe(HTTP_STATUS.INTERNAL_SERVER_ERROR);
			expect(response.body.status).toBe(false);
			expect(response.body.error).toBe('Internal server error');
		});

		test('should handle service error with custom status', async () => {
			const customError = errorScenarios.customError(HTTP_STATUS.BAD_REQUEST, 'Invalid role name');
			mockServiceError(rolesService, 'findByNameAndId', customError);

			const response = await request(app)
				.get('/roles')
				.query({ name: testData.roleNames.admin });

			expect(response.status).toBe(HTTP_STATUS.BAD_REQUEST);
			expect(response.body.status).toBe(false);
			expect(response.body.error).toBe('Invalid role name');
		});
	});

	describe('Edge Cases and Security Tests', () => {
		test('should handle very long role name', async () => {
			mockServiceSuccess(rolesService, 'findByNameAndId', edgeCases.emptyArray);

			const response = await request(app)
				.get('/roles')
				.query({ name: edgeCases.longString });

			expectSuccess(response, edgeCases.emptyArray);
			expect(rolesService.findByNameAndId).toHaveBeenCalledWith(edgeCases.longString);
		});

		test('should handle special characters in role name', async () => {
			mockServiceSuccess(rolesService, 'findByNameAndId', edgeCases.emptyArray);

			const response = await request(app)
				.get('/roles')
				.query({ name: edgeCases.specialChars });

			expectSuccess(response, edgeCases.emptyArray);
			expect(rolesService.findByNameAndId).toHaveBeenCalledWith(edgeCases.specialChars);
		});

		test('should handle SQL injection attempt', async () => {
			mockServiceSuccess(rolesService, 'findByNameAndId', edgeCases.emptyArray);

			const response = await request(app)
				.get('/roles')
				.query({ name: edgeCases.sqlInjection });

			expectSuccess(response, edgeCases.emptyArray);
			expect(rolesService.findByNameAndId).toHaveBeenCalledWith(edgeCases.sqlInjection);
		});

		test('should handle Unicode characters', async () => {
			mockServiceSuccess(rolesService, 'findByNameAndId', edgeCases.emptyArray);

			const response = await request(app)
				.get('/roles')
				.query({ name: edgeCases.unicodeChars });

			expectSuccess(response, edgeCases.emptyArray);
			expect(rolesService.findByNameAndId).toHaveBeenCalledWith(edgeCases.unicodeChars);
		});

		test('should handle whitespace-only name', async () => {
			mockServiceSuccess(rolesService, 'findByNameAndId', edgeCases.emptyArray);

			const response = await request(app)
				.get('/roles')
				.query({ name: edgeCases.whitespaceString });

			expectSuccess(response, edgeCases.emptyArray);
			expect(rolesService.findByNameAndId).toHaveBeenCalledWith(edgeCases.whitespaceString);
		});

		test('should handle undefined value', async () => {
			mockServiceSuccess(rolesService, 'findByNameAndId', mockResponses.mockRoles);

			const response = await request(app)
				.get('/roles')
				.query({ name: edgeCases.undefinedValue });

			expectSuccess(response, mockResponses.mockRoles);
			expect(rolesService.findByNameAndId).toHaveBeenCalledWith(edgeCases.undefinedValue);
		});

		test('should handle multiple query parameters', async () => {
			mockServiceSuccess(rolesService, 'findByNameAndId', mockResponses.mockRoles);

			const response = await request(app)
				.get('/roles')
				.query({ name: testData.roleNames.admin, extra: 'ignored' });

			expectSuccess(response, mockResponses.mockRoles);
			expect(rolesService.findByNameAndId).toHaveBeenCalledWith(testData.roleNames.admin);
		});

		test('should handle case sensitivity', async () => {
			mockServiceSuccess(rolesService, 'findByNameAndId', mockResponses.mockUpperCaseRoles);

			const response = await request(app)
				.get('/roles')
				.query({ name: testData.roleNames.upperCase });

			expectSuccess(response, mockResponses.mockUpperCaseRoles);
			expect(rolesService.findByNameAndId).toHaveBeenCalledWith(testData.roleNames.upperCase);
		});

		test('should handle numeric role name', async () => {
			mockServiceSuccess(rolesService, 'findByNameAndId', edgeCases.emptyArray);

			const response = await request(app)
				.get('/roles')
				.query({ name: testData.roleNames.numeric });

			expectSuccess(response, edgeCases.emptyArray);
			expect(rolesService.findByNameAndId).toHaveBeenCalledWith(testData.roleNames.numeric);
		});

		test('should handle array in query parameter', async () => {
			mockServiceSuccess(rolesService, 'findByNameAndId', edgeCases.emptyArray);

			const response = await request(app)
				.get('/roles')
				.query({ name: [testData.roleNames.admin, testData.roleNames.user] });

			expectSuccess(response, edgeCases.emptyArray);
			expect(rolesService.findByNameAndId).toHaveBeenCalledWith([testData.roleNames.admin, testData.roleNames.user]);
		});
	});
});