const jwt = require('jsonwebtoken');

function signAccessToken(payload) {
	return jwt.sign(payload, process.env.JWT_SECRET, { expiresIn: '30m' });
}

function signRefreshToken(payload) {
	return jwt.sign(payload, process.env.JWT_SECRET, { expiresIn: '30d' });
}

function verifyAccessToken(token) {
	return jwt.verify(token, process.env.JWT_SECRET);
}

module.exports = { signAccessToken, signRefreshToken, verifyAccessToken };
