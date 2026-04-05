import {
  bigint,
  decimal,
  index,
  mysqlTable,
  serial,
  text,
  timestamp
} from 'drizzle-orm/mysql-core';
import { mortgageProfiles } from './mortgage-profiles';

export const mortgageCalculations = mysqlTable(
  'MortgageCalculations',
  {
    id: serial('id').primaryKey(),
    mortgageProfileId: bigint('mortgageProfileId', {
      mode: 'number',
      unsigned: true
    })
      .notNull()
      .references(() => mortgageProfiles.id, { onDelete: 'cascade' }),
    monthlyPayment: decimal('monthlyPayment', {
      precision: 15,
      scale: 2
    }).notNull(),
    totalPayment: decimal('totalPayment', {
      precision: 15,
      scale: 2
    }).notNull(),
    totalOverpaymentAmount: decimal('totalOverpaymentAmount', {
      precision: 15,
      scale: 2
    }).notNull(),
    possibleTaxDeduction: decimal('possibleTaxDeduction', {
      precision: 15,
      scale: 2
    }).notNull(),
    savingsDueMotherCapital: decimal('savingsDueMotherCapital', {
      precision: 15,
      scale: 2
    }).notNull(),
    recommendedIncome: decimal('recommendedIncome', {
      precision: 15,
      scale: 2
    }).notNull(),
    paymentSchedule: text('paymentSchedule').notNull(),
    createdAt: timestamp('createdAt').defaultNow().notNull(),
    updatedAt: timestamp('updatedAt').defaultNow().onUpdateNow().notNull()
  },
  table => [
    index('idx_mortgageCalculations_profileId').on(table.mortgageProfileId)
  ]
);
