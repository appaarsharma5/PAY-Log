'use strict';

import { z } from 'zod';
import { ValidationError } from '../../shared/error.js';

const listQuerySchema = z.object({
  accountId:    z.string().min(1),
  from:         z.string().optional(),
  to:           z.string().optional(),
  type:         z.enum(['DEBIT', 'CREDIT']).optional(),
  categoryId:   z.string().optional(),
  merchantName: z.string().optional(),
  minAmount:    z.string().optional(),
  maxAmount:    z.string().optional(),
  sortBy:       z.enum(['transactionDate', 'amount', 'merchantName', 'createdAt']).optional(),
  order:        z.enum(['asc', 'desc']).optional(),
  page:         z.string().optional(),
  limit:        z.string().optional(),
});

function validateListQuery(query) {
  const result = listQuerySchema.safeParse(query);
  if (!result.success) {
    const msg = result.error.errors.map((e) => `${e.path.join('.')}: ${e.message}`).join(', ');
    throw new ValidationError(msg);
  }
  return result.data;
}

export { validateListQuery };