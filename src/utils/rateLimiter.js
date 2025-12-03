const { verifyAccessToken } = require('./jwt');
const Logger = require('../../Logger');
const logger = Logger.getInstance('rateLimiter');

// In-memory stores for tracking requests
const successStore = new Map();

// Store interval references for cleanup
const intervals = [];

// ⚠️  SCALING WARNING: Using in-memory Map storage limits rate limiting to single server instance.
// Rate limiting will NOT work across multiple instances/load balancers/Docker containers.
// For horizontal scaling, Redis implementation is required.
// Current architecture decision: Single instance deployment, no Redis integration planned.

/**
 * Extract user ID from JWT token in Authorization header
 * @param {Object} req - Express request object
 * @returns {string|null} User ID or null if not found
 */
function getUserIdFromToken(req) {
	try {
		const authHeader = req.headers['authorization'];
		if (!authHeader) return null;
    
		const token = authHeader && authHeader.split(' ')[1];
		if (!token) return null;
    
		const decoded = verifyAccessToken(token);
		return decoded?.userId || decoded?.sub || null;
	} catch (error) {
		// Log JWT verification errors for monitoring and debugging
		logger.error('rateLimiter.js: getUserIdFromToken() error: ', error);
		return null;
	}
}

/**
 * Auth rate limiter for password-related endpoints (forgot/reset password)
 * Uses email-based tracking to handle shared IP scenarios
 * 
 * @param {Object} options
 * @param {number} options.windowMs - Time window in milliseconds
 * @param {number} options.max - Max allowed successful requests per window
 * @returns {Function} Express middleware
 */
function rateLimiter({ windowMs, max }) {
	// Reset success count every `windowMs`
	const interval = setInterval(() => {
		successStore.clear();
	}, windowMs);
  
	// Store interval reference for cleanup
	intervals.push(interval);

	return (req, res, next) => {
		// Extract email from request body (for forgot-password) with type safety
		let email = null;
		if (req.body?.email && typeof req.body.email === 'string') {
			email = req.body.email.toLowerCase().trim();
		}
    
		// Always include route for route-specific rate limiting
		const route = `${req.baseUrl}${req.path}`;
		const identifier = email ? `${email}:${route}` : `${req.ip}:${route}`;
		const key = `auth:${identifier}`;
    
		// Atomic read and increment to prevent race conditions
		const currentCount = successStore.get(key) || 0;
		const newCount = currentCount + 1;
    
		if (currentCount >= max) {
			return res.status(429).json({
				status: false,
				error: 'Too many requests. Please try again later.'
			});
		}

		// Pre-increment counter to prevent race conditions
		successStore.set(key, newCount);

		// Track only successful responses - decrement on failure
		res.once('finish', () => {
			if (res.statusCode < 200 || res.statusCode >= 300) {
				// Decrement counter for failed requests
				const count = successStore.get(key) || 0;
				if (count > 0) {
					successStore.set(key, count - 1);
				}
			}
		});

		next();
	};
}

/**
 * Global rate limiter for authenticated endpoints only
 * Skips rate limiting for unauthenticated requests
 * 
 * @param {Object} options
 * @param {number} options.windowMs - Time window in milliseconds
 * @param {number} options.max - Max allowed requests per window
 * @returns {Function} Express middleware
 */
function globalRateLimiter({ windowMs, max }) {
	// In-memory store for global rate limiting
	const globalStore = new Map();
  
	// Reset count every `windowMs`
	const interval = setInterval(() => {
		globalStore.clear();
	}, windowMs);
  
	// Store interval reference for cleanup
	intervals.push(interval);

	return (req, res, next) => {
		// Only apply rate limiting to authenticated requests
		const userId = getUserIdFromToken(req);
    
		// Skip rate limiting for unauthenticated requests (auth endpoints, health check, etc.)
		if (!userId) {
			return next();
		}
    
		const key = `global:${userId}`;
		const count = globalStore.get(key) || 0;

		if (count >= max) {
			return res.status(429).json({
				status: false,
				error: 'Too many requests. Please try again later.'
			});
		}

		// Increment count for all requests
		globalStore.set(key, count + 1);
    
    
		next();
	};
}

// Cleanup function to clear all intervals (prevents memory leaks)
function cleanup() {
	intervals.forEach(interval => clearInterval(interval));
	intervals.length = 0;
	successStore.clear();
}

// Handle process termination gracefully
process.on('SIGTERM', cleanup);
process.on('SIGINT', cleanup);

module.exports = {
	rateLimiter,
	globalRateLimiter,
	cleanup
};
