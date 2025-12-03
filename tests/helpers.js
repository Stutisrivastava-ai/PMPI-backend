/**
 * Optimized Test Helper Utilities - Following DRY Principles
 * 
 * This file contains all shared utilities, mock data, and helper functions
 * used across the test suite to maintain consistency and reduce duplication.
 * 
 * Key Features:
 * - Centralized mock data generation
 * - Reusable assertion helpers
 * - Common test scenarios and edge cases
 * - Standardized error handling patterns
 */
const { HTTP_STATUS, ERROR_MESSAGES, SUCCESS_MESSAGES } = require('../src/utils/constants');

// ============= COMMON IDS AND CONSTANTS =============
const COMMON_IDS = {
	USER_ID: 'test-user-id',
	WORKSPACE_ID: 'test-workspace-id',
	SPACE_ID: 'test-space-id',
	PROJECT_ID: 'test-project-id',
	ROLE_ID: 'test-role-id',
	TENANT_ID: 'test-tenant-id',
	FILE_ID: 'test-file-id'
};

// ============= MOCK USER AND AUTH =============
const mockUser = {
	id: COMMON_IDS.USER_ID,
	workspace_id: COMMON_IDS.WORKSPACE_ID,
	userId: COMMON_IDS.USER_ID,
	email: 'test@example.com',
	first_name: 'Test',
	last_name: 'User'
};

const mockAuthMiddleware = (req, res, next) => {
	req.user = mockUser;
	next();
};

// ============= DYNAMIC DATA GENERATORS =============
const createBaseData = (type, overrides = {}) => {
	const baseTemplates = {
		auth: {
			email: 'test@example.com',
			password: 'test-password'
		},
		project: {
			name: 'Test Project',
			space_id: COMMON_IDS.SPACE_ID,
			lead_id: COMMON_IDS.USER_ID,
			description: 'Test description',
			due_date: '2024-12-31',
			members: [COMMON_IDS.USER_ID, 'user-456'],
			ticket_number_prefix: 'TP'
		},
		space: {
			name: 'Test Space',
			workspace_id: COMMON_IDS.WORKSPACE_ID,
			lead_id: COMMON_IDS.USER_ID,
			description: 'Test description',
			members: ['user-1', 'user-2']
		},
		user: {
			first_name: 'John',
			last_name: 'Doe',
			email: 'john@example.com',
			role: 'admin',
			workspace_id: COMMON_IDS.WORKSPACE_ID,
			send_mail: true
		},
		ticket: {
			title: 'Test Ticket',
			project_id: COMMON_IDS.PROJECT_ID,
			status_id: 'status-1',
			type_id: 'type-1',
			priority_id: 'priority-1',
			description: 'Test description',
			assignee: 'user-456',
			due_date: '2024-12-31',
			start_date: '2024-01-01',
			attachments: [],
			labels: ['label-1'],
			checklist: [],
			marked_as_completed: false
		},
		comment: {
			comment: 'Test comment',
			attachments: []
		},
		worklog: {
			log_date: '2024-01-01',
			description: 'Fixed bug',
			time_spent: 2.5
		},
		dropdown: {
			name: 'Critical',
			category: 'priority',
			project_id: COMMON_IDS.PROJECT_ID
		},
		file: {
			file_category: 'attachments',
			file_name: 'test.pdf',
			file_size: 1024000,
			content_type: 'application/pdf'
		}
	};
	
	return { ...baseTemplates[type], ...overrides };
};

const createVariation = (baseData, variations) => {
	const result = {};
	Object.keys(variations).forEach(key => {
		result[key] = { ...baseData, ...variations[key] };
	});
	return result;
};

const createTrimmedData = (data, fields) => {
	const trimmed = { ...data };
	const expected = { ...data };
	
	fields.forEach(field => {
		if (data[field]) {
			trimmed[field] = `  ${data[field]}  `;
		}
	});
	
	return { trimmed, expected };
};

const createMissingFieldData = (data, field) => {
	const result = { ...data };
	delete result[field];
	return result;
};

