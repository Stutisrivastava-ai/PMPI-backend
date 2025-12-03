const express = require('express');
const router = express.Router();
const controller = require('../src/controllers/authController');
const { rateLimiter } = require('../src/utils/rateLimiter');
const { PASSWORD_CONSTANTS } = require('../src/utils/constants');

// Rate limiter specifically for password-related routes to prevent abuse
const passwordLimiter = rateLimiter({
	windowMs: PASSWORD_CONSTANTS.RATE_LIMIT_WINDOW,
	max: PASSWORD_CONSTANTS.RATE_LIMIT_MAX_REQUESTS
});

router.post('/login', controller.login);
router.post('/login/sso', controller.ssoLogin);
router.post('/refresh', controller.refreshToken);
router.post('/forgot-password', passwordLimiter, controller.forgotPassword);
// NOTE: Rate limiter removed from reset-password endpoint because:
// 1. Rate limiting is already applied to forgot-password (prerequisite step)
// 2. Reset-password can only be accessed after forgot-password with valid token
// 3. Reset tokens are time-limited (1 hour) and single-use, providing inherent protection
router.post('/reset-password', controller.resetPassword);
router.get('/tenant/:domain_name', controller.getTenantByDomain);

module.exports = router;
