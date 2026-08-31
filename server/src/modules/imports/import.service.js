'use strict';

import prisma                from '../../db/client.js';
import { parseSBIStatement } from './parser/sbi.parser.js';
import { ValidationError }   from '../../shared/error.js';

// ── Bank detector ─────────────────────────────────────────────────────────────
// Later: add HDFC, ICICI etc. For now only SBI.
function detectParser(originalFileName) {
  const name = originalFileName.toLowerCase();
  if (name.includes('sbi') || name.includes('yono') || name.includes('accountstatement')) {
    return parseSBIStatement;
  }
  throw new ValidationError(`Unsupported bank file: ${originalFileName}. Only SBI YONO xlsx supported in V1.`);
}

// ── Main entry ────────────────────────────────────────────────────────────────
/**
 * Full pipeline:
 *   buffer → parse → validate → dedup check → bulk insert → log
 *
 * @param {Buffer} fileBuffer
 * @param {string} originalFileName
 * @param {string} accountId
 * @returns {ImportResult}
 */
async function importTransactions(fileBuffer, originalFileName, accountId) {
  // 1. Confirm account exists
  const account = await prisma.account.findUnique({ where: { id: accountId } });
  if (!account) throw new ValidationError(`Account ${accountId} not found`);

  // 2. Parse
  const parser = detectParser(originalFileName);
  const { rows, skipped: parseSkipped } = parser(fileBuffer, accountId);

  if (rows.length === 0) {
    return buildResult(accountId, originalFileName, 0, 0, 0, parseSkipped, []);
  }

  // 3. Dedup — fetch all fingerprints from this account that match incoming set
  const incomingFingerprints = rows.map((r) => r.fingerprint);

  const existing = await prisma.transaction.findMany({
    where: {
      accountId,
      fingerprint: { in: incomingFingerprints },
    },
    select: { fingerprint: true },
  });

  const existingSet = new Set(existing.map((e) => e.fingerprint));

  // 4. Split: new vs duplicate
  const toInsert    = [];
  const failedRows  = [];
  let   duplicates  = 0;

  for (const row of rows) {
    if (existingSet.has(row.fingerprint)) {
      duplicates++;
      continue;
    }

    // 5. Validate each row before insert
    const err = validateRow(row);
    if (err) {
      failedRows.push({ description: row.description, reason: err });
      continue;
    }

    toInsert.push(row);
  }

  // 6. Bulk insert — all or nothing per batch (createMany skips on conflict)
  let inserted = 0;

  if (toInsert.length > 0) {
    // Auto-assign category based on simple rules (pre-AI)
    const categorized = await assignCategories(toInsert);

    const result = await prisma.transaction.createMany({
      data: categorized.map((row) => ({
        accountId:       row.accountId,
        transactionDate: row.transactionDate,
        description:     row.description,
        refNumber:       row.refNumber ?? null,
        amount:          row.amount,
        currency:        row.currency,
        type:            row.type,
        balance:         row.balance ?? null,
        merchantName:    row.merchantName ?? null,
        categoryId:      row.categoryId   ?? null,
        fingerprint:     row.fingerprint,
      })),
      skipDuplicates: true, // safety net — fingerprint is unique in DB
    });

    inserted = result.count;
  }

  // 7. Write import log
  const failed = failedRows.length;
  await logImport(accountId, originalFileName, rows.length, inserted, duplicates, failed + parseSkipped, failedRows);

  return buildResult(accountId, originalFileName, rows.length, inserted, duplicates, failed + parseSkipped, failedRows);
}

// ── Row validator ─────────────────────────────────────────────────────────────
function validateRow(row) {
  if (!row.transactionDate || isNaN(new Date(row.transactionDate).getTime())) {
    return 'Invalid or missing date';
  }
  const amount = parseFloat(row.amount);
  if (isNaN(amount) || amount <= 0) {
    return 'Amount must be a positive number';
  }
  if (!['DEBIT', 'CREDIT'].includes(row.type)) {
    return `Invalid type: ${row.type}`;
  }
  if (!row.description || row.description.trim().length === 0) {
    return 'Missing description';
  }
  if (!row.fingerprint || row.fingerprint.length !== 64) {
    return 'Invalid fingerprint';
  }
  return null; // valid
}

// ── Simple rule-based categorizer ────────────────────────────────────────────
// No AI yet. Keyword match against merchant + description.
// Returns rows with categoryId populated where match found.
async function assignCategories(rows) {
  // Load all categories once
  const categories = await prisma.category.findMany();
  const catMap = Object.fromEntries(categories.map((c) => [c.name, c.id]));

  const RULES = [
    // pattern against merchantName or description (lowercased)
    { match: /interest/i,                           cat: 'Interest'       },
    { match: /ach mandate|achdr|ach indiane/i,      cat: 'EMI'            },
    { match: /atm withdrawal|atmcard/i,             cat: 'ATM Withdrawal' },
    { match: /blinkit|grofers|bigbasket/i,          cat: 'Groceries'      },
    { match: /amazon|flipkart|meesho|myntra/i,      cat: 'Shopping'       },
    { match: /swiggy|zomato|dunzo/i,                cat: 'Food & Dining'  },
    { match: /netflix|spotify|hotstar|notion|prime/i, cat: 'Subscriptions'},
    { match: /uber|ola|rapido|irctc|railway/i,      cat: 'Transport'      },
    { match: /electricity|pseb|bescom|tpddl/i,      cat: 'Utilities'      },
    { match: /ekart|delhivery|shiprocket/i,         cat: 'Shopping'       },
    // credit-side
    { match: /salary|payroll/i,                     cat: 'Salary'         },
    { match: /refund/i,                             cat: 'Refund'         },
    // generic transfer — catch-all for person-to-person UPI
    { match: /upi\/(cr|dr)/i,                       cat: 'Transfer'       },
  ];

  return rows.map((row) => {
    const haystack = `${row.merchantName ?? ''} ${row.description}`.toLowerCase();
    let categoryId = null;

    for (const rule of RULES) {
      if (rule.match.test(haystack)) {
        categoryId = catMap[rule.cat] ?? null;
        break;
      }
    }

    return { ...row, categoryId };
  });
}

// ── Import log writer ─────────────────────────────────────────────────────────
async function logImport(accountId, fileName, totalRows, inserted, duplicates, failed, errors) {
  await prisma.importLog.create({
    data: {
      accountId,
      fileName,
      totalRows,
      inserted,
      duplicates,
      failed,
      errors: errors.length > 0 ? errors : undefined,
    },
  });
}

// ── Result shape ──────────────────────────────────────────────────────────────
function buildResult(accountId, fileName, totalRows, inserted, duplicates, failed, errors) {
  return { accountId, fileName, totalRows, inserted, duplicates, failed, errors };
}

export { importTransactions };