// Router configuration for timesheet-related endpoints
const express = require('express');
const router = express.Router();
const timesheetController = require('../src/controllers/timesheetController');

// Get timesheet data
router.get('/', timesheetController.getTimesheet);
// Export timesheet data as Excel
router.get('/export', timesheetController.exportTimesheet);
// Get dropdowns for timesheet filters
router.get('/dropdowns', timesheetController.getDropdowns);
router.get('/:user_id', timesheetController.userWorkLogById);

module.exports = router;