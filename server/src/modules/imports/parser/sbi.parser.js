'use strict';

import XLSX from 'xlsx';
import crypto from 'crypto';

const HEADER_ROW_INDEX = 17; // 0-based, row 18 in Excel
const SUMMARY_MARKER  = 'Statement Summary';

/**
 * Parse SBI YONO xlsx export.
 * Returns array of normalized raw rows ready for import.service to validate + insert.
 *
 * @param {Buffer} fileBuffer
 * @param {string} accountId
 * @returns {{ rows: ParsedRow[], skipped: number }}
 */
function parseSBIStatement(fileBuffer, accountId) {
  const workbook  = XLSX.read(fileBuffer, { type: 'buffer', cellDates: false });
  const sheetName = workbook.SheetNames[0];
  const sheet     = workbook.Sheets[sheetName];

  // Convert to array-of-arrays, raw values
  const allRows = XLSX.utils.sheet_to_json(sheet, {
    header: 1,
    defval: null,
    raw: true,
  });

  const parsed  = [];
  let   skipped = 0;

  for (let i = HEADER_ROW_INDEX + 1; i < allRows.length; i++) {
    const row = allRows[i];

    // Stop at summary block
    const firstCell = row[0] ? String(row[0]).trim() : '';
    if (!firstCell || firstCell.startsWith(SUMMARY_MARKER)) break;

    const rawDate   = row[0]; // 'DD/MM/YYYY' string
    const rawDesc   = row[1]; // may contain \n
    const rawRef    = row[2]; // string or null
    const rawDebit  = row[3]; // number string or null
    const rawCredit = row[4]; // number string or null
    const rawBal    = row[5]; // number string

    // Parse date — SBI format: DD/MM/YYYY
    const transactionDate = parseSBIDate(rawDate);
    if (!transactionDate) { skipped++; continue; }

    // Clean description — collapse internal newlines + extra spaces
    const description = rawDesc
      ? String(rawDesc).replace(/\n/g, ' ').replace(/\s+/g, ' ').trim()
      : '';

    if (!description) { skipped++; continue; }

    // Determine type and amount
    const debit  = parseAmount(rawDebit);
    const credit = parseAmount(rawCredit);

    // One of them must be non-zero; if both zero — bad row
    if (debit === null && credit === null) { skipped++; continue; }

    const type   = debit !== null ? 'DEBIT' : 'CREDIT';
    const amount = debit !== null ? debit : credit;

    const refNumber = rawRef ? String(rawRef).trim() : null;
    const balance   = rawBal !== null ? parseAmount(rawBal) : null;

    // Extract merchant from description
    const merchantName = extractMerchant(description);

    // Fingerprint — deterministic dedup key
    const fingerprint = buildFingerprint(accountId, transactionDate, amount, type, description);

    parsed.push({
      accountId,
      transactionDate,
      description,
      refNumber,
      amount: amount.toFixed(2),
      type,
      balance: balance !== null ? balance.toFixed(2) : null,
      merchantName,
      fingerprint,
      currency: 'INR',
    });
  }

  return { rows: parsed, skipped };
}

// ── Helpers ──────────────────────────────────────────────────────────────────

/**
 * Parse 'DD/MM/YYYY' → JS Date (UTC midnight)
 */
function parseSBIDate(raw) {
  if (!raw) return null;
  const str = String(raw).trim();
  const match = str.match(/^(\d{2})\/(\d{2})\/(\d{4})$/);
  if (!match) return null;
  const [, dd, mm, yyyy] = match;
  const d = new Date(`${yyyy}-${mm}-${dd}T00:00:00.000Z`);
  return isNaN(d.getTime()) ? null : d;
}

/**
 * Parse amount string like '2000.00' → float. Returns null if empty/invalid.
 */
function parseAmount(raw) {
  if (raw === null || raw === undefined || raw === '') return null;
  const n = parseFloat(String(raw).replace(/,/g, ''));
  return isNaN(n) ? null : n;
}

/**
 * Extract human-readable merchant from SBI description.
 *
 * SBI UPI format:
 *   WDL TFR   UPI/DR/546394470579/Parkash /UTIB/gpay-11244/UPI
 *   WDL TFR   UPI/DR/520572176838/Amazon P/RATN/amazon-pod/UPI
 *   DEP TFR   UPI/CR/520564386593/MEENAKSH/SBIN/appar.sha/UPI
 *   DEBIT     ACHDr YESB00709 000028661 TP ACH INDIANE
 *   DEBIT     ATMCard AMC 459156*2852
 *   INTERES T CREDIT
 *
 * Strategy: pick segment after 4th slash for UPI, else first meaningful word(s)
 */
function extractMerchant(description) {
  const upper = description.toUpperCase();

  // Interest credit
  if (upper.includes('INTEREST') || upper.includes('INTERES')) return 'Interest';

  // ACH / EMI — recurring debit mandate
  if (upper.includes('ACHDR') || upper.includes('ACH INDIANE')) return 'ACH Mandate';

  // ATM withdrawal
  if (upper.includes('ATMCARD') || upper.includes('ATM WDL')) return 'ATM Withdrawal';

  // UPI — extract name after 3rd slash: UPI/DR/<txnId>/<NAME>/...
  const upiMatch = description.match(/UPI\/(?:DR|CR)\/\d+\/([^/]+)\//i);
  if (upiMatch) {
    return upiMatch[1].trim().replace(/\s+/g, ' ');
  }

  // TRANSFER TO <name>
  const tfrMatch = description.match(/TRANSFER TO\s+\S+\s+OF\s+(.+?)\s+AT/i);
  if (tfrMatch) return tfrMatch[1].trim();

  // Fallback — first 3 words
  return description.split(' ').slice(0, 3).join(' ');
}

/**
 * SHA-256 fingerprint for dedup.
 * Fields: accountId + date (YYYY-MM-DD) + amount (2dp) + type + first 80 chars of description
 * NOT including refNumber — often blank in SBI.
 */
function buildFingerprint(accountId, date, amount, type, description) {
  const dateStr = date.toISOString().split('T')[0]; // YYYY-MM-DD
  const descKey = description.slice(0, 80).toLowerCase().replace(/\s+/g, ' ');
  // in buildFingerprint, add balance param
const raw = `${accountId}|${dateStr}|${amount.toFixed(2)}|${type}|${descKey}|${balance ?? ''}`;
  return crypto.createHash('sha256').update(raw).digest('hex');
}

export { parseSBIStatement };