// ============= TEST DATA USING GENERATORS =============
/**
 * Comprehensive test data collection using the generator functions above.
 * Organized by functionality and includes variations for edge case testing.
 * All data uses the centralized COMMON_IDS for consistency.
 */
const testData = {
	// Base data using generators
	validLogin: createBaseData('auth'),
	validSSO: {
		email: 'test@example.com',
		name: 'John Doe',
		tenant_id: COMMON_IDS.TENANT_ID,
		id_token: 'test-id-token',
		access_token: 'test-access-token'
	},
	validRefreshToken: { refreshToken: 'test-refresh-token' },
	validForgotPassword: { email: 'test@example.com' },
	validResetPassword: { new_password: 'test-new-password' },
	
	// Project data
	validProject: createBaseData('project'),
	updateProject: createBaseData('project', {
		name: 'Updated Project',
		description: 'Updated description',
		lead_id: 'user-456',
		due_date: '2025-01-31',
		members: ['user-456', 'user-789'],
		status: 'COMPLETED'
	}),
	
	// Space data
	validSpace: createBaseData('space'),
	updateSpace: createBaseData('space', {
		name: 'Updated Space',
		description: 'Updated description',
		lead_id: 'user-456',
		members: ['user-1', 'user-3']
	}),
	
	// User data
	validUser: createBaseData('user'),
	
	// Ticket data
	validTicket: createBaseData('ticket'),
	updateTicket: createBaseData('ticket', {
		title: 'Updated Ticket',
		description: 'Updated description',
		status_id: 'status-2'
	}),
	
	// Other data
	validComment: createBaseData('comment'),
	validWorklog: createBaseData('worklog'),
	validDropdown: createBaseData('dropdown'),
	validFile: createBaseData('file'),
	validRole: { name: 'admin' },
	validTimesheet: { fromDate: '2024-01-01', toDate: '2024-01-31' },
	timesheetFilters: { userIds: 'user-1,user-2', projectIds: 'proj-1,proj-2' },
	timesheetUserId: 'user-456',
	
	// Dynamic variations using createVariation
	...createVariation(createBaseData('project'), {
		emptyStringFields: { name: '' },
		whitespaceFields: { name: '   ' }
	}),
	
	// Space variations - missing field tests
	spaceMissingName: { workspace_id: COMMON_IDS.WORKSPACE_ID, lead_id: COMMON_IDS.USER_ID },
	spaceMissingWorkspace: { name: 'Test Space', lead_id: COMMON_IDS.USER_ID },
	spaceMissingLead: { name: 'Test Space', workspace_id: COMMON_IDS.WORKSPACE_ID },
	
	// Space variations - other tests
	...createVariation(createBaseData('space'), {
		spaceEmptyName: { name: '   ' },
		spaceLongName: { name: 'a'.repeat(1000) },
		spaceSpecialChars: { name: 'Test@#$%^&*()Space' },
		spaceEmptyMembers: { members: [] },
		spaceBasicData: createMissingFieldData(createBaseData('space'), 'description')
	}),
	
	// Trimmed data variations
	...(() => {
		const projectTrim = createTrimmedData(createBaseData('project'), ['name', 'description']);
		const spaceTrim = createTrimmedData(createBaseData('space'), ['name', 'description']);
		const spaceUpdateTrim = createTrimmedData(createBaseData('space', { name: 'Updated Space', description: 'Updated description' }), ['name', 'description']);
		
		return {
			projectTrimData: projectTrim.trimmed,
			projectTrimExpected: projectTrim.expected,
			spaceTrimData: spaceTrim.trimmed,
			spaceTrimExpected: { name: spaceTrim.expected.name, workspace_id: COMMON_IDS.WORKSPACE_ID, lead_id: COMMON_IDS.USER_ID, description: spaceTrim.expected.description || undefined, members: spaceTrim.expected.members },
			spaceUpdateTrimData: spaceUpdateTrim.trimmed,
			spaceUpdateTrimExpected: { lead_id: spaceUpdateTrim.expected.lead_id, members: spaceUpdateTrim.expected.members, name: spaceUpdateTrim.expected.name, description: spaceUpdateTrim.expected.description }
		};
	})(),
	
	// Expected data variations
	userCreateExpected: {
		first_name: 'John',
		last_name: 'Doe',
		email: 'john@example.com',
		roleName: 'admin',
		workspace_id: COMMON_IDS.WORKSPACE_ID,
		send_mail: true,
		inviter_id: COMMON_IDS.USER_ID
	},
	userUpdateExpected: {
		first_name: 'John',
		last_name: 'Smith',
		email: 'john.smith@example.com',
		roleName: 'manager',
		status: 'ACTIVE'
	},
	userWithoutLastNameExpected: {
		first_name: 'John',
		last_name: undefined,
		email: 'john@example.com',
		roleName: 'admin',
		workspace_id: COMMON_IDS.WORKSPACE_ID,
		send_mail: true,
		inviter_id: COMMON_IDS.USER_ID
	},
	userSpecialCharsExpected: {
		first_name: 'José',
		last_name: 'O\'Connor',
		email: 'jose@example.com',
		roleName: 'admin',
		workspace_id: COMMON_IDS.WORKSPACE_ID,
		send_mail: true,
		inviter_id: COMMON_IDS.USER_ID
	},
	userPartialExpected: {
		status: 'INACTIVE'
	},
	
	// Space expected data variations
	spaceUpdateData: {
		name: 'Updated Space',
		description: 'Updated description',
		lead_id: 'user-456',
		members: ['user-1', 'user-3']
	},
	spacePartialUpdate: {
		lead_id: 'user-456'
	},
	spacePartialExpected: {
		lead_id: 'user-456',
		members: undefined
	},
	spaceLongNameExpected: {
		name: 'a'.repeat(1000),
		workspace_id: COMMON_IDS.WORKSPACE_ID,
		lead_id: COMMON_IDS.USER_ID,
		description: 'Test description',
		members: ['user-1', 'user-2']
	},
	spaceSpecialCharsExpected: {
		name: 'Test@#$%^&*()Space',
		workspace_id: COMMON_IDS.WORKSPACE_ID,
		lead_id: COMMON_IDS.USER_ID,
		description: 'Test description',
		members: ['user-1', 'user-2']
	},
	spaceEmptyMembersExpected: {
		name: 'Test Space',
		workspace_id: COMMON_IDS.WORKSPACE_ID,
		lead_id: COMMON_IDS.USER_ID,
		description: 'Test description',
		members: []
	},
	spaceNullUpdate: {
		name: null,
		description: null,
		lead_id: null,
		members: null
	},
	spaceNullUpdateExpected: {
		lead_id: null,
		members: null
	},
	
	// Ticket trim data - matches what controller actually sends to service (excludes project_id)
	...(() => {
		const ticketUpdateData = createBaseData('ticket', { title: 'Updated Ticket', description: 'Updated description', status_id: 'status-2' });
		const ticketTrim = createTrimmedData(ticketUpdateData, ['title', 'description']);
		// Remove project_id from expected data since controller doesn't include it in updateData
		// eslint-disable-next-line no-unused-vars
		const { project_id: _, ...expectedWithoutProjectId } = ticketTrim.expected;
		return {
			ticketTrimData: ticketTrim.trimmed,
			ticketUpdateTrimExpected: expectedWithoutProjectId
		};
	})(),
	
	// User variations
	userUpdateData: createBaseData('user', {
		first_name: 'John',
		last_name: 'Smith',
		email: 'john.smith@example.com',
		role: 'manager',
		status: 'ACTIVE'
	}),
	userWithoutLastName: createMissingFieldData(createBaseData('user'), 'last_name'),
	userSpecialChars: createBaseData('user', {
		first_name: 'José',
		last_name: 'O\'Connor',
		email: 'jose@example.com'
	}),
	userPartialUpdate: { status: 'INACTIVE' },
	
	// Auth variations
	ssoTrimData: {
		email: '  test@example.com  ',
		name: '  John Doe  ',
		tenant_id: COMMON_IDS.TENANT_ID,
		id_token: 'test-id-token',
		access_token: 'test-access-token'
	},
	ssoTrimExpected: {
		email: 'test@example.com',
		name: 'John Doe',
		tenant_id: COMMON_IDS.TENANT_ID,
		id_token: 'test-id-token',
		access_token: 'test-access-token'
	},
	ssoNonStringEmail: {
		email: 123,
		name: 'John Doe',
		tenant_id: COMMON_IDS.TENANT_ID,
		id_token: 'test-id-token',
		access_token: 'test-access-token'
	},
	ssoNonStringExpected: {
		email: '123',
		name: 'John Doe',
		tenant_id: COMMON_IDS.TENANT_ID,
		id_token: 'test-id-token',
		access_token: 'test-access-token'
	},
	
	// File edge cases
	fileZeroSize: createBaseData('file', { file_size: 0 }),
	fileNegativeSize: createBaseData('file', { file_size: -100 }),
	fileUrlEncoded: 'attachments%2Fuser-123%2Ftest.pdf',
	
	// Bulk actions data
	validBulkChangeStatus: {
		category: 'change_status',
		task_ids: ['ticket-1', 'ticket-2'],
		payload: { status_id: 'status-123' }
	},
	validBulkAssign: {
		category: 'assign',
		task_ids: ['ticket-1'],
		payload: { assignee: ['user-1', 'user-2'] }
	},
	validBulkDelete: {
		category: 'delete',
		task_ids: ['ticket-1', 'ticket-2'],
		payload: {}
	},
	validBulkComment: {
		category: 'add_comment',
		task_ids: ['ticket-1'],
		payload: { comment: 'Bulk comment added' }
	},
	multipleBulkCategories: {
		category: 'change_status,assign',
		task_ids: ['ticket-1'],
		payload: { status_id: 'status-123', assignee: ['user-1'] }
	},

	// Static data
	projectStatus: { active: 'ACTIVE', inactive: 'INACTIVE', completed: 'COMPLETED', onHold: 'ON HOLD' },
	roleNames: { admin: 'admin', user: 'user', manager: 'manager', nonexistent: 'nonexistent' },
	ticketSearchFilters: { search: 'Test Ticket', status: 'status-1', priority: 'priority-1' },
	fileNames: { specialChars: 'test file (1) - copy.pdf', unicode: 'тест файл.pdf', urlEncoded: 'test file.pdf' },
	spaceQuery: { page: '1', limit: '10', name: 'Test' },
	validToken: 'test-reset-token',
	invalidToken: 'test-invalid-token',
	domainName: 'example.com',
	nonexistentDomain: 'nonexistent.com',
	fileKey: 'attachments/user-123/test.pdf',
	updateFileData: { file_id: COMMON_IDS.FILE_ID },
	
	// Missing test data properties
	spaceUpdateErrorData: createBaseData('space', { name: 'Invalid Space' }),
	userNullUpdate: { first_name: null, last_name: null, email: null, role: null },
	fileErrors: {
		invalidType: 'Invalid file type',
		notFound: 'File not found',
		urlFailed: 'URL generation failed',
		invalidSize: 'Invalid file size'
	}
};

