// Router configuration for project-related endpoints
const express = require('express');
const router = express.Router();
const projectController = require('../src/controllers/projectController');

// Get projects by space_id
router.get('/', projectController.getProjects);
// Get dropdown data for project forms
router.get('/dropdowns', projectController.getDropdowns);
// Get existing ticket prefixes
router.get('/existing-prefixes', projectController.getExistingPrefixes);
// Update project status order
router.put('/status-order/:project_id', projectController.updateStatusOrder);
// Create a new project
router.post('/', projectController.create);
// Update a project
router.put('/:project_id', projectController.updateProject);
// Delete a project
router.delete('/:project_id', projectController.deleteProject);

module.exports = router;