const express = require('express');
const helmet = require('helmet');
const cors = require('cors');
const xss = require('xss-clean');
const dbUtil = require('@wmp-pmpi/pmpi-db');
const { HTTP_STATUS, SUCCESS_MESSAGES } = require('./src/utils/constants');
const { authenticateToken } = require('./src/utils/common');
const { globalRateLimiter } = require('./src/utils/rateLimiter');
const Logger = require('./Logger');
const app = express();
require('dotenv').config();
const logger = Logger.getInstance('app');

const userRoutes = require('./routes/user');
const authRoutes = require('./routes/auth');
const rolesRoutes = require('./routes/roles');
const spaceRoutes = require('./routes/space');
const projectRoutes = require('./routes/project');
const ticketRoutes = require('./routes/ticket');
const timesheetRoutes = require('./routes/timesheet');
const fmsRoutes = require('./routes/fms');
const crons = require('./cron-jobs/cronScheduler');

const PORT = process.env.PORT || 3000;

// Body parsing middleware
app.use(express.json());

// Security Middlewares
app.use(helmet()); // Set security-related HTTP headers
app.use(cors()); // Enable CORS
app.use(xss()); // Prevent XSS attacks

// Global Rate Limiting (per user)
// NOTE: Applied before authentication - rate limits all requests, not just authenticated ones
const globalRateLimit = globalRateLimiter({
	windowMs: (() => {
		const parsed = parseInt(process.env.GLOBAL_RATE_LIMIT_WINDOW_MS, 10);
		return Math.max(1000, isNaN(parsed) ? 15 * 60 * 1000 : parsed); // Min: 1 second, Default: 15 minutes
	})(),
	max: (() => {
		const parsed = parseInt(process.env.GLOBAL_RATE_LIMIT_MAX_REQUESTS, 10);
		return Math.max(1, isNaN(parsed) ? 300 : parsed); // Min: 1 request, Default: 300 requests
	})()
});
app.use(globalRateLimit);

// Routes
app.use('/api/v1/auth', authRoutes);
app.use('/api/v1/users', authenticateToken, userRoutes);
app.use('/api/v1/roles', authenticateToken, rolesRoutes);
app.use('/api/v1/spaces', authenticateToken, spaceRoutes);
app.use('/api/v1/projects', authenticateToken, projectRoutes);
app.use('/api/v1/tickets', authenticateToken, ticketRoutes);
app.use('/api/v1/timesheet', authenticateToken, timesheetRoutes);
app.use('/api/v1/file', fmsRoutes);

app.get('/api/health-check', (req, res) => {
	res.status(HTTP_STATUS.OK).json({ status: 'ok' });
});

dbUtil.getDbInstance().connectDB();

// Start cron jobs
crons();

// Start the server
app.listen(PORT, () => {
	logger.info(`app.js: listen(): ${SUCCESS_MESSAGES.SERVER_RUNNING(PORT)}`);
});