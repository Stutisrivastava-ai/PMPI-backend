# pmpi-api

## Overview
This repository contains the REST API services for the Project Management Tool (PMPI).
It acts as the backend layer, handling:
- Authentication and authorization
- Workspace (organization) management
- User management
- Space management
- Project, task, and issue tracking operations
- Audit logging

 ## Service Dependencies
+ NPM Module:
  - @wmp-pmpi/pmpi-db — Database models and schema (private package)
  - express — HTTP framework
  - sequelize — ORM (used via @wmp-pmpi/pmpi-db)
  - jsonwebtoken — Access/Refresh token handling
  - bcrypt — Password hashing
  - cors, helmet — Security middleware
 
 ## Environment Variables

### Database Configuration
```
DB_HOST=
DB_PORT=
DB_NAME=
DB_USERNAME=
DB_PASSWORD=
DB_DIALECT=
DB_LOGGING=
```

### Application Configuration
```
PORT=
JWT_SECRET=
```

### Rate Limiting Configuration
```
GLOBAL_RATE_LIMIT_WINDOW_MS=
GLOBAL_RATE_LIMIT_MAX_REQUESTS=
AUTH_RATE_LIMIT_WINDOW_MS=
AUTH_RATE_LIMIT_MAX_REQUESTS=
```

### Azure Storage Configuration
```
PRIVATE_STORAGE_ACCOUNT_NAME=
PRIVATE_STORAGE_ACCOUNT_KEY=
PUBLIC_STORAGE_ACCOUNT_NAME=
PUBLIC_STORAGE_ACCOUNT_KEY=
AZURE_REGION=
```

### Container Access Control
```
PRIVATE_ACL_SET=
ATTACHMENTS_AZURE_CONTAINER_NAME=
```

### Email Service Configuration
```
PMPI_LOGIN_URL=
FRONTEND_URL=
ACS_SENDER_EMAIL=
ACS_EMAIL_CONNECTION_STRING=
```

## Testing

### Test Configuration
The project uses Jest as the testing framework with the following setup:

- **Test Framework**: Jest with Node.js environment
- **Test Files**: Located in `/tests` directory
- **Helper Utilities**: Centralized in `/tests/helpers.js`

### Prerequisites for Testing
1. Install dependencies: `npm install`
2. Set up environment variables in `.env` file (same as main app)

### Running Tests

```bash
# Run all tests
npm test

# Run tests in watch mode
npm run test:watch

# Run tests with coverage report
npm run test:coverage

# Run specific test file
npm test -- auth.test.js

# Run tests matching pattern
npm test -- --testNamePattern="should create user"

# Run tests in verbose mode
npm test -- --verbose
```

### Test Structure

#### Available Test Suites
- `auth.test.js` - Authentication and authorization tests
- `user.test.js` - User management operations
- `space.test.js` - Space management functionality
- `project.test.js` - Project operations
- `ticket.test.js` - Ticket/task management
- `fms.test.js` - File management system
- `roles.test.js` - Role management
- `timesheet.test.js` - Timesheet functionality

#### Test Categories
Each test suite includes:
- **Unit Tests**: Individual function/method testing
- **Integration Tests**: API endpoint testing
- **Edge Cases**: Boundary conditions and error scenarios
- **Security Tests**: Input validation and injection prevention

### Test Helper Utilities
The `/tests/helpers.js` file provides:
- **Mock Data Generators**: Consistent test data creation
- **Assertion Helpers**: Standardized response validation
- **Error Scenarios**: Predefined error conditions
- **Authentication Mocks**: Bypassed auth for testing

### Environment Variables for Testing
Tests use the same environment variables as the main application.


## Verify Application on Server Running Status
+ There is an endpoint of API: /health-check: it shows app health.