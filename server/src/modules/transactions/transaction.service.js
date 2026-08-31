'use strict';

import * as repo                        from './transaction.repository.js';
import { NotFoundError, ValidationError } from '../../shared/error.js';

async function listTransactions(query) {
  const { accountId, from, to, type, categoryId, merchantName,
          minAmount, maxAmount, sortBy, order } = query;

  if (!accountId) throw new ValidationError('accountId is required');

  const page  = Math.max(1, parseInt(query.page  || '1',  10));
  const limit = Math.min(100, Math.max(1, parseInt(query.limit || '25', 10)));

  return repo.findMany({
    accountId, from, to, type, categoryId, merchantName,
    minAmount: minAmount ? parseFloat(minAmount) : undefined,
    maxAmount: maxAmount ? parseFloat(maxAmount) : undefined,
    sortBy, order, page, limit,
  });
}

async function getTransaction(id) {
  const tx = await repo.findById(id);
  if (!tx) throw new NotFoundError('Transaction');
  return tx;
}

async function deleteTransaction(id) {
  const tx = await repo.findById(id);
  if (!tx) throw new NotFoundError('Transaction');
  await repo.deleteById(id);
}

async function getMonthlySummary(accountId, year) {
  if (!accountId) throw new ValidationError('accountId is required');
  const y = parseInt(year || new Date().getFullYear(), 10);
  return repo.monthlySummary(accountId, y);
}

async function getCategorySummary(accountId, from, to) {
  if (!accountId) throw new ValidationError('accountId is required');
  // default: current month
  const f = from || new Date(new Date().getFullYear(), new Date().getMonth(), 1).toISOString();
  const t = to   || new Date().toISOString();
  return repo.categorySummary(accountId, f, t);
}

export { listTransactions, getTransaction, deleteTransaction, getMonthlySummary, getCategorySummary };