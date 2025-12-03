// Router configuration for space-related endpoints
const express = require('express');
const router = express.Router();
const spaceController = require('../src/controllers/spaceController');

// Get all spaces
router.get('/', spaceController.getSpaces);
// Get widget data (total spaces and users)
router.get('/widgets', spaceController.getWidgets);
// Create a new space
router.post('/', spaceController.create);
// Update an existing space by ID
router.put('/:space_id', spaceController.updateSpace);
// Delete a space by ID
router.delete('/:space_id', spaceController.deleteSpace);

module.exports = router;