const HTTP_STATUS = {
	OK: 200,
	CREATED: 201,
	BAD_REQUEST: 400,
	UNAUTHORIZED: 401,
	FORBIDDEN: 403,
	NOT_FOUND: 404,
	TOO_MANY_REQUESTS: 429,
	INTERNAL_SERVER_ERROR: 500
};

const TOKEN_EXPIRY = {
	REFRESH_TOKEN_EXPIRY: 1000 * 60 * 60 * 24 * 3, // 3 days
	PASSWORD_RESET: 60 * 60 * 1000, // 1 hour
	EMAIL_VERIFICATION: 24 * 60 * 60 * 1000, // 24 hours
	ACCOUNT_ACTIVATION: 7 * 24 * 60 * 60 * 1000 // 7 days
};

const RATE_LIMIT = {
	WINDOW_MS: 15 * 60 * 1000, // 15 minutes
	MAX_REQUESTS: 300 // requests per window
};

const ERROR_MESSAGES = {
	SERVER_ERROR: 'Server error',
	PROJECT_DATA_INCOMPLETE: 'Error getting project name',
	ALL_FIELDS_REQUIRED: 'All fields required',
	INVALID_CREDENTIALS: 'Invalid Credentials',
	FILE_NOT_FOUND: 'File not found',
	INVALID_FILE_TYPE: 'File type not allowed. Supported formats: images, documents, videos, audio',
	FILE_PENDING: 'File upload is pending',
	INVALID_FILE_SIZE: 'File size must be greater than 0',
	MISSING_FILE_DATA: 'File data is required',
	FMS_FILE_NOT_FOUND: (fileName) => `File ${fileName} not found`,
	FMS_FILE_KEY_NOT_FOUND: (key) => `File with key ${key} not found`,
	FMS_INVALID_FILE_TYPE: (fileName) => `File ${fileName} type not allowed. Supported formats: images, documents, videos, audio, zip`,
	FMS_FILE_TOO_LARGE: (fileName, maxSizeMB) => `File ${fileName} size exceeds maximum limit of ${maxSizeMB}MB`,
	FMS_FILE_PENDING: (fileName) => `File ${fileName} upload is pending`,
	FMS_INVALID_FILE_SIZE: (fileName) => `File ${fileName} size must be greater than 0`,
	FMS_MISSING_FILE_DATA: (fileName) => `File ${fileName} data is required`,
	TIMESHEET_DATE_RANGE_REQUIRED: 'fromDate and toDate are required',
	TIMESHEET_NO_DATA_FOUND: 'No timesheet data found for the specified criteria',
	TIMESHEET_TYPE_REQUIRED: (supportedTypes) => `Type parameter is required. Supported types: ${supportedTypes}`,
	PROJECT_ID_REQUIRED: 'project_id is required',
	NAME_CATEGORY_REQUIRED: 'Name and category are required',
	COMMENT_REQUIRED: 'Comment is required',
	LABEL_NAME_REQUIRED: 'Label name is required',
	LABEL_NOT_FOUND: 'Label not found',
	WORKSPACE_ID_REQUIRED: 'workspace_id is required',
	DATABASE_ERROR: 'Database operation failed',
	VALIDATION_ERROR: 'Validation failed',
	OPERATION_FAILED: 'Operation failed',
	RESOURCE_NOT_FOUND: 'Resource not found',
	ACCESS_DENIED: 'Access denied',
	TOKEN_VERIFICATION_FAILED: 'Token verification failed',
	EMAIL_SEND_FAILED: 'Failed to send email',
	FILE_OPERATION_FAILED: 'File operation failed',
	AZURE_STORAGE_ERROR: 'Azure storage operation failed',
	USER_LOOKUP_FAILED: 'Error finding user by email',
	LOGIN_FAILED: 'Login error',
	TOKEN_REFRESH_FAILED: 'Refresh access token error',
	INVALID_TOKEN_FORMAT: 'Invalid token format - wrong parts count',
	MISSING_TOKEN_PARTS: 'Missing tokenId or token',
	TOKEN_NOT_FOUND_DB: 'Token not found in database',
	TOKEN_HASH_MISMATCH: 'bcrypt hash mismatch for token',
	TOKEN_VERIFICATION_EXCEPTION: 'Token verification exception',
	RESET_PASSWORD_FAILED: 'Reset password error',
	FORGOT_PASSWORD_FAILED: 'Forgot password error',
	TENANT_LOOKUP_FAILED: 'Error looking up tenant',
	SSO_LOGIN_FAILED: 'SSO login error',
	EXCEL_GENERATION_FAILED: 'Error generating Excel file',
	UPLOAD_URL_GENERATION_FAILED: 'Failed to generate upload URL',
	ACCESS_URL_GENERATION_FAILED: 'Failed to generate access URL',
	BLOB_DELETE_FAILED: 'Failed to delete blob',
	EMAIL_SEND_ERROR: 'Error occurred while sending email',
	JWT_VERIFICATION_ERROR: 'JWT verification failed',
	MICROSOFT_TOKEN_VALIDATION_ERROR: 'Microsoft token validation failed',
	FILE_CLEANUP_ERROR: 'Error deleting old files',
	ROLE_NOT_FOUND: 'Role not found',
	INVALID_ROLE_NAME: 'Invalid role name',
	USER_ALREADY_EXISTS: 'A user with this email already exists',
	USER_NOT_FOUND: 'User not found',
	SPACE_NOT_FOUND: 'Space not found',
	PROJECT_NOT_FOUND: 'Project not found',
	USER_NOT_ACTIVE: 'User not active',
	INVALID_REFRESH_TOKEN: 'Invalid or expired refresh token',
	USER_NOT_FOUND_OR_INACTIVE: 'User not found or inactive',
	TOKEN_REFRESHED_SUCCESS: 'Token refreshed successfully',
	PASSWORD_UPDATE_FAILED: 'Failed to update password. Please try again later',
	REFRESH_TOKEN_REQUIRED: 'Refresh token required',
	EMAIL_AND_PASSWORD_REQUIRED: 'Email and password required',
	INVALID_TYPE: (type, supportedTypes) => `Invalid type: ${type}. Supported types: ${supportedTypes}`,
	TICKET_HISTORY_MESSAGE: (userName, changes) => `${userName} updated ${changes.length > 0 ? changes.join(', ') : 'ticket'}`,
	COMMENT_HISTORY_MESSAGE: (userName, comment) => `${userName} added a comment: "${comment || ''}"`,
	EMAIL_SEND_FAILED_DETAILED: (errorMessage) => `Failed to send email: ${errorMessage || 'Unknown error'}`,
	INVALID_CATEGORY: 'Invalid category. Must be type, priority, status, or labels',
	INVALID_PREFIX_FORMAT: 'Prefix must be 2-5 alphanumeric characters only',
	COLOUR_REQUIRED_FOR_LABELS: 'Colour is required for labels',
	WORKLOG_NOT_FOUND: 'Work log not found',
	TICKET_NOT_FOUND: 'Ticket not found',
	INVALID_TICKET_NUMBER_FORMAT: 'Invalid ticket number format',
	INVALID_TICKET_NUMBER: 'Invalid ticket number',
	ATTACHMENT_PROCESSING_ERROR: 'Error processing attachments',
	ATTACHMENT_SOFT_DELETE_ERROR: 'Error soft deleting attachments',
	ATTACHMENT_CHANGES_ERROR: 'Error handling attachment changes',
	ATTACHMENT_URL_GENERATION_FAILED: (key) => `Failed to get URL for attachment ${key}`,
	FAILED_TO_FETCH_INVITER: 'Failed to fetch inviter for welcome email',
	FAILED_TO_SEND_WELCOME_EMAIL: 'Failed to send email',
	EMAIL_SENT_SUCCESSFULLY: 'Email sent successfully',
	DATA_CREATED_SUCCESS: 'Data created successfully',
	ATTACHMENT_URLS_REFRESHED: 'Attachment URLs refreshed successfully',
	TICKET_PREFIX_ALREADY_EXISTS: 'Ticket prefix already exists. Please choose a different prefix.',
	USER_ALREADY_DELETED: 'User already deleted',
	STATUS_ORDER_ARRAY_REQUIRED: 'status_order array is required',
	BULK_CATEGORY_TASK_IDS_REQUIRED: 'Category and task_ids array are required',
	INVALID_BULK_CATEGORY: (cat, validCategories) => `Invalid category: ${cat}. Valid categories: ${validCategories}`,
	DELETE_CANNOT_COMBINE: 'Delete action cannot be combined with other categories',
	STATUS_ID_REQUIRED_FOR_CHANGE_STATUS: 'status_id is required for change_status category',
	ASSIGNEE_REQUIRED_FOR_ASSIGN: 'assignee array is required for assign category',
	DUE_DATE_REQUIRED_FOR_CHANGE_DUE_DATE: 'due_date is required for change_due_date category',
	COMMENT_REQUIRED_FOR_ADD_COMMENT: 'comment is required for add_comment category',
	USER_ROLE_BULK_ACTION_RESTRICTED: (unauthorizedActions) => `User role can only perform: Change Status, Add Comments, and Assign Task. Unauthorized actions: ${unauthorizedActions}`,
	INVALID_RELATIONSHIP_TYPE: 'Invalid relationship type',
	SOME_TICKETS_NOT_FOUND: 'Some tickets not found in the specified project',
	TICKET_SELF_LINK_ERROR: 'A ticket cannot be linked to itself',
	RELATIONSHIP_ALREADY_EXISTS: 'One or more relationships already exist between these tickets',
	SEARCH_TERM_REQUIRED: 'Search term is required',
	RELATIONSHIP_NOT_FOUND: 'Relationship not found'
};

