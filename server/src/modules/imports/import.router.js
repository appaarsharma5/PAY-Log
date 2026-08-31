'use strict';

import express from 'express';
import multer from 'multer';
import { importTransactionsHandler } from './import.controller.js';

const router = express.Router();

// Memory storage — file never touches disk
// Buffer passed directly to parser
const upload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: 5 * 1024 * 1024, // 5MB max — SBI statements are tiny
  },
  fileFilter(_req, file, cb) {
    // Only allow xlsx
    const allowed = [
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      'application/octet-stream', // some browsers send this for xlsx
    ];
    const ext = file.originalname.toLowerCase().endsWith('.xlsx');

    if (!ext && !allowed.includes(file.mimetype)) {
      return cb(new Error('Only .xlsx files are allowed'));
    }
    cb(null, true);
  },
});

// POST /api/imports/transactions
router.post(
  '/transactions',
  upload.single('file'),   // field name must be "file" in form-data
  importTransactionsHandler,
);

export default router;