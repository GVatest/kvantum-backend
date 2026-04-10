import { createHash } from 'crypto';
import {
  bigint,
  boolean,
  char,
  decimal,
  index,
  int,
  mysqlTable,
  serial,
  timestamp,
  varchar,
  uniqueIndex
} from 'drizzle-orm/mysql-core';
import { users } from '../../user/schemas/users';

export const mortgageProfiles = mysqlTable(
  'MortgageProfiles',
  {
    id: serial('id').primaryKey(),
    userId: bigint('userId', { mode: 'number' })
      .notNull()
      .references(() => users.tgId, { onDelete: 'cascade' }),
    propertyPrice: decimal('propertyPrice', {
      precision: 15,
      scale: 2
    }).notNull(),
    propertyType: varchar('propertyType', { length: 50 }).notNull(),
    downPaymentAmount: decimal('downPaymentAmount', {
      precision: 15,
      scale: 2
    }).notNull(),
    matCapitalAmount: decimal('matCapitalAmount', { precision: 15, scale: 2 }),
    matCapitalIncluded: boolean('matCapitalIncluded').notNull(),
    mortgageTermYears: int('mortgageTermYears').notNull(),
    interestRate: decimal('interestRate', { precision: 7, scale: 4 }).notNull(),
    hash: char('hash', { length: 64 }).notNull(),
    createdAt: timestamp('createdAt').defaultNow().notNull(),
    updatedAt: timestamp('updatedAt').defaultNow().onUpdateNow().notNull()
  },
  table => [
    index('idx_mortgageProfiles_userId').on(table.userId),
    uniqueIndex('idx_mortgageProfiles_hash').on(table.hash)
  ]
);

export function buildProfileHash(params: {
  userId: number;
  propertyPrice: number | string;
  propertyType: string;
  downPaymentAmount: number | string;
  matCapitalAmount: number | string | null;
  matCapitalIncluded: boolean;
  mortgageTermYears: number;
  interestRate: number | string;
}): string {
  const normalized = JSON.stringify({
    userId: String(params.userId),
    propertyPrice: String(params.propertyPrice),
    propertyType: params.propertyType,
    downPaymentAmount: String(params.downPaymentAmount),
    matCapitalAmount:
      params.matCapitalAmount !== null ? String(params.matCapitalAmount) : null,
    matCapitalIncluded: params.matCapitalIncluded,
    mortgageTermYears: params.mortgageTermYears,
    interestRate: String(params.interestRate)
  });
  return createHash('sha256').update(normalized).digest('hex');
}