const EMAIL_SUBJECTS = {
	WELCOME: 'Welcome to PMPI! Your account has been created',
	FORGOT_PASSWORD: 'PMPI Password Reset Request'
};

const SUCCESS_MESSAGES = {
	LOGIN_SUCCESSFUL: 'Login successful',
	DATA_FETCHED_SUCCESSFULLY: 'Data fetched successfully',
	DATA_CREATED_SUCCESSFULLY: 'Data created successfully',
	DATA_UPDATED_SUCCESSFULLY: 'Data updated successfully',
	DATA_DELETED_SUCCESSFULLY: 'Data deleted successfully',
	PRESIGNED_OBJECT_SUCCESS: 'Presigned URL generated successfully',
	FILE_UPDATED_SUCCESS: 'File updated successfully',
	FILE_FETCHED_SUCCESS: 'File details fetched successfully',
	ACCESS_URL_GENERATED_SUCCESS: 'Access URL generated successfully',
	FILE_DELETED_SUCCESS: 'File deleted successfully',
	TIMESHEET_DATA_FETCHED: 'Timesheet data fetched successfully',
	NO_SOFT_DELETED_FILES: 'No soft-deleted files to cleanup',
	FILES_FOUND_FOR_CLEANUP: (count) => `Found ${count} soft-deleted files to cleanup`,
	FILES_DELETED_SUCCESS: (count) => `Deleted ${count} soft-deleted files`,
	SPACE_UPDATED_SUCCESS: 'Space updated successfully',
	SPACE_DELETED_SUCCESS: 'Space deleted successfully',
	PROJECT_DELETED_SUCCESS: 'Project deleted successfully',
	USER_DELETED_SUCCESS: 'User deleted successfully',
	CRON_JOB_STARTED: 'Starting scheduled file cleanup job',
	SERVER_RUNNING: (port) => `Server is running on port ${port}`,
	TICKET_UPDATED_SUCCESS: 'Ticket updated successfully',
	TICKET_DELETED_SUCCESS: 'Ticket deleted successfully',
	DROPDOWN_UPDATED_SUCCESS: 'Dropdown updated successfully',
	DROPDOWN_DELETED_SUCCESS: 'Dropdown deleted successfully',
	COMMENT_DELETED_SUCCESS: 'Comment deleted successfully',
	COMMENT_UPDATED_SUCCESS: 'Comment updated successfully',
	WORKLOG_UPDATED_SUCCESS: 'Work log updated successfully',
	WORKLOG_DELETED_SUCCESS: 'Work log deleted successfully',
	PREFIXES_FETCHED_SUCCESS: 'Existing prefixes fetched successfully',
	STATUS_ORDER_UPDATED_SUCCESS: 'Status order updated successfully',
	BULK_OPERATIONS_COMPLETED: 'Bulk operations completed',
	BULK_OPERATIONS_WITH_WARNINGS: (invalidCategories) => `Bulk operations completed with warnings. Invalid categories ignored: ${invalidCategories}`
};

