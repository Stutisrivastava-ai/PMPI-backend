require('dotenv').config();
const request = require('supertest');
const timesheetController = require('../src/controllers/timesheetController');
const timesheetService = require('../src/services/timesheetService');
const { HTTP_STATUS, ERROR_MESSAGES, SUCCESS_MESSAGES, TIMESHEET_CONSTANTS } = require('../src/utils/constants');

// Import optimized helpers
const {
	COMMON_IDS,
	createMockApp,
	testData,
	mockResponses,
	errorScenarios,
	edgeCases,
	errorMessages,
	setupMocks,
	teardownMocks,
	expectSuccess,
	expectBadRequest,
	expectServerError,
	mockServiceSuccess,
	mockServiceError
} = require('./helpers');

// Mock services using helper
jest.mock('../src/services/timesheetService');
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
const app = createMockApp({
	'/timesheet': { method: 'get', handler: timesheetController.getTimesheet },
	'/timesheet/user/:user_id': { method: 'get', handler: timesheetController.userWorkLogById },
	'/timesheet/export': { method: 'get', handler: timesheetController.exportTimesheet },
	'/timesheet/dropdowns': { method: 'get', handler: timesheetController.getDropdowns }
});

describe('Timesheet API Tests', () => {
	beforeEach(setupMocks);
	afterEach(teardownMocks);
	afterAll(() => jest.clearAllTimers());

	describe('GET /timesheet - Get Timesheet Data', () => {
		test('should get timesheet data successfully', async () => {
			mockServiceSuccess(timesheetService, 'getTimesheetData', mockResponses.mockTimesheetData);

			const response = await request(app)
				.get('/timesheet')
				.query(testData.validTimesheet);

			expect(response.status).toBe(HTTP_STATUS.OK);
			expect(response.body.status).toBe(true);
			expect(response.body.message).toBe(SUCCESS_MESSAGES.TIMESHEET_DATA_FETCHED);
			expect(response.body.data).toEqual(mockResponses.mockTimesheetData);
			expect(timesheetService.getTimesheetData).toHaveBeenCalledWith(
				testData.validTimesheet.fromDate,
				testData.validTimesheet.toDate,
				undefined,
				undefined,
				COMMON_IDS.USER_ID
			);
		});

		test('should get timesheet data with filters', async () => {
			mockServiceSuccess(timesheetService, 'getTimesheetData', mockResponses.mockTimesheetFiltered);

			const response = await request(app)
				.get('/timesheet')
				.query({
					...testData.validTimesheet,
					userIds: testData.timesheetFilters.userIds,
					projectIds: testData.timesheetFilters.projectIds
				});

			expectSuccess(response, mockResponses.mockTimesheetFiltered, SUCCESS_MESSAGES.TIMESHEET_DATA_FETCHED);
			expect(timesheetService.getTimesheetData).toHaveBeenCalledWith(
				testData.validTimesheet.fromDate,
				testData.validTimesheet.toDate,
				testData.timesheetFilters.userIds,
				testData.timesheetFilters.projectIds,
				COMMON_IDS.USER_ID
			);
		});

		test('should return 400 when fromDate is missing', async () => {
			const response = await request(app)
				.get('/timesheet')
				.query({ toDate: testData.validTimesheet.toDate });

			expect(response.status).toBe(HTTP_STATUS.BAD_REQUEST);
			expect(response.body.status).toBe(false);
			expect(response.body.error).toBe(ERROR_MESSAGES.TIMESHEET_DATE_RANGE_REQUIRED);
		});

		test('should return 400 when toDate is missing', async () => {
			const response = await request(app)
				.get('/timesheet')
				.query({ fromDate: testData.validTimesheet.fromDate });

			expectBadRequest(response, ERROR_MESSAGES.TIMESHEET_DATE_RANGE_REQUIRED);
		});

		test('should return 400 when both dates are missing', async () => {
			const response = await request(app).get('/timesheet');

			expectBadRequest(response, ERROR_MESSAGES.TIMESHEET_DATE_RANGE_REQUIRED);
		});

		test('should handle service error', async () => {
			mockServiceError(timesheetService, 'getTimesheetData', errorScenarios.databaseError);

			const response = await request(app)
				.get('/timesheet')
				.query(testData.validTimesheet);

			expectServerError(response, errorScenarios.databaseError.message);
		});

		test('should handle service error with custom status', async () => {
			mockServiceError(timesheetService, 'getTimesheetData', errorScenarios.timesheetCustomError);

			const response = await request(app)
				.get('/timesheet')
				.query(testData.validTimesheet);

			expect(response.status).toBe(HTTP_STATUS.NOT_FOUND);
			expect(response.body.status).toBe(false);
			expect(response.body.error).toBe(errorScenarios.timesheetCustomError.message);
		});
	});

	describe('GET /timesheet/user/:user_id - Get User Work Log', () => {
		test('should get user work log successfully', async () => {
			mockServiceSuccess(timesheetService, 'userWorkLogById', mockResponses.mockUserWorkLog);

			const response = await request(app)
				.get(`/timesheet/user/${testData.timesheetUserId}`)
				.query(testData.validTimesheet);

			expectSuccess(response, mockResponses.mockUserWorkLog);
			expect(timesheetService.userWorkLogById).toHaveBeenCalledWith(
				testData.validTimesheet.fromDate,
				testData.validTimesheet.toDate,
				testData.timesheetUserId,
				undefined,
				COMMON_IDS.USER_ID
			);
		});

		test('should get user work log with project filter', async () => {
			mockServiceSuccess(timesheetService, 'userWorkLogById', mockResponses.mockUserWorkLog);

			const response = await request(app)
				.get(`/timesheet/user/${testData.timesheetUserId}`)
				.query({
					...testData.validTimesheet,
					projectIds: testData.timesheetFilters.singleProject
				});

			expectSuccess(response, mockResponses.mockUserWorkLog);
			expect(timesheetService.userWorkLogById).toHaveBeenCalledWith(
				testData.validTimesheet.fromDate,
				testData.validTimesheet.toDate,
				testData.timesheetUserId,
				testData.timesheetFilters.singleProject,
				COMMON_IDS.USER_ID
			);
		});

		test('should return 400 when fromDate is missing', async () => {
			const response = await request(app)
				.get(`/timesheet/user/${testData.timesheetUserId}`)
				.query({ toDate: testData.validTimesheet.toDate });

			expect(response.status).toBe(HTTP_STATUS.BAD_REQUEST);
			expect(response.body.status).toBe(false);
			expect(response.body.error).toBe(errorMessages.fromToDateRequired);
		});

		test('should return 400 when toDate is missing', async () => {
			const response = await request(app)
				.get(`/timesheet/user/${testData.timesheetUserId}`)
				.query({ fromDate: testData.validTimesheet.fromDate });

			expectBadRequest(response, errorMessages.fromToDateRequired);
		});

		test('should handle service error', async () => {
			mockServiceError(timesheetService, 'userWorkLogById', errorScenarios.userNotFoundError);

			const response = await request(app)
				.get(`/timesheet/user/${testData.timesheetUserId}`)
				.query(testData.validTimesheet);

			expectServerError(response, errorScenarios.userNotFoundError.message);
		});
	});

	describe('GET /timesheet/export - Export Timesheet', () => {
		test('should export timesheet successfully', async () => {
			mockServiceSuccess(timesheetService, 'generateTimesheetExcel', mockResponses.mockExcelBuffer);

			const response = await request(app)
				.get('/timesheet/export')
				.query(testData.validTimesheet);

			expect(response.status).toBe(HTTP_STATUS.OK);
			expect(response.headers['content-type']).toBe('application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
			const expectedFilename = mockResponses.mockTimesheetExportFilename(testData.validTimesheet.fromDate, testData.validTimesheet.toDate);
			expect(response.headers['content-disposition']).toBe(`attachment; filename="${expectedFilename}"`);
			expect(timesheetService.generateTimesheetExcel).toHaveBeenCalledWith(
				testData.validTimesheet.fromDate,
				testData.validTimesheet.toDate,
				undefined,
				undefined,
				COMMON_IDS.USER_ID
			);
		});

		test('should export timesheet with filters', async () => {
			mockServiceSuccess(timesheetService, 'generateTimesheetExcel', mockResponses.mockExcelBuffer);

			const response = await request(app)
				.get('/timesheet/export')
				.query({
					...testData.validTimesheet,
					userIds: testData.timesheetFilters.singleUser,
					projectIds: testData.timesheetFilters.singleProject
				});

			expect(response.status).toBe(HTTP_STATUS.OK);
			expect(timesheetService.generateTimesheetExcel).toHaveBeenCalledWith(
				testData.validTimesheet.fromDate,
				testData.validTimesheet.toDate,
				testData.timesheetFilters.singleUser,
				testData.timesheetFilters.singleProject,
				COMMON_IDS.USER_ID
			);
		});

		test('should return 400 when fromDate is missing', async () => {
			const response = await request(app)
				.get('/timesheet/export')
				.query({ toDate: testData.validTimesheet.toDate });

			expectBadRequest(response, ERROR_MESSAGES.TIMESHEET_DATE_RANGE_REQUIRED);
		});

		test('should return 400 when toDate is missing', async () => {
			const response = await request(app)
				.get('/timesheet/export')
				.query({ fromDate: testData.validTimesheet.fromDate });

			expectBadRequest(response, ERROR_MESSAGES.TIMESHEET_DATE_RANGE_REQUIRED);
		});

		test('should handle service error', async () => {
			const excelError = new Error('Excel generation failed');
			mockServiceError(timesheetService, 'generateTimesheetExcel', excelError);

			const response = await request(app)
				.get('/timesheet/export')
				.query(testData.validTimesheet);

			expectServerError(response, excelError.message);
		});
	});

	describe('GET /timesheet/dropdowns - Get Dropdowns', () => {
		test('should get users dropdown successfully', async () => {
			mockServiceSuccess(timesheetService, 'getTimesheetDropdowns', mockResponses.mockUsers);

			const response = await request(app)
				.get('/timesheet/dropdowns')
				.query({ type: 'users' });

			expectSuccess(response, mockResponses.mockUsers);
			expect(timesheetService.getTimesheetDropdowns).toHaveBeenCalledWith('users', COMMON_IDS.USER_ID);
		});

		test('should return 400 when type is missing', async () => {
			const response = await request(app).get('/timesheet/dropdowns');

			expect(response.status).toBe(HTTP_STATUS.BAD_REQUEST);
			expect(response.body.status).toBe(false);
			expect(response.body.error).toBe(ERROR_MESSAGES.TIMESHEET_TYPE_REQUIRED(TIMESHEET_CONSTANTS.getSupportedDropdownTypes()));
		});

		test('should handle service error', async () => {
			const typeError = new Error('Invalid dropdown type');
			mockServiceError(timesheetService, 'getTimesheetDropdowns', typeError);

			const response = await request(app)
				.get('/timesheet/dropdowns')
				.query({ type: 'invalid' });

			expectServerError(response, typeError.message);
		});
	});

	describe('Edge Cases and Security Tests', () => {
		test('should handle empty date strings', async () => {
			const response = await request(app)
				.get('/timesheet')
				.query({ fromDate: edgeCases.emptyString, toDate: edgeCases.emptyString });

			expectBadRequest(response, ERROR_MESSAGES.TIMESHEET_DATE_RANGE_REQUIRED);
		});

		test('should handle whitespace-only dates', async () => {
			const dateError = new Error('Invalid date format');
			mockServiceError(timesheetService, 'getTimesheetData', dateError);

			const response = await request(app)
				.get('/timesheet')
				.query({ fromDate: edgeCases.whitespaceString, toDate: edgeCases.whitespaceString });

			expectServerError(response, dateError.message);
		});

		test('should handle null dates', async () => {
			const response = await request(app)
				.get('/timesheet')
				.query({ fromDate: edgeCases.nullValue, toDate: edgeCases.nullValue });

			expectBadRequest(response, ERROR_MESSAGES.TIMESHEET_DATE_RANGE_REQUIRED);
		});

		test('should handle invalid date formats', async () => {
			const emptyData = { users: [], total_working_hours: '0h 0m', daily_summary: [] };
			mockServiceSuccess(timesheetService, 'getTimesheetData', emptyData);

			const response = await request(app)
				.get('/timesheet')
				.query({ fromDate: 'invalid-date', toDate: '2024-13-45' });

			expectSuccess(response, emptyData, SUCCESS_MESSAGES.TIMESHEET_DATA_FETCHED);
			expect(timesheetService.getTimesheetData).toHaveBeenCalledWith(
				'invalid-date',
				'2024-13-45',
				undefined,
				undefined,
				COMMON_IDS.USER_ID
			);
		});

		test('should handle very long user IDs', async () => {
			const emptyData = { users: [], total_working_hours: '0h 0m', daily_summary: [] };
			mockServiceSuccess(timesheetService, 'getTimesheetData', emptyData);

			const response = await request(app)
				.get('/timesheet')
				.query({
					...testData.validTimesheet,
					userIds: edgeCases.longString
				});

			expectSuccess(response, emptyData, SUCCESS_MESSAGES.TIMESHEET_DATA_FETCHED);
			expect(timesheetService.getTimesheetData).toHaveBeenCalledWith(
				testData.validTimesheet.fromDate,
				testData.validTimesheet.toDate,
				edgeCases.longString,
				undefined,
				COMMON_IDS.USER_ID
			);
		});

		test('should handle special characters in user IDs', async () => {
			const emptyData = { users: [], total_working_hours: '0h 0m', daily_summary: [] };
			mockServiceSuccess(timesheetService, 'getTimesheetData', emptyData);

			const response = await request(app)
				.get('/timesheet')
				.query({
					...testData.validTimesheet,
					userIds: edgeCases.specialChars
				});

			expectSuccess(response, emptyData, SUCCESS_MESSAGES.TIMESHEET_DATA_FETCHED);
			expect(timesheetService.getTimesheetData).toHaveBeenCalledWith(
				testData.validTimesheet.fromDate,
				testData.validTimesheet.toDate,
				edgeCases.specialChars,
				undefined,
				COMMON_IDS.USER_ID
			);
		});

		test('should handle SQL injection attempts in dates', async () => {
			const emptyData = { users: [], total_working_hours: '0h 0m', daily_summary: [] };
			mockServiceSuccess(timesheetService, 'getTimesheetData', emptyData);

			const response = await request(app)
				.get('/timesheet')
				.query({
					fromDate: edgeCases.sqlInjection,
					toDate: testData.validTimesheet.toDate
				});

			expectSuccess(response, emptyData, SUCCESS_MESSAGES.TIMESHEET_DATA_FETCHED);
			expect(timesheetService.getTimesheetData).toHaveBeenCalledWith(
				edgeCases.sqlInjection,
				testData.validTimesheet.toDate,
				undefined,
				undefined,
				COMMON_IDS.USER_ID
			);
		});

		test('should handle empty dropdown type', async () => {
			const response = await request(app)
				.get('/timesheet/dropdowns')
				.query({ type: edgeCases.emptyString });

			expectBadRequest(response, ERROR_MESSAGES.TIMESHEET_TYPE_REQUIRED(TIMESHEET_CONSTANTS.getSupportedDropdownTypes()));
		});

		test('should handle case-insensitive dropdown type', async () => {
			mockServiceSuccess(timesheetService, 'getTimesheetDropdowns', mockResponses.mockUsers);

			const response = await request(app)
				.get('/timesheet/dropdowns')
				.query({ type: 'USERS' });

			expectSuccess(response, mockResponses.mockUsers);
			expect(timesheetService.getTimesheetDropdowns).toHaveBeenCalledWith('USERS', COMMON_IDS.USER_ID);
		});

		test('should handle service error without message', async () => {
			mockServiceError(timesheetService, 'getTimesheetData', errorScenarios.serverError);

			const response = await request(app)
				.get('/timesheet')
				.query(testData.validTimesheet);

			expect(response.status).toBe(HTTP_STATUS.INTERNAL_SERVER_ERROR);
			expect(response.body.status).toBe(false);
			expect(response.body.error).toBe('Internal server error');
		});

		test('should handle future dates', async () => {
			const emptyData = { users: [], total_working_hours: '0h 0m', daily_summary: [] };
			mockServiceSuccess(timesheetService, 'getTimesheetData', emptyData);

			const response = await request(app)
				.get('/timesheet')
				.query({
					fromDate: '2030-01-01',
					toDate: '2030-12-31'
				});

			expectSuccess(response, emptyData, SUCCESS_MESSAGES.TIMESHEET_DATA_FETCHED);
			expect(timesheetService.getTimesheetData).toHaveBeenCalledWith(
				'2030-01-01',
				'2030-12-31',
				undefined,
				undefined,
				COMMON_IDS.USER_ID
			);
		});

		test('should handle reversed date range', async () => {
			const emptyData = { users: [], total_working_hours: '0h 0m', daily_summary: [] };
			mockServiceSuccess(timesheetService, 'getTimesheetData', emptyData);

			const response = await request(app)
				.get('/timesheet')
				.query({
					fromDate: testData.validTimesheet.toDate,
					toDate: testData.validTimesheet.fromDate
				});

			expectSuccess(response, emptyData, SUCCESS_MESSAGES.TIMESHEET_DATA_FETCHED);
			expect(timesheetService.getTimesheetData).toHaveBeenCalledWith(
				testData.validTimesheet.toDate,
				testData.validTimesheet.fromDate,
				undefined,
				undefined,
				COMMON_IDS.USER_ID
			);
		});

		test('should handle Unicode characters in user IDs', async () => {
			const emptyData = { users: [], total_working_hours: '0h 0m', daily_summary: [] };
			mockServiceSuccess(timesheetService, 'getTimesheetData', emptyData);

			const response = await request(app)
				.get('/timesheet')
				.query({
					...testData.validTimesheet,
					userIds: edgeCases.unicodeChars
				});

			expectSuccess(response, emptyData, SUCCESS_MESSAGES.TIMESHEET_DATA_FETCHED);
			expect(timesheetService.getTimesheetData).toHaveBeenCalledWith(
				testData.validTimesheet.fromDate,
				testData.validTimesheet.toDate,
				edgeCases.unicodeChars,
				undefined,
				COMMON_IDS.USER_ID
			);
		});
	});
});