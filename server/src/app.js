
import express from 'express';
import cors from 'cors';
import importRouter from './modules/imports/import.router.js';
import transactionRoutes from './modules/transactions/transaction.routes.js';

const app = express();

app.use(cors());
app.use(express.json());
app.use(express.urlencoded({ extended: true }));

app.use('/api/imports', importRouter);
app.use('/api/transactions', transactionRoutes);

app.get('/health', (_req, res) => {
  res.json({ status: 'ok', message: 'Expense dashboard backend is running' });
});

export default app;