const TICKET_ATTRIBUTE_TYPES = {
	TYPE: 'type',
	PRIORITY: 'priority',
	STATUS: 'status',
	LABELS: 'labels',
	RELATIONSHIP_TYPE: 'relationship_type'
};

const AZURE_STORAGE = {
	PRESIGNED_URL_EXPIRY: 60 * 60, // 1 hour in seconds
	MAX_FILE_SIZE: 20 * 1024 * 1024, // 20MB
	ALLOWED_EXTENSIONS: {
		IMAGES: ['.jpg', '.jpeg', '.png', '.gif', '.bmp', '.webp'],
		DOCUMENTS: ['.pdf', '.doc', '.docx', '.xls', '.xlsx', '.txt', '.ppt', '.pptx'],
		VIDEOS: ['.mp4', '.avi', '.mov', '.wmv', '.flv', '.webm', '.mkv'],
		AUDIO: ['.mp3', '.wav', '.flac', '.aac', '.ogg', '.wma'],
		ARCHIVES: ['.zip']
	},
	getAllowedExtensions: function() {
		return [...this.ALLOWED_EXTENSIONS.IMAGES, ...this.ALLOWED_EXTENSIONS.DOCUMENTS, 
			...this.ALLOWED_EXTENSIONS.VIDEOS, ...this.ALLOWED_EXTENSIONS.AUDIO, 
			...this.ALLOWED_EXTENSIONS.ARCHIVES];
	},
	CONTAINER_ACCESS: {
		PUBLIC: 'blob',
		PRIVATE: 'container'
	}
};