// ============= MOCK RESPONSES =============
/**
 * Factory function for creating standardized mock API responses.
 * Ensures consistent response structure across different entity types.
 * 
 * @param {string} type - The response type (user, space, project, etc.)
 * @param {Object} overrides - Custom properties to override defaults
 * @returns {Object} Mock response object
 */
const createMockResponse = (type, overrides = {}) => {
	const templates = {
		user: {
			id: COMMON_IDS.USER_ID,
			first_name: 'John',
			last_name: 'Doe',
			email: 'john@example.com',
			role: 'admin',
			status: 'ACTIVE'
		},
		space: {
			id: 'space-1',
			name: 'Space 1',
			description: 'Description 1',
			owner_name: 'John Doe',
			user_count: 3,
			project_count: 2
		},
		project: {
			id: COMMON_IDS.PROJECT_ID,
			name: 'Project 1',
			description: 'Description 1',
			lead_name: 'John Doe',
			total_users: 3,
			status: 'ACTIVE',
			due_date: '2024-12-31'
		},
		ticket: {
			id: 'ticket-1',
			title: 'Test Ticket',
			description: 'Test description',
			status: 'Open'
		}
	};
	return { ...templates[type], ...overrides };
};

const createListResponse = (items, total = null) => ({
	total: total || items.length,
	[Array.isArray(items) ? (items[0]?.id?.includes('user') ? 'users' : items[0]?.id?.includes('space') ? 'spaces' : 'items') : 'data']: items
});

