require('dotenv').config();
const request = require('supertest');
const authController = require('../src/controllers/authController');
const authService = require('../src/services/authService');
const { HTTP_STATUS, AUTH_ERROR_MESSAGES, PASSWORD_CONSTANTS } = require('../src/utils/constants');

// Import optimized helpers
const {
	createMockApp,
	testData,
	mockResponses,
	errorScenarios,
	edgeCases,
	errorMessages,
	setupMocks,
	teardownMocks,
	expectBadRequest,
	expectServerError,
	expectUnauthorized,
	expectForbidden,
	mockServiceSuccess,
	mockServiceError,
	createTrimTest
} = require('./helpers');

// Mock services using helper
jest.mock('../src/services/authService');
jest.mock('@wmp-pmpi/pmpi-db', () => ({
	getDbServices: () => ({
		Users: {},
		RefreshToken: {},
		Tokens: {},
		Tenants: {},
		Role: {},
		Space: {}
	}),
	getDbModels: () => ({
		roles: {},
		workspaces: {},
		users: {},
		spaces: {}
	}),
	getDbInstance: () => ({
		connectDB: jest.fn()
	})
}));
jest.mock('../src/utils/jwt', () => ({}));
jest.mock('../src/utils/emailService/emailService', () => ({}));
jest.mock('../src/utils/common', () => ({}));

// Create app using helper
const app = createMockApp({
	'/auth/login': { method: 'post', handler: authController.login },
	'/auth/login/sso': { method: 'post', handler: authController.ssoLogin },
	'/auth/refresh': { method: 'post', handler: authController.refreshToken },
	'/auth/forgot-password': { method: 'post', handler: authController.forgotPassword },
	'/auth/reset-password': { method: 'post', handler: authController.resetPassword },
	'/auth/tenant/:domain_name': { method: 'get', handler: authController.getTenantByDomain }
});

