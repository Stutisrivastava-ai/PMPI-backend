const express = require('express');
const router = express.Router();
const rolesController = require('../src/controllers/roleController');

// GET /roles?name=admin
router.get('/', rolesController.getRole);

module.exports = router;