const mockResponses = {
	successMessage: (message = SUCCESS_MESSAGES.DATA_FETCHED_SUCCESSFULLY) => ({ status: true, message }),
	successWithData: (data, message = SUCCESS_MESSAGES.DATA_FETCHED_SUCCESSFULLY) => ({ status: true, message, data }),
	mockProjects: { 'Space 1': [createMockResponse('project')] },
	mockDropdowns: {
		spaces: [{ id: 'space-1', name: 'Space 1' }, { id: 'space-2', name: 'Space 2' }],
		project_users: [{ id: 'user-1', name: 'John Doe' }, { id: 'user-2', name: 'Jane Smith' }],
		status: ['ACTIVE', 'INACTIVE', 'COMPLETED', 'ON HOLD']
	},
	mockDropdownsWithUsers: {
		spaces: [{ id: 'space-1', name: 'Space 1' }, { id: 'space-2', name: 'Space 2' }],
		project_users: [{ id: 'user-1', name: 'John Doe' }, { id: 'user-2', name: 'Jane Smith' }],
		status: ['ACTIVE', 'INACTIVE', 'COMPLETED', 'ON HOLD']
	},

	mockSpaces: createListResponse([createMockResponse('space'), createMockResponse('space', { id: 'space-2', name: 'Space 2', description: 'Description 2', owner_name: 'Jane Smith', user_count: 5, project_count: 1 })]),
	mockSpacesFiltered: createListResponse([createMockResponse('space', { name: 'Test Space', description: 'Description', user_count: 2, project_count: 1 })]),
	mockRoles: [{ id: 'role-1', name: 'admin' }, { id: 'role-2', name: 'user' }],
	mockAllRoles: [{ id: 'role-1', name: 'admin' }, { id: 'role-2', name: 'user' }, { id: 'role-3', name: 'manager' }],
	mockUserCreate: createMockResponse('user'),
	mockUserUpdate: createMockResponse('user', { last_name: 'Smith', email: 'john.smith@example.com', role: 'manager' }),
	mockUserSpecialChars: createMockResponse('user', { first_name: 'José', last_name: 'O\'Connor', email: 'jose@example.com' }),
	mockUserWithoutLastName: createMockResponse('user', { last_name: undefined }),
	mockFilteredUsers: createListResponse([createMockResponse('user', { id: 'user-1' })]),
	mockSpaceUpdateSuccess: { message: SUCCESS_MESSAGES.SPACE_UPDATED_SUCCESS },
	mockSpaceDeleteSuccess: { message: SUCCESS_MESSAGES.SPACE_DELETED_SUCCESS },
	mockWidgets: { total_spaces: 5, total_users: 15, total_projects: 8 },
	mockRefreshToken: { status: 'true', message: 'Token refreshed successfully', data: { accessToken: 'test-access-token' } },
	mockTickets: { 'To Do': { total: 2, tickets: [{ id: 'ticket-1', title: 'Ticket 1' }, { id: 'ticket-2', title: 'Ticket 2' }] } },
	mockTicketDetails: createMockResponse('ticket'),
	mockTicketDropdowns: { types: [{ id: 'type-1', name: 'Bug' }], priorities: [{ id: 'priority-1', name: 'High' }], statuses: [{ id: 'status-1', name: 'Open' }] },

	mockTimesheetExportFilename: (fromDate, toDate) => `timesheet_report_${fromDate}_to_${toDate}.xlsx`,
	mockTicketId: COMMON_IDS.PROJECT_ID,
	mockFileUpload: { uploadUrl: 'https://test-storage.com/upload', file_id: COMMON_IDS.FILE_ID, file_acl: 'public' },
	mockFileData: { id: COMMON_IDS.FILE_ID, key: 'test-attachments/test-user/test.pdf', original_file_name: 'test.pdf', file_size: 1024000, content_type: 'application/pdf', status: 'success' },
	mockAccessUrl: { url: 'https://test-storage.com/signed-url', expiresOn: '2024-12-31T23:59:59Z' },
	mockDeleteResult: { success: true },
	mockUrlEncodedResult: { success: true },
	mockUpdateResult: { success: true, file_data: { id: COMMON_IDS.FILE_ID, key: 'test-attachments/test-user/test.pdf', original_file_name: 'test.pdf', file_size: 1024000, content_type: 'application/pdf', status: 'success' } },
	mockForgotPasswordSuccess: { status: true, message: 'FORGOT_PASSWORD_SUCCESS' },
	mockResetPasswordSuccess: { status: true, message: 'RESET_PASSWORD_SUCCESS' },
	mockSSOResponse: createMockResponse('user', { role: 'user', workspace_name: 'Test Workspace', accessToken: 'test-jwt-token', refreshToken: 'test-jwt-refresh' }),
	mockTenant: { id: COMMON_IDS.TENANT_ID, domain: 'example.com', workspace_id: COMMON_IDS.WORKSPACE_ID },
	loginSuccess: { status: true, message: 'Login successful', data: { accessToken: 'test-jwt-token', refreshToken: 'test-refresh-token', user: createMockResponse('user') } },
	mockUserTrimmed: createMockResponse('user', { first_name: 'John', last_name: 'Doe', email: 'john@example.com' }),
	mockUserPartial: createMockResponse('user', { status: 'INACTIVE' }),
	mockUsers: createListResponse([createMockResponse('user', { id: 'user-1' }), createMockResponse('user', { id: 'user-2', first_name: 'Jane', last_name: 'Smith', email: 'jane@example.com', role: 'user' })]),
	mockTimesheetData: { users: [{ id: 'user-1', name: 'John Doe', total_tasks: 5, total_time: '8h 30m' }], total_working_hours: '14h 45m', daily_summary: [{ date: 'Mon, Jan 01', working_hours: '8h 0m' }] },
	mockTimesheetFiltered: { users: [{ id: 'user-1', name: 'John Doe', total_tasks: 5, total_time: '8h 30m' }], total_working_hours: '4h 0m', daily_summary: [{ date: 'Mon, Jan 01', working_hours: '8h 0m' }] },
	mockUserWorkLog: [{ ticketId: 'ticket-1', title: 'Fix bug in login', ticketNumber: 'PROJ-123', projectName: 'Project Alpha', logDate: '2024-01-01', totalMinutes: '2h 30m' }],
	mockExcelBuffer: Buffer.from('Excel file content'),
	mockTimesheetDropdowns: { users: [{ id: 'user-1', name: 'John Doe' }, { id: 'user-2', name: 'Jane Smith' }] },
	mockBulkResult: {
		total: 2,
		categories: {
			change_status: { success: 2, failed: 0 }
		}
	},
	mockBulkPartialFailure: {
		total: 3,
		categories: {
			change_status: { success: 2, failed: 1 }
		}
	}
};

