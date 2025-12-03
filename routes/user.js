// routes/user.js
const express = require('express');
const router = express.Router();
const controller = require('../src/controllers/userController');

// GET /api/v1/users
router.get('/', controller.list);
router.get('/all', controller.getAllUsers);
router.post('/', controller.create);
router.put('/:user_id', controller.update);
router.delete('/:user_id', controller.deleteUser);

module.exports = router;