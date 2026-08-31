'use strict';

import { PrismaClient } from '@prisma/client';
import { IS_PROD } from '../config/env.js';

const prisma = new PrismaClient({
  log: IS_PROD ? ['error'] : ['query', 'warn', 'error'],
});

export {prisma};