// ============= ERROR SCENARIOS =============
/**
 * Predefined error objects for testing various failure conditions.
 * Includes both generic errors and domain-specific error cases.
 */
const errorScenarios = {
	databaseError: new Error('Database connection failed'),
	notFoundError: { status: HTTP_STATUS.NOT_FOUND, message: 'Resource not found' },
	validationError: { status: HTTP_STATUS.BAD_REQUEST, message: ERROR_MESSAGES.ALL_FIELDS_REQUIRED },
	serverError: new Error('Internal server error'),
	unauthorizedError: { status: HTTP_STATUS.UNAUTHORIZED, message: 'Invalid credentials' },
	forbiddenError: { status: HTTP_STATUS.FORBIDDEN, message: 'User not active' },
	customError: (status, message) => ({ status, message }),
	spaceNotFoundError: { status: HTTP_STATUS.NOT_FOUND, message: ERROR_MESSAGES.SPACE_NOT_FOUND },
	databaseQueryError: new Error('Database query failed'),
	userNotFoundError: new Error('User not found'),
	excelGenerationError: new Error('Excel generation failed'),
	timesheetCustomError: { status: HTTP_STATUS.NOT_FOUND, message: 'No data found' },
	emptyError: new Error(),
	customSpaceError: { status: HTTP_STATUS.BAD_REQUEST, message: 'Invalid space data' },
	emailServiceError: new Error('Email service unavailable'),
	fileError: new Error('File not found'),
	urlError: new Error('URL generation failed'),
	timeoutError: (() => { const e = new Error('Request timeout'); e.code = 'ETIMEDOUT'; return e; })()
};

