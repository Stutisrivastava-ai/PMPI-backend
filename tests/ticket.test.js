require('dotenv').config();
const request = require('supertest');
const ticketController = require('../src/controllers/ticketController');
const ticketService = require('../src/services/ticketService');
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
	expectSuccess,
	expectCreated,
	expectBadRequest,
	expectServerError,
	expectUpdated,
	expectDeleted,
	mockServiceSuccess,
	mockServiceError,
	createMissingFieldTest,
	createTrimTest
} = require('./helpers');
const rolesService = require('../src/services/rolesService');

// Mock services using helper
jest.mock('../src/services/ticketService');
jest.mock('../src/services/rolesService', () => ({
	getRoleName: jest.fn()
}));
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
app.use((req, res, next) => {
	req.user = {
		id: COMMON_IDS.USER_ID,
		workspace_id: COMMON_IDS.WORKSPACE_ID,
		userId: COMMON_IDS.USER_ID,
		email: 'test@example.com',
		first_name: 'Test',
		last_name: 'User',
		role: COMMON_IDS.ROLE_ID
	};
	next();
});
app.post('/tickets', ticketController.create);
app.get('/tickets/:project_id', ticketController.getTickets);
app.get('/tickets/:ticket_id/details', ticketController.getTicketById);
app.put('/tickets/:ticket_id', ticketController.updateTicket);
app.delete('/tickets/:ticket_id', ticketController.deleteTicket);
app.get('/dropdowns', ticketController.getDropdowns);
app.post('/dropdowns', ticketController.upsertDropdown);
app.post('/dropdowns/:dropdown_id', ticketController.upsertDropdown);
app.delete('/dropdowns/:dropdown_id', ticketController.deleteDropdown);
app.post('/tickets/:ticket_id/comments', ticketController.createComment);
app.get('/tickets/:ticket_id/comments', ticketController.getComments);
app.put('/comments/:comment_id', ticketController.updateComment);
app.delete('/comments/:comment_id', ticketController.deleteComment);
app.post('/tickets/:ticket_id/worklogs', ticketController.createWorkLog);
app.get('/tickets/:ticket_id/summary', ticketController.getTicketSummary);
app.put('/worklogs/:worklog_id', ticketController.updateWorkLog);
app.delete('/worklogs/:worklog_id', ticketController.deleteWorkLog);
app.get('/tickets/:ticket_id/history', ticketController.getTicketHistory);
app.get('/tickets/:ticket_id/subtasks', ticketController.getSubTasks);
app.get('/ticket-number/:ticket_number', ticketController.getTicketIdByNumber);
app.put('/bulk-actions/:project_id', ticketController.bulkUpdateTickets);

