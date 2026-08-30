export const getTransactions = async (_req: any, res: any) => {
  res.json({ message: 'Transactions endpoint ready' });
};

export const createTransaction = async (_req: any, res: any) => {
  res.status(201).json({ message: 'Transaction created' });
};