const errorMessages = {
	emailPasswordRequired: ERROR_MESSAGES.EMAIL_AND_PASSWORD_REQUIRED,
	refreshTokenRequired: ERROR_MESSAGES.REFRESH_TOKEN_REQUIRED,
	invalidRefreshToken: ERROR_MESSAGES.INVALID_REFRESH_TOKEN,
	fromToDateRequired: ERROR_MESSAGES.TIMESHEET_DATE_RANGE_REQUIRED
};

const edgeCases = {
	emptyString: '',
	whitespaceString: '   ',
	longString: 'a'.repeat(1000),
	specialChars: '!@#$%^&*()_+-=[]{}|;:,.<>?',
	unicodeChars: 'admin🔒测试тест',
	sqlInjection: '\'; DROP TABLE users; --',
	malformedJson: '{"name": "Test", "space_id":}',
	nullValue: null,
	undefinedValue: undefined,
	emptyArray: [],
	emptyObject: {},
	zeroValue: 0,
	negativeValue: -1000,
	veryLargeNumber: Number.MAX_SAFE_INTEGER
};

const setupMocks = () => {
	jest.clearAllMocks();
	jest.spyOn(console, 'error').mockImplementation(() => {});
};

const teardownMocks = () => {
	console.error.mockRestore();
};

