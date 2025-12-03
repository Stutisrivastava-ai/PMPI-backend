require('dotenv').config();
const request = require('supertest');
const userController = require('../src/controllers/userController');
const userService = require('../src/services/userService');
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
	mockServiceSuccess,
	mockServiceError,
	createMissingFieldTest,
	createTrimTest,
	mockAuthMiddleware
} = require('./helpers');

// Mock services using helper
jest.mock('../src/services/userService');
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
app.get('/users', userController.list);
app.post('/users', userController.create);
app.put('/users/:user_id', userController.update);
app.delete('/users/:user_id', userController.deleteUser);
app.get('/users/all', userController.getAllUsers);

describe('User API Tests', () => {
	beforeEach(setupMocks);
	afterEach(teardownMocks);
	afterAll(() => jest.clearAllTimers());

	describe('GET /users - List Users', () => {
		test('should list users successfully', async () => {
			mockServiceSuccess(userService, 'listUsers', mockResponses.mockUsers);

			const response = await request(app)
				.get('/users')
				.query({ page: 1, limit: 10 });

			expectSuccess(response, mockResponses.mockUsers);
			expect(userService.listUsers).toHaveBeenCalledWith('1', '10', undefined, COMMON_IDS.WORKSPACE_ID);
		});

		test('should list users with name filter', async () => {
			mockServiceSuccess(userService, 'listUsers', mockResponses.mockFilteredUsers);

			const response = await request(app)
				.get('/users')
				.query({ name: 'John' });

			expectSuccess(response, mockResponses.mockFilteredUsers);
			expect(userService.listUsers).toHaveBeenCalledWith(undefined, undefined, 'John', COMMON_IDS.WORKSPACE_ID);
		});

		test('should handle service error', async () => {
			mockServiceError(userService, 'listUsers', errorScenarios.databaseError);

			const response = await request(app).get('/users');

			expectServerError(response, errorScenarios.databaseError.message);
		});
	});

	describe('POST /users - Create User', () => {
		test('should create user successfully', async () => {
			mockServiceSuccess(userService, 'createUser', mockResponses.mockUserCreate);

			const response = await request(app)
				.post('/users')
				.send(testData.validUser);

			expectCreated(response);
			expect(response.body.data).toEqual(mockResponses.mockUserCreate);
			expect(userService.createUser).toHaveBeenCalledWith(testData.userCreateExpected);
		});

		test('should create user without last name', async () => {
			// eslint-disable-next-line no-unused-vars
			const { last_name: _, ...userWithoutLastName } = testData.validUser;
			mockServiceSuccess(userService, 'createUser', mockResponses.mockUserWithoutLastName);

			const response = await request(app)
				.post('/users')
				.send(userWithoutLastName);

			expectCreated(response);
			expect(userService.createUser).toHaveBeenCalledWith(testData.userWithoutLastNameExpected);
		});

		test('should trim and normalize user inputs', async () => {
			mockServiceSuccess(userService, 'createUser', mockResponses.mockUserCreate);
			const { trimmedData, expectedData } = createTrimTest(testData.validUser, ['first_name', 'last_name', 'email']);

			const response = await request(app)
				.post('/users')
				.send(trimmedData);

			expectCreated(response);
			expect(userService.createUser).toHaveBeenCalledWith({
				...expectedData,
				roleName: expectedData.role,
				role: undefined,
				inviter_id: COMMON_IDS.USER_ID
			});
		});

		test('should fail when first_name is missing', async () => {
			const { data } = createMissingFieldTest('first_name', testData.validUser);
			const response = await request(app)
				.post('/users')
				.send(data);

			expectBadRequest(response);
		});

		test('should fail when email is missing', async () => {
			const { data } = createMissingFieldTest('email', testData.validUser);
			const response = await request(app)
				.post('/users')
				.send(data);

			expectBadRequest(response);
		});

		test('should fail when role is missing', async () => {
			const { data } = createMissingFieldTest('role', testData.validUser);
			const response = await request(app)
				.post('/users')
				.send(data);

			expectBadRequest(response);
		});

		test('should handle service error', async () => {
			mockServiceError(userService, 'createUser', errorScenarios.validationError);

			const response = await request(app)
				.post('/users')
				.send(testData.validUser);

			expectBadRequest(response, errorScenarios.validationError.message);
		});
	});

	describe('PUT /users/:user_id - Update User', () => {
		test('should update user successfully', async () => {
			mockServiceSuccess(userService, 'updateUser', mockResponses.mockUserUpdate);

			const response = await request(app)
				.put(`/users/${COMMON_IDS.USER_ID}`)
				.send(testData.userUpdateData);

			expectSuccess(response, mockResponses.mockUserUpdate);
			expect(userService.updateUser).toHaveBeenCalledWith(COMMON_IDS.USER_ID, testData.userUpdateExpected);
		});

		test('should update user with trimmed values', async () => {
			mockServiceSuccess(userService, 'updateUser', mockResponses.mockUserTrimmed);
			const { trimmedData, expectedData } = createTrimTest(testData.validUser, ['first_name', 'last_name', 'email']);

			const response = await request(app)
				.put(`/users/${COMMON_IDS.USER_ID}`)
				.send(trimmedData);

			expectSuccess(response, mockResponses.mockUserTrimmed);
			expect(userService.updateUser).toHaveBeenCalledWith(COMMON_IDS.USER_ID, {
				first_name: expectedData.first_name,
				last_name: expectedData.last_name,
				email: expectedData.email,
				roleName: expectedData.role
			});
		});

		test('should handle partial updates', async () => {
			mockServiceSuccess(userService, 'updateUser', mockResponses.mockUserPartial);

			const response = await request(app)
				.put(`/users/${COMMON_IDS.USER_ID}`)
				.send(testData.userPartialUpdate);

			expectSuccess(response, mockResponses.mockUserPartial);
			expect(userService.updateUser).toHaveBeenCalledWith(COMMON_IDS.USER_ID, testData.userPartialUpdate);
		});

		test('should handle service error', async () => {
			mockServiceError(userService, 'updateUser', errorScenarios.notFoundError);

			const response = await request(app)
				.put(`/users/${COMMON_IDS.USER_ID}`)
				.send(testData.userUpdateData);

			expect(response.status).toBe(HTTP_STATUS.NOT_FOUND);
			expect(response.body.status).toBe(false);
			expect(response.body.error).toBe(errorScenarios.notFoundError.message);
		});
	});

	describe('DELETE /users/:user_id - Delete User', () => {
		test('should delete user successfully', async () => {
			mockServiceSuccess(userService, 'deleteUser', mockResponses.successMessage(SUCCESS_MESSAGES.USER_DELETED_SUCCESS));

			const response = await request(app).delete(`/users/${COMMON_IDS.USER_ID}`);

			expect(response.status).toBe(HTTP_STATUS.OK);
			expect(response.body.status).toBe(true);
			expect(response.body.message).toBe(SUCCESS_MESSAGES.USER_DELETED_SUCCESS);
			expect(userService.deleteUser).toHaveBeenCalledWith(COMMON_IDS.USER_ID);
		});

		test('should handle user not found', async () => {
			mockServiceError(userService, 'deleteUser', errorScenarios.notFoundError);

			const response = await request(app).delete(`/users/${COMMON_IDS.USER_ID}`);

			expect(response.status).toBe(HTTP_STATUS.NOT_FOUND);
			expect(response.body.status).toBe(false);
			expect(response.body.error).toBe(errorScenarios.notFoundError.message);
		});

		test('should handle service error', async () => {
			mockServiceError(userService, 'deleteUser', errorScenarios.databaseError);

			const response = await request(app).delete(`/users/${COMMON_IDS.USER_ID}`);

			expectServerError(response, errorScenarios.databaseError.message);
		});
	});

	describe('GET /users/all - Get All Users', () => {
		test('should get all users successfully', async () => {
			mockServiceSuccess(userService, 'getAllUsers', mockResponses.mockUsers.users);

			const response = await request(app).get('/users/all');

			expectSuccess(response, mockResponses.mockUsers.users);
			expect(userService.getAllUsers).toHaveBeenCalledWith(COMMON_IDS.WORKSPACE_ID, undefined);
		});

		test('should get users filtered by space', async () => {
			mockServiceSuccess(userService, 'getAllUsers', mockResponses.mockFilteredUsers.users);

			const response = await request(app)
				.get('/users/all')
				.query({ space_id: COMMON_IDS.SPACE_ID });

			expectSuccess(response, mockResponses.mockFilteredUsers.users);
			expect(userService.getAllUsers).toHaveBeenCalledWith(COMMON_IDS.WORKSPACE_ID, COMMON_IDS.SPACE_ID);
		});

		test('should handle service error', async () => {
			mockServiceError(userService, 'getAllUsers', errorScenarios.databaseError);

			const response = await request(app).get('/users/all');

			expectServerError(response, errorScenarios.databaseError.message);
		});
	});

	describe('Edge Cases and Security Tests', () => {
		test('should handle empty first_name in create', async () => {
			const userData = { ...testData.validUser, first_name: edgeCases.whitespaceString };
			const response = await request(app)
				.post('/users')
				.send(userData);

			expectBadRequest(response);
		});

		test('should handle empty email in create', async () => {
			const userData = { ...testData.validUser, email: edgeCases.whitespaceString };
			const response = await request(app)
				.post('/users')
				.send(userData);

			expectBadRequest(response);
		});

		test('should handle special characters in names', async () => {
			mockServiceSuccess(userService, 'createUser', mockResponses.mockUserSpecialChars);

			const response = await request(app)
				.post('/users')
				.send(testData.userSpecialChars);

			expectCreated(response);
			expect(userService.createUser).toHaveBeenCalledWith(testData.userSpecialCharsExpected);
		});

		test('should handle null values in update', async () => {
			mockServiceSuccess(userService, 'updateUser', mockResponses.mockUserCreate);

			const response = await request(app)
				.put(`/users/${COMMON_IDS.USER_ID}`)
				.send(testData.userNullUpdate);

			expectSuccess(response, mockResponses.mockUserCreate);
			expect(userService.updateUser).toHaveBeenCalledWith(COMMON_IDS.USER_ID, {});
		});

		test('should handle service error without message', async () => {
			mockServiceError(userService, 'createUser', errorScenarios.serverError);

			const response = await request(app)
				.post('/users')
				.send(testData.validUser);

			expectServerError(response);
		});
	});
});