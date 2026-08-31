'use strict';

import prisma from '../../db/client.js';

/**
 * All DB access for transactions lives here.
 * No business logic. No HTTP. Just queries.
 */

async function findMany({ accountId, from, to, type, categoryId, merchantName, minAmount, maxAmount, sortBy, order, page, limit }) {
  const where = buildWhere({ accountId, from, to, type, categoryId, merchantName, minAmount, maxAmount });

  const [data, total] = await Promise.all([
    prisma.transaction.findMany({
      where,
      include: { category: { select: { id: true, name: true, type: true } } },
      orderBy: buildOrderBy(sortBy, order),
      skip:  (page - 1) * limit,
      take:  limit,
    }),
    prisma.transaction.count({ where }),
  ]);

  return { data, total };
}

async function findById(id) {
  return prisma.transaction.findUnique({
    where: { id },
    include: { category: true, account: true },
  });
}

async function deleteById(id) {
  return prisma.transaction.delete({ where: { id } });
}

async function monthlySummary(accountId, year) {
  // Raw SQL — Prisma groupBy doesn't handle date truncation cleanly
  return prisma.$queryRaw`
    SELECT
      TO_CHAR(DATE_TRUNC('month', "transactionDate"), 'YYYY-MM') AS month,
      type,
      SUM(amount)::float                                          AS total,
      COUNT(*)::int                                               AS count
    FROM "Transaction"
    WHERE "accountId" = ${accountId}
      AND EXTRACT(YEAR FROM "transactionDate") = ${year}
    GROUP BY 1, 2
    ORDER BY 1 ASC
  `;
}

async function categorySummary(accountId, from, to) {
  return prisma.$queryRaw`
    SELECT
      c.name        AS category,
      c.type        AS "categoryType",
      SUM(t.amount)::float AS total,
      COUNT(*)::int        AS count
    FROM "Transaction" t
    LEFT JOIN "Category" c ON t."categoryId" = c.id
    WHERE t."accountId" = ${accountId}
      AND t."transactionDate" >= ${new Date(from)}
      AND t."transactionDate" <= ${new Date(to)}
      AND t.type = 'DEBIT'
    GROUP BY c.name, c.type
    ORDER BY total DESC
  `;
}

// ── Helpers ───────────────────────────────────────────────────────────────────

function buildWhere({ accountId, from, to, type, categoryId, merchantName, minAmount, maxAmount }) {
  const where = {};

  if (accountId)    where.accountId = accountId;
  if (type)         where.type      = type;
  if (categoryId)   where.categoryId = categoryId;

  if (from || to) {
    where.transactionDate = {};
    if (from) where.transactionDate.gte = new Date(from);
    if (to)   where.transactionDate.lte = new Date(to);
  }

  if (merchantName) {
    where.merchantName = { contains: merchantName, mode: 'insensitive' };
  }

  if (minAmount || maxAmount) {
    where.amount = {};
    if (minAmount) where.amount.gte = minAmount;
    if (maxAmount) where.amount.lte = maxAmount;
  }

  return where;
}

function buildOrderBy(sortBy, order) {
  const direction = order === 'desc' ? 'desc' : 'asc';
  const allowed   = ['transactionDate', 'amount', 'merchantName', 'createdAt'];
  const field     = allowed.includes(sortBy) ? sortBy : 'transactionDate';
  return { [field]: direction };
}

export { findMany, findById, deleteById, monthlySummary, categorySummary };