const cleanupTests = () => {
	jest.clearAllTimers();
};

const expectSuccess = (response, expectedData = null, message = SUCCESS_MESSAGES.DATA_FETCHED_SUCCESSFULLY) => {
	expect(response.status).toBe(HTTP_STATUS.OK);
	expect(response.body.status).toBe(true);
	expect(response.body.message).toBe(message);
	if (expectedData) {
		expect(response.body.data).toEqual(expectedData);
	}
};

const expectCreated = (response, message = SUCCESS_MESSAGES.DATA_CREATED_SUCCESSFULLY) => {
	expect(response.status).toBe(HTTP_STATUS.CREATED);
	expect(response.body.status).toBe(true);
	expect(response.body.message).toBe(message);
};

const expectError = (response, expectedStatus, expectedMessage) => {
	expect(response.status).toBe(expectedStatus);
	expect(response.body.status).toBe(false);
	if (expectedMessage) {
		expect(response.body.error).toBe(expectedMessage);
	}
};

const expectBadRequest = (response, message = ERROR_MESSAGES.ALL_FIELDS_REQUIRED) => {
	expectError(response, HTTP_STATUS.BAD_REQUEST, message);
};

const expectNotFound = (response, message) => {
	expectError(response, HTTP_STATUS.NOT_FOUND, message);
};

const expectServerError = (response, message = 'Internal server error') => {
	expectError(response, HTTP_STATUS.INTERNAL_SERVER_ERROR, message);
};

const expectUnauthorized = (response, message) => {
	expectError(response, HTTP_STATUS.UNAUTHORIZED, message);
};

const expectForbidden = (response, message) => {
	expectError(response, HTTP_STATUS.FORBIDDEN, message);
};

const expectUpdated = (response, message = SUCCESS_MESSAGES.DATA_UPDATED_SUCCESSFULLY) => {
	expect(response.status).toBe(HTTP_STATUS.OK);
	expect(response.body.status).toBe(true);
	expect(response.body.message).toBe(message);
};

