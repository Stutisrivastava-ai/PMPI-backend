// File Management System (FMS) routes for Azure Blob Storage operations
const express = require('express');
const { createPresignedPost, updateFileAfterUpload, fetchFile, deleteFile, getAccessUrlByKey } = require('../src/controllers/fmsController');
const { authenticateToken } = require('../src/utils/common');

const router = express.Router();

// File upload workflow
router.post('/pre/upload', authenticateToken, createPresignedPost); // Step 1: Get upload URL
router.post('/post/upload', authenticateToken, updateFileAfterUpload); // Step 2: Confirm upload

// File access and management
router.get('/:fileId', authenticateToken, fetchFile); // Get file metadata by ID
router.delete('/:key', authenticateToken, deleteFile); // Permanently delete file
router.get('/url/:key', authenticateToken, getAccessUrlByKey); // Generate temporary access URL

module.exports = router;