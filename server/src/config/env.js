'use strict';

import dotenv from 'dotenv'
dotenv.config();

const required = ['DATABASE_URL'];

for (const key of required) {
  if (!process.env[key]) {
    console.error(`FATAL: missing env var ${key}`);
    process.exit(1);
  }
}

export const DATABASE_URL = process.env.DATABASE_URL;
export const PORT = parseInt(process.env.PORT ||'3000',10);
export const NODE_ENV = process.env.NODE_ENV || 'developemnt';
export const IS_PROD = process.env.NODE_ENV === 'production';