const expectDeleted = (response, message = SUCCESS_MESSAGES.DATA_DELETED_SUCCESSFULLY) => {
	expect(response.status).toBe(HTTP_STATUS.OK);
	expect(response.body.status).toBe(true);
	expect(response.body.message).toBe(message);
};

const mockServiceSuccess = (service, method, returnValue = mockResponses.successMessage()) => {
	service[method].mockResolvedValue(returnValue);
};

const mockServiceError = (service, method, error = errorScenarios.databaseError) => {
	service[method].mockRejectedValue(error);
};

const generateMissingFieldTests = (endpoint, method, validData, requiredFields, expectedError = ERROR_MESSAGES.ALL_FIELDS_REQUIRED) => {
	return requiredFields.map(field => ({
		name: `should fail when ${field} is missing`,
		test: async (request, app) => {
			const { data } = createMissingFieldTest(field, validData, expectedError);
			const response = await request(app)[method](endpoint).send(data);
			expectBadRequest(response, expectedError);
		}
	}));
};

const generateEdgeCaseTests = (endpoint, method, baseData, service, serviceMethod) => {
	return [
		{ name: 'very long strings', value: edgeCases.longString, shouldSucceed: true },
		{ name: 'special characters', value: edgeCases.specialChars, shouldSucceed: true },
		{ name: 'null values', value: edgeCases.nullValue, shouldSucceed: false }
	].map(({ name, value, shouldSucceed }) => ({
		name: `should handle ${name}`,
		test: async (request, app) => {
			if (shouldSucceed) mockServiceSuccess(service, serviceMethod);
			const testData = createEdgeCaseTest(baseData, 'name', value);
			const response = await request(app)[method](endpoint).send(testData);
			const expectedStatus = shouldSucceed ? (method === 'post' ? HTTP_STATUS.CREATED : HTTP_STATUS.OK) : HTTP_STATUS.BAD_REQUEST;
			expect(response.status).toBe(expectedStatus);
		}
	}));
};

const createMissingFieldTest = (field, testData, expectedError = ERROR_MESSAGES.ALL_FIELDS_REQUIRED) => {
	// eslint-disable-next-line no-unused-vars
	const { [field]: _, ...dataWithoutField } = testData;
	return { data: dataWithoutField, expectedError };
};

const createTrimTest = (baseData, trimFields) => {
	const trimmedData = { ...baseData };
	const expectedData = { ...baseData };
	trimFields.forEach(field => {
		if (baseData[field]) {
			trimmedData[field] = `  ${baseData[field]}  `;
			expectedData[field] = baseData[field];
		}
	});
	return { trimmedData, expectedData };
};

const createEdgeCaseTest = (baseData, field, edgeValue) => {
	return { ...baseData, [field]: edgeValue };
};

// ============= COMMON TEST UTILITIES =============
/**
 * Creates a mock Express application with predefined routes for testing.
 * Automatically includes JSON parsing and authentication middleware.
 * 
 * @param {Object} routes - Object mapping paths to {method, handler} objects
 * @returns {Object} Configured Express app instance
 */
const createMockApp = (routes) => {
	const express = require('express');
	const app = express();
	app.use(express.json());
	app.use(mockAuthMiddleware);
	Object.keys(routes).forEach(path => {
		const { method, handler } = routes[path];
		app[method](path, handler);
	});
	return app;
};



module.exports = {
	// Core utilities
	COMMON_IDS, mockUser, mockAuthMiddleware, createMockApp,
	// Data generators
	createBaseData, createVariation, createTrimmedData, createMissingFieldData, createListResponse, createMockResponse,
	// Test data and mocks
	testData, mockResponses, errorScenarios, edgeCases,
	// Setup and teardown
	setupMocks, teardownMocks, cleanupTests,
	// Assertion helpers
	expectSuccess, expectCreated, expectError, expectBadRequest, expectNotFound, expectServerError, expectUnauthorized, expectForbidden, expectUpdated, expectDeleted,
	// Service mocking
	mockServiceSuccess, mockServiceError,
	// Test generators
	generateMissingFieldTests, generateEdgeCaseTests, createMissingFieldTest, createTrimTest, createEdgeCaseTest,
	// Error messages
	errorMessages
};