describe('Auth API Tests', () => {
	beforeEach(setupMocks);
	afterEach(teardownMocks);
	afterAll(() => jest.clearAllTimers());

	describe('POST /auth/login - User Login', () => {
		test('should login successfully', async () => {
			mockServiceSuccess(authService, 'login', mockResponses.loginSuccess);

			const response = await request(app)
				.post('/auth/login')
				.send(testData.validLogin);

			expect(response.status).toBe(HTTP_STATUS.OK);
			expect(response.body).toEqual(mockResponses.loginSuccess);
			expect(authService.login).toHaveBeenCalledWith(testData.validLogin.email, testData.validLogin.password);
		});

		test('should fail when email is missing', async () => {
			const response = await request(app)
				.post('/auth/login')
				.send({ password: testData.validLogin.password });

			expect(response.status).toBe(HTTP_STATUS.BAD_REQUEST);
			expect(response.body.error).toBe(errorMessages.emailPasswordRequired);
		});

		test('should fail when password is missing', async () => {
			const response = await request(app)
				.post('/auth/login')
				.send({ email: testData.validLogin.email });

			expect(response.status).toBe(HTTP_STATUS.BAD_REQUEST);
			expect(response.body.error).toBe(errorMessages.emailPasswordRequired);
		});

		test('should fail when both email and password are missing', async () => {
			const response = await request(app)
				.post('/auth/login')
				.send(edgeCases.emptyObject);

			expect(response.status).toBe(HTTP_STATUS.BAD_REQUEST);
			expect(response.body.error).toBe(errorMessages.emailPasswordRequired);
		});

		test('should handle invalid credentials', async () => {
			mockServiceError(authService, 'login', errorScenarios.unauthorizedError);

			const response = await request(app)
				.post('/auth/login')
				.send(testData.validLogin);

			expectUnauthorized(response, errorScenarios.unauthorizedError.message);
		});

		test('should handle inactive user', async () => {
			mockServiceError(authService, 'login', errorScenarios.forbiddenError);

			const response = await request(app)
				.post('/auth/login')
				.send(testData.validLogin);

			expectForbidden(response, errorScenarios.forbiddenError.message);
		});

		test('should handle service error', async () => {
			mockServiceError(authService, 'login', errorScenarios.databaseError);

			const response = await request(app)
				.post('/auth/login')
				.send(testData.validLogin);

			expectServerError(response, errorScenarios.databaseError.message);
		});
	});

	describe('POST /auth/refresh - Refresh Token', () => {
		test('should refresh token successfully', async () => {
			mockServiceSuccess(authService, 'refreshAccessToken', mockResponses.mockRefreshToken);

			const response = await request(app)
				.post('/auth/refresh')
				.send(testData.validRefreshToken);

			expect(response.status).toBe(HTTP_STATUS.OK);
			expect(response.body).toEqual(mockResponses.mockRefreshToken);
			expect(authService.refreshAccessToken).toHaveBeenCalledWith(testData.validRefreshToken.refreshToken);
		});

		test('should fail when refresh token is missing', async () => {
			const response = await request(app)
				.post('/auth/refresh')
				.send(edgeCases.emptyObject);

			expect(response.status).toBe(HTTP_STATUS.BAD_REQUEST);
			expect(response.body.status).toBe(false);
			expect(response.body.error).toBe(errorMessages.refreshTokenRequired);
		});

		test('should handle invalid refresh token', async () => {
			const tokenError = errorScenarios.customError(HTTP_STATUS.UNAUTHORIZED, errorMessages.invalidRefreshToken);
			mockServiceError(authService, 'refreshAccessToken', tokenError);

			const response = await request(app)
				.post('/auth/refresh')
				.send({ refreshToken: testData.invalidToken });

			expectUnauthorized(response, tokenError.message);
		});
	});

	describe('POST /auth/forgot-password - Forgot Password', () => {
		test('should send forgot password email successfully', async () => {
			mockServiceSuccess(authService, 'forgotPassword', mockResponses.mockForgotPasswordSuccess);

			const response = await request(app)
				.post('/auth/forgot-password')
				.send(testData.validForgotPassword);

			expect(response.status).toBe(HTTP_STATUS.OK);
			expect(response.body).toEqual(mockResponses.mockForgotPasswordSuccess);
			expect(authService.forgotPassword).toHaveBeenCalledWith(testData.validForgotPassword.email);
		});

		test('should trim email before processing', async () => {
			mockServiceSuccess(authService, 'forgotPassword', mockResponses.mockForgotPasswordSuccess);
			const { trimmedData, expectedData } = createTrimTest(testData.validForgotPassword, ['email']);

			await request(app)
				.post('/auth/forgot-password')
				.send(trimmedData);

			expect(authService.forgotPassword).toHaveBeenCalledWith(expectedData.email);
		});

		test('should fail when email is missing', async () => {
			const response = await request(app)
				.post('/auth/forgot-password')
				.send(edgeCases.emptyObject);

			expect(response.status).toBe(HTTP_STATUS.BAD_REQUEST);
			expect(response.body.status).toBe(false);
			expect(response.body.error).toBe(AUTH_ERROR_MESSAGES.EMAIL_REQUIRED);
		});

		test('should fail when email is empty string', async () => {
			const response = await request(app)
				.post('/auth/forgot-password')
				.send({ email: edgeCases.emptyString });

			expectBadRequest(response, AUTH_ERROR_MESSAGES.EMAIL_REQUIRED);
		});

		test('should fail when email is only whitespace', async () => {
			const response = await request(app)
				.post('/auth/forgot-password')
				.send({ email: edgeCases.whitespaceString });

			expectBadRequest(response, AUTH_ERROR_MESSAGES.EMAIL_REQUIRED);
		});

		test('should handle service error', async () => {
			mockServiceError(authService, 'forgotPassword', errorScenarios.emailServiceError);

			const response = await request(app)
				.post('/auth/forgot-password')
				.send(testData.validForgotPassword);

			expectServerError(response, errorScenarios.emailServiceError.message);
		});
	});

	describe('POST /auth/reset-password - Reset Password', () => {
		test('should reset password successfully', async () => {
			mockServiceSuccess(authService, 'resetPassword', mockResponses.mockResetPasswordSuccess);

			const response = await request(app)
				.post('/auth/reset-password')
				.query({ token: testData.validToken })
				.send(testData.validResetPassword);

			expect(response.status).toBe(HTTP_STATUS.OK);
			expect(response.body).toEqual(mockResponses.mockResetPasswordSuccess);
			expect(authService.resetPassword).toHaveBeenCalledWith(testData.validToken, testData.validResetPassword.new_password);
		});

		test('should trim password before processing', async () => {
			mockServiceSuccess(authService, 'resetPassword', mockResponses.mockResetPasswordSuccess);
			const { trimmedData, expectedData } = createTrimTest(testData.validResetPassword, ['new_password']);

			await request(app)
				.post('/auth/reset-password')
				.query({ token: testData.validToken })
				.send(trimmedData);

			expect(authService.resetPassword).toHaveBeenCalledWith(testData.validToken, expectedData.new_password);
		});

		test('should fail when token is missing', async () => {
			const response = await request(app)
				.post('/auth/reset-password')
				.send(testData.validResetPassword);

			expectBadRequest(response);
		});

		test('should fail when password is missing', async () => {
			const response = await request(app)
				.post('/auth/reset-password')
				.query({ token: testData.validToken });

			expectBadRequest(response);
		});

		test('should fail when password is not a string', async () => {
			const response = await request(app)
				.post('/auth/reset-password')
				.query({ token: testData.validToken })
				.send({ new_password: 123 });

			expectBadRequest(response);
		});

		test('should fail when password is empty after trim', async () => {
			const response = await request(app)
				.post('/auth/reset-password')
				.query({ token: testData.validToken })
				.send({ new_password: edgeCases.whitespaceString });

			expectBadRequest(response);
		});

		test('should fail when password is too short', async () => {
			const response = await request(app)
				.post('/auth/reset-password')
				.query({ token: testData.validToken })
				.send({ new_password: '123' });

			expect(response.status).toBe(HTTP_STATUS.BAD_REQUEST);
			expect(response.body.status).toBe(false);
			expect(response.body.error).toBe(AUTH_ERROR_MESSAGES.PASSWORD_INVALID);
		});

		test('should fail when password is too long', async () => {
			const longPassword = 'a'.repeat(PASSWORD_CONSTANTS.MAX_LENGTH + 1);
			const response = await request(app)
				.post('/auth/reset-password')
				.query({ token: testData.validToken })
				.send({ new_password: longPassword });

			expect(response.status).toBe(HTTP_STATUS.BAD_REQUEST);
			expect(response.body.status).toBe(false);
			expect(response.body.error).toBe(AUTH_ERROR_MESSAGES.PASSWORD_INVALID);
		});

		test('should handle invalid token', async () => {
			const tokenError = errorScenarios.customError(HTTP_STATUS.UNAUTHORIZED, AUTH_ERROR_MESSAGES.INVALID_TOKEN);
			mockServiceError(authService, 'resetPassword', tokenError);

			const response = await request(app)
				.post('/auth/reset-password')
				.query({ token: testData.invalidToken })
				.send(testData.validResetPassword);

			expectUnauthorized(response, AUTH_ERROR_MESSAGES.INVALID_TOKEN);
		});
	});

	describe('GET /auth/tenant/:domain_name - Get Tenant by Domain', () => {
		test('should get tenant successfully', async () => {
			mockServiceSuccess(authService, 'getTenantByDomain', mockResponses.mockTenant);

			const response = await request(app)
				.get(`/auth/tenant/${testData.domainName}`);

			expect(response.status).toBe(HTTP_STATUS.OK);
			expect(response.body.status).toBe(true);
			expect(response.body.message).toBe(AUTH_ERROR_MESSAGES.TENANT_FOUND_SUCCESS);
			expect(response.body.data).toEqual(mockResponses.mockTenant);
			expect(authService.getTenantByDomain).toHaveBeenCalledWith(testData.domainName);
		});

		test('should handle tenant not found', async () => {
			const tenantError = errorScenarios.customError(HTTP_STATUS.UNAUTHORIZED, AUTH_ERROR_MESSAGES.TENANT_NOT_FOUND);
			mockServiceError(authService, 'getTenantByDomain', tenantError);

			const response = await request(app)
				.get(`/auth/tenant/${testData.nonexistentDomain}`);

			expectUnauthorized(response, AUTH_ERROR_MESSAGES.TENANT_NOT_FOUND);
		}, 5000);

		test('should handle service error', async () => {
			mockServiceError(authService, 'getTenantByDomain', errorScenarios.databaseError);

			const response = await request(app)
				.get(`/auth/tenant/${testData.domainName}`);

			expect(response.status).toBe(HTTP_STATUS.INTERNAL_SERVER_ERROR);
			expect(response.body.status).toBe(false);
			expect(response.body.error).toBe(AUTH_ERROR_MESSAGES.SYSTEM_ERROR);
		}, 5000);
	});

	describe('POST /auth/login/sso - SSO Login', () => {
		test('should login via SSO successfully', async () => {
			mockServiceSuccess(authService, 'ssoLogin', mockResponses.mockSSOResponse);

			const response = await request(app)
				.post('/auth/login/sso')
				.send(testData.validSSO);

			expect(response.status).toBe(HTTP_STATUS.OK);
			expect(response.body.status).toBe(true);
			expect(response.body.message).toBe(AUTH_ERROR_MESSAGES.SSO_LOGIN_SUCCESS);
			expect(response.body.data).toEqual(mockResponses.mockSSOResponse);
			expect(authService.ssoLogin).toHaveBeenCalledWith(testData.validSSO);
		});

		test('should trim email and name', async () => {
			mockServiceSuccess(authService, 'ssoLogin', mockResponses.mockSSOResponse);
			const { trimmedData, expectedData } = createTrimTest(testData.validSSO, ['email', 'name']);

			await request(app)
				.post('/auth/login/sso')
				.send(trimmedData);

			expect(authService.ssoLogin).toHaveBeenCalledWith(expectedData);
		});

		test('should fail when email is missing', async () => {
			// eslint-disable-next-line no-unused-vars
			const { email: _, ...ssoWithoutEmail } = testData.validSSO;
			const response = await request(app)
				.post('/auth/login/sso')
				.send(ssoWithoutEmail);

			expect(response.status).toBe(HTTP_STATUS.BAD_REQUEST);
			expect(response.body.status).toBe(false);
			expect(response.body.error).toBe(AUTH_ERROR_MESSAGES.SSO_FIELDS_REQUIRED);
		});

		test('should fail when name is missing', async () => {
			// eslint-disable-next-line no-unused-vars
			const { name: _, ...ssoWithoutName } = testData.validSSO;
			const response = await request(app)
				.post('/auth/login/sso')
				.send(ssoWithoutName);

			expectBadRequest(response, AUTH_ERROR_MESSAGES.SSO_FIELDS_REQUIRED);
		});

		test('should fail when tenant_id is missing', async () => {
			// eslint-disable-next-line no-unused-vars
			const { tenant_id: _, ...ssoWithoutTenant } = testData.validSSO;
			const response = await request(app)
				.post('/auth/login/sso')
				.send(ssoWithoutTenant);

			expectBadRequest(response, AUTH_ERROR_MESSAGES.SSO_FIELDS_REQUIRED);
		});

		test('should fail when id_token is missing', async () => {
			// eslint-disable-next-line no-unused-vars
			const { id_token: _, ...ssoWithoutIdToken } = testData.validSSO;
			const response = await request(app)
				.post('/auth/login/sso')
				.send(ssoWithoutIdToken);

			expectBadRequest(response, AUTH_ERROR_MESSAGES.SSO_FIELDS_REQUIRED);
		});

		test('should fail when access_token is missing', async () => {
			// eslint-disable-next-line no-unused-vars
			const { access_token: _, ...ssoWithoutAccessToken } = testData.validSSO;
			const response = await request(app)
				.post('/auth/login/sso')
				.send(ssoWithoutAccessToken);

			expectBadRequest(response, AUTH_ERROR_MESSAGES.SSO_FIELDS_REQUIRED);
		});

		test('should handle token validation failure', async () => {
			const ssoError = errorScenarios.customError(HTTP_STATUS.UNAUTHORIZED, AUTH_ERROR_MESSAGES.SSO_TOKEN_VALIDATION_FAILED);
			mockServiceError(authService, 'ssoLogin', ssoError);

			const response = await request(app)
				.post('/auth/login/sso')
				.send(testData.validSSO);

			expectUnauthorized(response, AUTH_ERROR_MESSAGES.SSO_TOKEN_VALIDATION_FAILED);
		}, 5000);

		test('should handle service error', async () => {
			mockServiceError(authService, 'ssoLogin', errorScenarios.databaseError);

			const response = await request(app)
				.post('/auth/login/sso')
				.send(testData.validSSO);

			expect(response.status).toBe(HTTP_STATUS.INTERNAL_SERVER_ERROR);
			expect(response.body.status).toBe(false);
			expect(response.body.error).toBe(AUTH_ERROR_MESSAGES.SYSTEM_ERROR);
		}, 5000);
	});

	describe('Edge Cases and Security Tests', () => {
		test('should handle malformed JSON', async () => {
			const response = await request(app)
				.post('/auth/login')
				.set('Content-Type', 'application/json')
				.send(edgeCases.malformedJson);

			expect(response.status).toBe(HTTP_STATUS.BAD_REQUEST);
		});

		test('should handle null values in login', async () => {
			const response = await request(app)
				.post('/auth/login')
				.send({
					email: edgeCases.nullValue,
					password: edgeCases.nullValue
				});

			expect(response.status).toBe(HTTP_STATUS.BAD_REQUEST);
			expect(response.body.error).toBe(errorMessages.emailPasswordRequired);
		});

		test('should handle undefined values in login', async () => {
			const response = await request(app)
				.post('/auth/login')
				.send({
					email: edgeCases.undefinedValue,
					password: edgeCases.undefinedValue
				});

			expect(response.status).toBe(HTTP_STATUS.BAD_REQUEST);
			expect(response.body.error).toBe(errorMessages.emailPasswordRequired);
		});

		test('should handle very long email', async () => {
			mockServiceSuccess(authService, 'login', { status: 'true' });

			const response = await request(app)
				.post('/auth/login')
				.send({
					email: edgeCases.longString + '@example.com',
					password: testData.validLogin.password
				});

			expect(response.status).toBe(HTTP_STATUS.OK);
			expect(authService.login).toHaveBeenCalledWith(edgeCases.longString + '@example.com', testData.validLogin.password);
		});

		test('should handle special characters in password', async () => {
			mockServiceSuccess(authService, 'login', { status: 'true' });

			const response = await request(app)
				.post('/auth/login')
				.send({
					email: testData.validLogin.email,
					password: edgeCases.specialChars
				});

			expect(response.status).toBe(HTTP_STATUS.OK);
			expect(authService.login).toHaveBeenCalledWith(testData.validLogin.email, edgeCases.specialChars);
		});

		test('should handle non-string email in SSO', async () => {
			mockServiceSuccess(authService, 'ssoLogin', mockResponses.mockSSOResponse);

			const response = await request(app)
				.post('/auth/login/sso')
				.send({
					...testData.validSSO,
					email: 123
				});

			expect(response.status).toBe(HTTP_STATUS.OK);
			expect(authService.ssoLogin).toHaveBeenCalledWith({
				...testData.validSSO,
				email: '123'
			});
		}, 5000);

		test('should handle password at minimum length boundary', async () => {
			const minPassword = 'a'.repeat(PASSWORD_CONSTANTS.MIN_LENGTH);
			mockServiceSuccess(authService, 'resetPassword', mockResponses.mockResetPasswordSuccess);

			const response = await request(app)
				.post('/auth/reset-password')
				.query({ token: testData.validToken })
				.send({ new_password: minPassword });

			expect(response.status).toBe(HTTP_STATUS.OK);
			expect(authService.resetPassword).toHaveBeenCalledWith(testData.validToken, minPassword);
		});

		test('should handle password at maximum length boundary', async () => {
			const maxPassword = 'a'.repeat(PASSWORD_CONSTANTS.MAX_LENGTH);
			mockServiceSuccess(authService, 'resetPassword', mockResponses.mockResetPasswordSuccess);

			const response = await request(app)
				.post('/auth/reset-password')
				.query({ token: testData.validToken })
				.send({ new_password: maxPassword });

			expect(response.status).toBe(HTTP_STATUS.OK);
			expect(authService.resetPassword).toHaveBeenCalledWith(testData.validToken, maxPassword);
		});
	});
});