'use strict';

import express from 'express';
import * as ctrl from './transaction.controller.js';

const router = express.Router();

// GET /api/transactions?accountId=x&from=2025-04-01&to=2025-04-30&sortBy=amount&order=desc&page=1&limit=25
router.get('/',     ctrl.listTransactions);
router.get('/:id',  ctrl.getTransaction);
router.delete('/:id', ctrl.deleteTransaction);

// Analytics (lives here for now, move to /analytics module in phase 5)
router.get('/analytics/monthly',    ctrl.getMonthlySummary);
router.get('/analytics/categories', ctrl.getCategorySummary);

export default router;