const FILE_ACL = {
	PUBLIC: 'public',
	PRIVATE: 'private'
};

const EMAIL_STATUS = {
	SUCCESS: 'Succeeded'
};

const TOKEN_TYPES = {
	PASSWORD_RESET: 'password_reset',
	EMAIL_VERIFICATION: 'email_verification',
	ACCOUNT_ACTIVATION: 'account_activation'
};

const PASSWORD_CONSTANTS = {
	MIN_LENGTH: 8,
	MAX_LENGTH: 128,
	GENERATED_LENGTH: 12, // Length for auto-generated passwords
	RATE_LIMIT_WINDOW: (() => {
		const parsed = parseInt(process.env.AUTH_RATE_LIMIT_WINDOW_MS, 10);
		return Math.max(1000, isNaN(parsed) ? 15 * 60 * 1000 : parsed); // Min: 1 second, Default: 15 minutes
	})(),
	RATE_LIMIT_MAX_REQUESTS: (() => {
		const parsed = parseInt(process.env.AUTH_RATE_LIMIT_MAX_REQUESTS, 10);
		return Math.max(1, isNaN(parsed) ? 2 : parsed); // Min: 1 request, Default: 2 requests per window
	})()
};

const AUTH_ERROR_MESSAGES = {
	EMAIL_REQUIRED: 'Email is required',
	PASSWORD_INVALID: 'Password must be between 7 and 128 characters long.',
	FORGOT_PASSWORD_SUCCESS: 'If the email exists, a reset link has been sent.',
	RESET_PASSWORD_SUCCESS: 'Password reset successfully',
	USER_NOT_FOUND: 'User not found',
	USER_NOT_ACTIVE: 'User account is not active',
	INVALID_TOKEN: 'Invalid or expired token',
	SSO_FIELDS_REQUIRED: 'Email, name, tenant_id, id_token, and access_token are required',
	SSO_TOKEN_VALIDATION_FAILED: 'Token validation failed',
	TENANT_NOT_FOUND: 'Tenant not found',
	SSO_LOGIN_SUCCESS: 'SSO login successful',
	DOMAIN_NAME_REQUIRED: 'Domain name is required',
	TENANT_FOUND_SUCCESS: 'Tenant found successfully',
	AUTHENTICATION_FAILED: 'Authentication failed',
	SYSTEM_ERROR: 'A system error occurred. Please try again later.',
	TOKEN_VALIDATION_FAILED: 'Token validation failed',
	NO_USER_FOUND_GENERIC: 'No user found, but sending generic success',
	EMAIL_SENT_SUCCESS: 'Email sent successfully',
	DEFAULT_ROLE_NOT_FOUND: 'Default user role not found'
};