describe('Ticket API Tests', () => {
	beforeEach(setupMocks);
	afterEach(teardownMocks);

	describe('POST /tickets - Create Ticket', () => {
		test('should create ticket successfully', async () => {
			mockServiceSuccess(ticketService, 'createTicket');

			const response = await request(app)
				.post('/tickets')
				.send(testData.validTicket);

			expectCreated(response);
			expect(ticketService.createTicket).toHaveBeenCalledWith(testData.validTicket, COMMON_IDS.USER_ID);
		});

		test('should trim and normalize title', async () => {
			mockServiceSuccess(ticketService, 'createTicket');
			const { trimmedData, expectedData } = createTrimTest(testData.validTicket, ['title', 'description']);

			await request(app)
				.post('/tickets')
				.send(trimmedData);

			expect(ticketService.createTicket).toHaveBeenCalledWith(
				expect.objectContaining(expectedData),
				COMMON_IDS.USER_ID
			);
		});

		test('should fail when title is missing', async () => {
			const { data } = createMissingFieldTest('title', testData.validTicket);
			const response = await request(app)
				.post('/tickets')
				.send(data);

			expectBadRequest(response);
		});

		test('should fail when project_id is missing', async () => {
			const { data } = createMissingFieldTest('project_id', testData.validTicket);
			const response = await request(app)
				.post('/tickets')
				.send(data);

			expectBadRequest(response);
		});

		test('should fail when status_id is missing', async () => {
			const { data } = createMissingFieldTest('status_id', testData.validTicket);
			const response = await request(app)
				.post('/tickets')
				.send(data);

			expectBadRequest(response);
		});

		test('should handle service error', async () => {
			mockServiceError(ticketService, 'createTicket', errorScenarios.databaseError);

			const response = await request(app)
				.post('/tickets')
				.send(testData.validTicket);

			expectServerError(response, errorScenarios.databaseError.message);
		});

		test('should handle empty title after trimming', async () => {
			const response = await request(app)
				.post('/tickets')
				.send({
					...testData.validTicket,
					title: edgeCases.whitespaceString
				});

			expectBadRequest(response);
		});

		test('should handle very long title', async () => {
			mockServiceSuccess(ticketService, 'createTicket');

			const response = await request(app)
				.post('/tickets')
				.send({
					...testData.validTicket,
					title: edgeCases.longString
				});

			expectCreated(response);
			expect(ticketService.createTicket).toHaveBeenCalledWith(
				expect.objectContaining({ title: edgeCases.longString }),
				COMMON_IDS.USER_ID
			);
		});

		test('should handle special characters in title', async () => {
			mockServiceSuccess(ticketService, 'createTicket');

			const response = await request(app)
				.post('/tickets')
				.send({
					...testData.validTicket,
					title: edgeCases.specialChars
				});

			expectCreated(response);
			expect(ticketService.createTicket).toHaveBeenCalledWith(
				expect.objectContaining({ title: edgeCases.specialChars }),
				COMMON_IDS.USER_ID
			);
		});
	});

	describe('GET /tickets/:project_id - Get Tickets', () => {
		test('should get tickets successfully', async () => {
			mockServiceSuccess(ticketService, 'getTickets', {
				groupedTickets: mockResponses.mockTickets,
				totalTicketCount: 2
			});

			const response = await request(app)
				.get(`/tickets/${COMMON_IDS.PROJECT_ID}`);

			expect(response.status).toBe(HTTP_STATUS.OK);
			expect(response.body.status).toBe(true);
			expect(response.body.data['To Do']).toEqual(mockResponses.mockTickets['To Do']);
			expect(response.body.data.total_ticket_count).toBe(2);
		});

		test('should handle pagination parameters', async () => {
			mockServiceSuccess(ticketService, 'getTickets', {
				groupedTickets: edgeCases.emptyObject,
				totalTicketCount: 0
			});

			await request(app)
				.get(`/tickets/${COMMON_IDS.PROJECT_ID}`)
				.query({ page: 2, limit: 10 });

			expect(ticketService.getTickets).toHaveBeenCalledWith(
				2, 10, undefined, undefined, COMMON_IDS.PROJECT_ID, undefined, undefined, undefined, undefined
			);
		});

		test('should handle search and filter parameters', async () => {
			mockServiceSuccess(ticketService, 'getTickets', {
				groupedTickets: edgeCases.emptyObject,
				totalTicketCount: 0
			});

			await request(app)
				.get(`/tickets/${COMMON_IDS.PROJECT_ID}`)
				.query(testData.ticketSearchFilters);

			expect(ticketService.getTickets).toHaveBeenCalledWith(
				1, 15, testData.ticketSearchFilters.search, testData.ticketSearchFilters.status, COMMON_IDS.PROJECT_ID, testData.ticketSearchFilters.priority, testData.ticketSearchFilters.assignee, testData.ticketSearchFilters.type, testData.ticketSearchFilters.labels
			);
		});

		test('should handle service error', async () => {
			mockServiceError(ticketService, 'getTickets', errorScenarios.databaseError);

			const response = await request(app)
				.get(`/tickets/${COMMON_IDS.PROJECT_ID}`);

			expectServerError(response, errorScenarios.databaseError.message);
		});
	});

	describe('GET /tickets/:ticket_id/details - Get Ticket By ID', () => {
		test('should get ticket details successfully', async () => {
			mockServiceSuccess(ticketService, 'getTicketById', mockResponses.mockTicketDetails);

			const response = await request(app)
				.get(`/tickets/${COMMON_IDS.PROJECT_ID}/details`);

			expectSuccess(response, mockResponses.mockTicketDetails);
			expect(ticketService.getTicketById).toHaveBeenCalledWith(COMMON_IDS.PROJECT_ID);
		});

		test('should handle ticket not found', async () => {
			mockServiceError(ticketService, 'getTicketById', errorScenarios.notFoundError);

			const response = await request(app)
				.get('/tickets/invalid-id/details');

			expect(response.status).toBe(HTTP_STATUS.NOT_FOUND);
			expect(response.body.status).toBe(false);
			expect(response.body.error).toBe(errorScenarios.notFoundError.message);
		});
	});

	describe('PUT /tickets/:ticket_id - Update Ticket', () => {
		test('should update ticket successfully', async () => {
			mockServiceSuccess(ticketService, 'updateTicket', mockResponses.successMessage(SUCCESS_MESSAGES.DATA_UPDATED_SUCCESSFULLY));

			const response = await request(app)
				.put(`/tickets/${COMMON_IDS.PROJECT_ID}`)
				.send(testData.updateTicket);

			expectUpdated(response);
		});

		test('should trim and normalize updated fields', async () => {
			mockServiceSuccess(ticketService, 'updateTicket', mockResponses.successMessage(SUCCESS_MESSAGES.DATA_UPDATED_SUCCESSFULLY));

			await request(app)
				.put(`/tickets/${COMMON_IDS.PROJECT_ID}`)
				.send(testData.ticketTrimData);

			expect(ticketService.updateTicket).toHaveBeenCalledWith(
				COMMON_IDS.PROJECT_ID,
				expect.objectContaining(testData.ticketUpdateTrimExpected),
				COMMON_IDS.USER_ID
			);
		});

		test('should handle partial updates', async () => {
			mockServiceSuccess(ticketService, 'updateTicket', mockResponses.successMessage(SUCCESS_MESSAGES.DATA_UPDATED_SUCCESSFULLY));

			await request(app)
				.put(`/tickets/${COMMON_IDS.PROJECT_ID}`)
				.send({ status_id: testData.updateTicket.status_id });

			expect(ticketService.updateTicket).toHaveBeenCalledWith(
				COMMON_IDS.PROJECT_ID,
				expect.objectContaining({ status_id: testData.updateTicket.status_id }),
				COMMON_IDS.USER_ID
			);
		});
	});

	describe('DELETE /tickets/:ticket_id - Delete Ticket', () => {
		test('should delete ticket successfully', async () => {
			mockServiceSuccess(ticketService, 'deleteTicket', mockResponses.successMessage(SUCCESS_MESSAGES.DATA_DELETED_SUCCESSFULLY));

			const response = await request(app)
				.delete(`/tickets/${COMMON_IDS.PROJECT_ID}`);

			expectDeleted(response);
			expect(ticketService.deleteTicket).toHaveBeenCalledWith(COMMON_IDS.PROJECT_ID, COMMON_IDS.USER_ID);
		});

		test('should handle ticket not found', async () => {
			mockServiceError(ticketService, 'deleteTicket', errorScenarios.notFoundError);

			const response = await request(app)
				.delete('/tickets/invalid-id');

			expect(response.status).toBe(HTTP_STATUS.NOT_FOUND);
			expect(response.body.status).toBe(false);
			expect(response.body.error).toBe(errorScenarios.notFoundError.message);
		});
	});

	describe('GET /dropdowns - Get Dropdowns', () => {
		test('should get dropdowns successfully', async () => {
			mockServiceSuccess(ticketService, 'getDropdowns', mockResponses.mockTicketDropdowns);

			const response = await request(app)
				.get('/dropdowns')
				.query({ project_id: COMMON_IDS.PROJECT_ID });

			expectSuccess(response, mockResponses.mockTicketDropdowns);
			expect(ticketService.getDropdowns).toHaveBeenCalledWith(COMMON_IDS.PROJECT_ID);
		});

		test('should fail when project_id is missing', async () => {
			const response = await request(app).get('/dropdowns');

			expect(response.status).toBe(HTTP_STATUS.BAD_REQUEST);
			expect(response.body.error).toBe(ERROR_MESSAGES.PROJECT_ID_REQUIRED);
		});
	});

	describe('POST /dropdowns - Create Dropdown', () => {
		test('should create dropdown successfully', async () => {
			mockServiceSuccess(ticketService, 'upsertDropdown', mockResponses.successMessage(SUCCESS_MESSAGES.DATA_CREATED_SUCCESSFULLY));

			const response = await request(app)
				.post('/dropdowns')
				.send(testData.validDropdown);

			expectCreated(response);
			expect(ticketService.upsertDropdown).toHaveBeenCalledWith(
				undefined,
				{ ...testData.validDropdown, colour: undefined }
			);
		});

		test('should fail when name is missing', async () => {
			const { data } = createMissingFieldTest('name', testData.validDropdown);
			const response = await request(app)
				.post('/dropdowns')
				.send(data);

			expect(response.status).toBe(HTTP_STATUS.BAD_REQUEST);
			expect(response.body.error).toBe(ERROR_MESSAGES.NAME_CATEGORY_REQUIRED);
		});

		test('should fail when category is missing', async () => {
			const { data } = createMissingFieldTest('category', testData.validDropdown);
			const response = await request(app)
				.post('/dropdowns')
				.send(data);

			expect(response.status).toBe(HTTP_STATUS.BAD_REQUEST);
			expect(response.body.error).toBe(ERROR_MESSAGES.NAME_CATEGORY_REQUIRED);
		});

		test('should trim name and category', async () => {
			mockServiceSuccess(ticketService, 'upsertDropdown', mockResponses.successMessage(SUCCESS_MESSAGES.DATA_CREATED_SUCCESSFULLY));
			const { trimmedData, expectedData } = createTrimTest(testData.validDropdown, ['name', 'category']);

			await request(app)
				.post('/dropdowns')
				.send(trimmedData);

			expect(ticketService.upsertDropdown).toHaveBeenCalledWith(
				undefined,
				{ ...expectedData, colour: undefined }
			);
		});
	});

	describe('POST /tickets/:ticket_id/comments - Create Comment', () => {
		test('should create comment successfully', async () => {
			mockServiceSuccess(ticketService, 'createComment');

			const response = await request(app)
				.post(`/tickets/${COMMON_IDS.PROJECT_ID}/comments`)
				.send(testData.validComment);

			expectCreated(response);
			expect(ticketService.createComment).toHaveBeenCalledWith(
				COMMON_IDS.PROJECT_ID, testData.validComment.comment, COMMON_IDS.USER_ID, testData.validComment.attachments
			);
		});

		test('should fail when comment is empty', async () => {
			const response = await request(app)
				.post(`/tickets/${COMMON_IDS.PROJECT_ID}/comments`)
				.send({
					comment: edgeCases.emptyString,
					attachments: []
				});

			expectBadRequest(response);
		});

		test('should trim comment text', async () => {
			mockServiceSuccess(ticketService, 'createComment');

			await request(app)
				.post(`/tickets/${COMMON_IDS.PROJECT_ID}/comments`)
				.send({
					comment: '  Test comment  '
				});

			expect(ticketService.createComment).toHaveBeenCalledWith(
				COMMON_IDS.PROJECT_ID, 'Test comment', COMMON_IDS.USER_ID, undefined
			);
		});
	});

	describe('POST /tickets/:ticket_id/worklogs - Create Work Log', () => {
		test('should create work log successfully', async () => {
			mockServiceSuccess(ticketService, 'createWorkLog');

			const response = await request(app)
				.post(`/tickets/${COMMON_IDS.PROJECT_ID}/worklogs`)
				.send(testData.validWorklog);

			expectCreated(response);
			expect(ticketService.createWorkLog).toHaveBeenCalledWith(
				COMMON_IDS.PROJECT_ID, testData.validWorklog.log_date, testData.validWorklog.description, testData.validWorklog.time_spent, COMMON_IDS.USER_ID
			);
		});

		test('should fail when log_date is missing', async () => {
			const { data } = createMissingFieldTest('log_date', testData.validWorklog);
			const response = await request(app)
				.post(`/tickets/${COMMON_IDS.PROJECT_ID}/worklogs`)
				.send(data);

			expectBadRequest(response);
		});

		test('should fail when time_spent is not a number', async () => {
			const response = await request(app)
				.post(`/tickets/${COMMON_IDS.PROJECT_ID}/worklogs`)
				.send({
					...testData.validWorklog,
					time_spent: edgeCases.specialChars
				});

			expectBadRequest(response);
		});

		test('should fail when description is empty after trimming', async () => {
			const response = await request(app)
				.post(`/tickets/${COMMON_IDS.PROJECT_ID}/worklogs`)
				.send({
					...testData.validWorklog,
					description: edgeCases.whitespaceString
				});

			expectBadRequest(response);
		});
	});

	describe('PUT /comments/:comment_id - Update Comment', () => {
		test('should update comment successfully', async () => {
			mockServiceSuccess(ticketService, 'updateComment', mockResponses.successMessage(SUCCESS_MESSAGES.DATA_UPDATED_SUCCESSFULLY));

			const response = await request(app)
				.put(`/comments/${COMMON_IDS.PROJECT_ID}`)
				.send({
					comment: 'Updated comment',
					attachments: []
				});

			expectUpdated(response);
			expect(ticketService.updateComment).toHaveBeenCalledWith(
				COMMON_IDS.PROJECT_ID, 'Updated comment', COMMON_IDS.USER_ID, []
			);
		});

		test('should fail when comment is empty', async () => {
			const response = await request(app)
				.put(`/comments/${COMMON_IDS.PROJECT_ID}`)
				.send({
					comment: edgeCases.emptyString,
					attachments: []
				});

			expect(response.status).toBe(HTTP_STATUS.BAD_REQUEST);
			expect(response.body.error).toBe(ERROR_MESSAGES.COMMENT_REQUIRED);
		});
	});

	describe('GET /ticket-number/:ticket_number - Get Ticket ID By Number', () => {
		test('should get ticket ID successfully', async () => {
			mockServiceSuccess(ticketService, 'getTicketIdByNumber', COMMON_IDS.PROJECT_ID);

			const response = await request(app)
				.get('/ticket-number/PR-001');

			expect(response.status).toBe(HTTP_STATUS.OK);
			expect(response.body.status).toBe(true);
			expect(response.body.data.ticket_id).toBe(COMMON_IDS.PROJECT_ID);
			expect(ticketService.getTicketIdByNumber).toHaveBeenCalledWith('PR-001');
		});

		test('should handle invalid ticket number format', async () => {
			const customError = errorScenarios.customError(HTTP_STATUS.BAD_REQUEST, 'Invalid ticket number format');
			mockServiceError(ticketService, 'getTicketIdByNumber', customError);

			const response = await request(app)
				.get('/ticket-number/INVALID');

			expectBadRequest(response, customError.message);
		});
	});

	describe('Edge Cases and Security Tests', () => {
		test('should handle malformed JSON', async () => {
			const response = await request(app)
				.post('/tickets')
				.set('Content-Type', 'application/json')
				.send(edgeCases.malformedJson);

			expect(response.status).toBe(HTTP_STATUS.BAD_REQUEST);
		});

		test('should handle null values in ticket creation', async () => {
			const response = await request(app)
				.post('/tickets')
				.send({
					...testData.validTicket,
					title: edgeCases.nullValue
				});

			expectBadRequest(response);
		});

		test('should handle SQL injection in search', async () => {
			mockServiceSuccess(ticketService, 'getTickets', {
				groupedTickets: edgeCases.emptyObject,
				totalTicketCount: 0
			});

			await request(app)
				.get(`/tickets/${COMMON_IDS.PROJECT_ID}`)
				.query({ search: edgeCases.sqlInjection });

			expect(ticketService.getTickets).toHaveBeenCalledWith(
				1, 15, edgeCases.sqlInjection, undefined, COMMON_IDS.PROJECT_ID, undefined, undefined, undefined, undefined
			);
		});

		test('should handle Unicode characters in title', async () => {
			mockServiceSuccess(ticketService, 'createTicket');

			const response = await request(app)
				.post('/tickets')
				.send({
					...testData.validTicket,
					title: edgeCases.unicodeChars
				});

			expectCreated(response);
			expect(ticketService.createTicket).toHaveBeenCalledWith(
				expect.objectContaining({ title: edgeCases.unicodeChars }),
				COMMON_IDS.USER_ID
			);
		});

		test('should handle negative time_spent in work log', async () => {
			mockServiceSuccess(ticketService, 'createWorkLog');

			const response = await request(app)
				.post(`/tickets/${COMMON_IDS.PROJECT_ID}/worklogs`)
				.send({
					...testData.validWorklog,
					time_spent: edgeCases.negativeValue
				});

			expectCreated(response);
		});

		test('should fail when time_spent is zero', async () => {
			const response = await request(app)
				.post(`/tickets/${COMMON_IDS.PROJECT_ID}/worklogs`)
				.send({
					...testData.validWorklog,
					time_spent: edgeCases.zeroValue
				});

			expectBadRequest(response);
		});

		test('should handle very large arrays in request', async () => {
			mockServiceSuccess(ticketService, 'createTicket');
			const largeArray = new Array(1000).fill('label');

			const response = await request(app)
				.post('/tickets')
				.send({
					...testData.validTicket,
					labels: largeArray
				});

			expectCreated(response);
		});

		test('should handle service timeout error', async () => {
			const timeoutError = new Error('Request timeout');
			timeoutError.code = 'ETIMEDOUT';
			mockServiceError(ticketService, 'createTicket', timeoutError);

			const response = await request(app)
				.post('/tickets')
				.send(testData.validTicket);

			expectServerError(response, timeoutError.message);
		});

		test('should handle empty object in request body', async () => {
			const response = await request(app)
				.post('/tickets')
				.send(edgeCases.emptyObject);

			expectBadRequest(response);
		});
	});

	describe('PUT /bulk-actions/:project_id - Bulk Update Tickets', () => {
		beforeEach(() => {
			rolesService.getRoleName.mockResolvedValue('admin');
		});

		test('should perform bulk status change successfully', async () => {
			mockServiceSuccess(ticketService, 'bulkUpdateTickets', mockResponses.mockBulkResult);

			const response = await request(app)
				.put(`/bulk-actions/${COMMON_IDS.PROJECT_ID}`)
				.send(testData.validBulkChangeStatus);

			expect(response.status).toBe(HTTP_STATUS.OK);
			expect(response.body.status).toBe(true);
			expect(response.body.message).toBe(SUCCESS_MESSAGES.BULK_OPERATIONS_COMPLETED);
			expect(response.body.data).toEqual(mockResponses.mockBulkResult);
			expect(ticketService.bulkUpdateTickets).toHaveBeenCalledWith(
				['change_status'], testData.validBulkChangeStatus.task_ids, testData.validBulkChangeStatus.payload, COMMON_IDS.USER_ID
			);
		});

		test('should handle multiple categories', async () => {
			mockServiceSuccess(ticketService, 'bulkUpdateTickets', mockResponses.mockBulkResult);

			const response = await request(app)
				.put(`/bulk-actions/${COMMON_IDS.PROJECT_ID}`)
				.send(testData.multipleBulkCategories);

			expect(response.status).toBe(HTTP_STATUS.OK);
			expect(response.body.status).toBe(true);
			expect(response.body.message).toBe(SUCCESS_MESSAGES.BULK_OPERATIONS_COMPLETED);
			expect(ticketService.bulkUpdateTickets).toHaveBeenCalledWith(
				['change_status', 'assign'], testData.multipleBulkCategories.task_ids, testData.multipleBulkCategories.payload, COMMON_IDS.USER_ID
			);
		});

		test('should fail when category is missing', async () => {
			const response = await request(app)
				.put(`/bulk-actions/${COMMON_IDS.PROJECT_ID}`)
				.send({ task_ids: ['ticket-1'], payload: {} });

			expect(response.status).toBe(HTTP_STATUS.BAD_REQUEST);
			expect(response.body.error).toBe(ERROR_MESSAGES.BULK_CATEGORY_TASK_IDS_REQUIRED);
		});

		test('should fail when task_ids is empty array', async () => {
			const response = await request(app)
				.put(`/bulk-actions/${COMMON_IDS.PROJECT_ID}`)
				.send({ category: 'change_status', task_ids: [], payload: {} });

			expect(response.status).toBe(HTTP_STATUS.BAD_REQUEST);
			expect(response.body.error).toBe(ERROR_MESSAGES.BULK_CATEGORY_TASK_IDS_REQUIRED);
		});

		test('should fail with invalid category', async () => {
			const response = await request(app)
				.put(`/bulk-actions/${COMMON_IDS.PROJECT_ID}`)
				.send({ category: 'invalid_category', task_ids: ['ticket-1'], payload: {} });

			expect(response.status).toBe(HTTP_STATUS.BAD_REQUEST);
			expect(response.body.error).toContain('Invalid category');
		});

		test('should fail when status_id missing for change_status', async () => {
			const response = await request(app)
				.put(`/bulk-actions/${COMMON_IDS.PROJECT_ID}`)
				.send({ category: 'change_status', task_ids: ['ticket-1'], payload: {} });

			expect(response.status).toBe(HTTP_STATUS.BAD_REQUEST);
			expect(response.body.error).toBe(ERROR_MESSAGES.STATUS_ID_REQUIRED_FOR_CHANGE_STATUS);
		});

		test('should handle bulk delete successfully', async () => {
			mockServiceSuccess(ticketService, 'bulkUpdateTickets', {
				total: 2,
				categories: { delete: { success: 2, failed: 0 } }
			});

			const response = await request(app)
				.put(`/bulk-actions/${COMMON_IDS.PROJECT_ID}`)
				.send(testData.validBulkDelete);

			expect(response.status).toBe(HTTP_STATUS.OK);
			expect(response.body.status).toBe(true);
			expect(response.body.message).toBe(SUCCESS_MESSAGES.BULK_OPERATIONS_COMPLETED);
		});

		test('should handle bulk assign successfully', async () => {
			mockServiceSuccess(ticketService, 'bulkUpdateTickets', mockResponses.mockBulkResult);

			const response = await request(app)
				.put(`/bulk-actions/${COMMON_IDS.PROJECT_ID}`)
				.send(testData.validBulkAssign);

			expect(response.status).toBe(HTTP_STATUS.OK);
			expect(response.body.status).toBe(true);
			expect(response.body.message).toBe(SUCCESS_MESSAGES.BULK_OPERATIONS_COMPLETED);
		});

		test('should handle bulk comment addition successfully', async () => {
			mockServiceSuccess(ticketService, 'bulkUpdateTickets', mockResponses.mockBulkResult);

			const response = await request(app)
				.put(`/bulk-actions/${COMMON_IDS.PROJECT_ID}`)
				.send(testData.validBulkComment);

			expect(response.status).toBe(HTTP_STATUS.OK);
			expect(response.body.status).toBe(true);
			expect(response.body.message).toBe(SUCCESS_MESSAGES.BULK_OPERATIONS_COMPLETED);
		});

		test('should handle service error', async () => {
			mockServiceError(ticketService, 'bulkUpdateTickets', errorScenarios.databaseError);

			const response = await request(app)
				.put(`/bulk-actions/${COMMON_IDS.PROJECT_ID}`)
				.send(testData.validBulkChangeStatus);

			expectServerError(response, errorScenarios.databaseError.message);
		});
	});
});