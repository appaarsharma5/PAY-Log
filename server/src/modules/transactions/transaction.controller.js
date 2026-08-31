'use strict';

import * as svc              from './transaction.service.js';
import { validateListQuery } from './transaction.schema.js';
import { ok, paginated }    from '../../shared/response.js';

async function listTransactions(req, res) {
  const query  = validateListQuery(req.query);
  const result = await svc.listTransactions(query);
  paginated(res, {
    data:  result.data,
    total: result.total,
    page:  parseInt(req.query.page  || '1',  10),
    limit: parseInt(req.query.limit || '25', 10),
  });
}

async function getTransaction(req, res) {
  const tx = await svc.getTransaction(req.params.id);
  ok(res, tx);
}

async function deleteTransaction(req, res) {
  await svc.deleteTransaction(req.params.id);
  ok(res, { deleted: true });
}

async function getMonthlySummary(req, res) {
  const data = await svc.getMonthlySummary(req.query.accountId, req.query.year);
  ok(res, data);
}

async function getCategorySummary(req, res) {
  const data = await svc.getCategorySummary(req.query.accountId, req.query.from, req.query.to);
  ok(res, data);
}

export { listTransactions, getTransaction, deleteTransaction, getMonthlySummary, getCategorySummary };