const TIMESHEET_CONSTANTS = {
	ALL_FILTER: 'all',
	DROPDOWN_TYPES: {
		USERS: 'users'
	},
	getSupportedDropdownTypes: () => Object.values(TIMESHEET_CONSTANTS.DROPDOWN_TYPES).join(', ')
};

const FILE_STATUS = {
	PENDING: 'pending',
	SUCCESS: 'success',
	FAILED: 'failed',
	SOFT_DELETE: 'soft_delete'
};


const CLEANUP_CONFIG = {
	FILE_CLEANUP_INTERVAL_MINUTES: 24 * 60,  // 24 hours in minutes
	TICKET_CLEANUP_INTERVAL_MINUTES: 15 * 24 * 60  // 15 days in minutes
};

const PERMISSION = {
	READ: 'r',
	WRITE: 'w'
};

const FMS_FILE_CATEGORY = {
	ATTACHMENTS: 'attachments'
};

const USER_STATUS = {
	ACTIVE: 'ACTIVE',
	INACTIVE: 'INACTIVE',
	SOFT_DELETE: 'SOFT-DELETE'
};

const MICROSOFT_GRAPH_API = {
	BASE_URL: 'https://graph.microsoft.com/v1.0',
	ME_ENDPOINT: '/me'
};

const PROJECT_STATUS = {
	ACTIVE: 'ACTIVE',
	INACTIVE: 'INACTIVE'
};

const TICKET_PREFIX = {
	DEFAULT: 'PR',
	VALIDATION_REGEX: /^[A-Z0-9]+$/i,
	MIN_LENGTH: 2,
	MAX_LENGTH: 5
};

const DEFAULT_STATUS_ORDER = {
	NAMES: ['To Do', 'In Progress', 'Blocked', 'Review', 'Closed']
};

const USER_ROLES = {
	ADMIN: 'admin',
	PM: 'pm',
	USER: 'user'
};

const BULK_ACTION_CATEGORIES = {
	CHANGE_STATUS: 'change_status',
	ASSIGN: 'assign',
	CHANGE_DUE_DATE: 'change_due_date',
	DELETE: 'delete',
	ADD_COMMENT: 'add_comment'
};

const TICKET_HISTORY_ACTIONS = {
	CREATED: 'created',
	UPDATED: 'updated',
	DELETED: 'deleted',
	COMMENT_ADDED: 'comment_added',
	COMMENT_UPDATED: 'comment_updated',
	COMMENT_DELETED: 'comment_deleted',
	WORKLOG_ADDED: 'worklog_added',
	WORKLOG_UPDATED: 'worklog_updated',
	WORKLOG_DELETED: 'worklog_deleted',
	BULK_UPDATED: 'bulk_updated',
	BULK_DELETED: 'bulk_deleted',
	BULK_COMMENT_ADDED: 'bulk_comment_added',
	LINK_UPDATED: 'link_updated',
	LINK_DELETED: 'link_deleted',
	SOFT_DELETED: 'SOFT_DELETE'
};

module.exports = { 
	HTTP_STATUS, 
	TOKEN_EXPIRY, 
	RATE_LIMIT, 
	ERROR_MESSAGES, 
	SUCCESS_MESSAGES, 
	EMAIL_SUBJECTS,
	TICKET_ATTRIBUTE_TYPES,
	AZURE_STORAGE,
	FILE_ACL,
	FILE_STATUS,
	PERMISSION,
	FMS_FILE_CATEGORY,
	CLEANUP_CONFIG,
	EMAIL_STATUS,
	TOKEN_TYPES,
	PASSWORD_CONSTANTS,
	AUTH_ERROR_MESSAGES,
	TIMESHEET_CONSTANTS,
	USER_STATUS,
	PROJECT_STATUS,
	MICROSOFT_GRAPH_API,
	TICKET_PREFIX,
	DEFAULT_STATUS_ORDER,
	USER_ROLES,
	BULK_ACTION_CATEGORIES,
	TICKET_HISTORY_ACTIONS
};