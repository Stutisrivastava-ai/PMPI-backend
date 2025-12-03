// Router configuration for ticket-related endpoints
const express = require('express');
const router = express.Router();
const ticketController = require('../src/controllers/ticketController');

// Dropdown and form data endpoints
router.get('/dropdowns', ticketController.getDropdowns); // Get type/priority/status options
router.get('/projectDropdowns', ticketController.getProjectDropdowns); // Project-specific dropdowns
router.get('/id-by-number/:ticket_number', ticketController.getTicketIdByNumber); // Get ticket ID from formatted number

// Core ticket CRUD operations
router.get('/search/:project_id', ticketController.searchTickets); // Search tickets by title/number
router.get('/:project_id', ticketController.getTickets); // List tickets with filters/pagination
router.post('/', ticketController.create); // Create new ticket
router.put('/:ticket_id', ticketController.updateTicket); // Update ticket fields
router.delete('/:ticket_id', ticketController.deleteTicket); // Delete ticket
router.get('/details/:ticket_id', ticketController.getTicketById); // Get full ticket details
router.get('/subtasks/:ticket_id', ticketController.getSubTasks); // Get sub tasks for ticket

// Dropdown management (project-specific options)
router.post('/dropdowns/:dropdown_id?', ticketController.upsertDropdown); // Create/update dropdown options
router.delete('/dropdowns/:dropdown_id', ticketController.deleteDropdown); // Remove custom dropdown

// Comment system
router.get('/:ticket_id/comments', ticketController.getComments); // List ticket comments
router.post('/:ticket_id/comments', ticketController.createComment); // Add comment with attachments
router.put('/comments/:comment_id', ticketController.updateComment); // Edit comment
router.delete('/comments/:comment_id', ticketController.deleteComment); // Remove comment

// Time tracking and work logs
router.get('/:ticket_id/summary', ticketController.getTicketSummary); // Time summary with metrics
router.post('/:ticket_id/worklogs', ticketController.createWorkLog); // Log time spent
router.put('/worklogs/:worklog_id', ticketController.updateWorkLog); // Edit work log
router.delete('/worklogs/:worklog_id', ticketController.deleteWorkLog); // Remove work log

// Audit trail
router.get('/:ticket_id/history', ticketController.getTicketHistory); // Get change history

//Bulk operations
router.put('/bulk-actions/:project_id', ticketController.bulkUpdateTickets); // Bulk update tickets

// Ticket relationships
router.post('/link-tickets/:project_id', ticketController.linkTickets); // Link tickets with relationships
router.put('/link-tickets/:relationship_id', ticketController.updateTicketLink); // Update ticket relationship
router.delete('/link-tickets/:relationship_id', ticketController.deleteTicketLink); // Delete ticket relationship

module.exports = router;