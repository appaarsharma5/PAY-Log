import { z } from 'zod';

export const transactionSchema = z.object({
  amount: z.number().positive(),
  type: z.enum(['expense', 'income']),
  category: z.string().min(1),
  description: z.string().optional(),
  date: z.string().datetime().or(z.date()),
});

export type TransactionInput = z.infer<typeof transactionSchema>;
