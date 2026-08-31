'use strict';

import { importTransactions } from './import.service.js';
import { ok }                 from '../../shared/response.js';
import { ValidationError }    from '../../shared/error.js';

/**
 * POST /api/imports/transactions
 *
 * Body (multipart/form-data):
 *   file      → xlsx file
 *   accountId → string
 */
async function importTransactionsHandler(req, res) {
  // multer puts file on req.file
  if (!req.file) {
    throw new ValidationError('No file uploaded');
  }

  const { accountId } = req.body;

  if (!accountId) {
    throw new ValidationError('accountId is required in request body');
  }

  // req.file.buffer → because we use memoryStorage in multer
  const result = await importTransactions(
    req.file.buffer,
    req.file.originalname,
    accountId,
  );

  ok(res, result);
}

export { importTransactionsHandler };