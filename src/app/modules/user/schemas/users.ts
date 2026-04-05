import {
  bigint,
  boolean,
  mysqlTable,
  timestamp,
  varchar
} from 'drizzle-orm/mysql-core';
import { InferSelectModel } from 'drizzle-orm';

export const users = mysqlTable('Users', {
  tgId: bigint('tgId', { mode: 'number' }).primaryKey(),
  username: varchar('username', { length: 255 }),
  firstName: varchar('firstName', { length: 255 }),
  lastName: varchar('lastName', { length: 255 }),
  langCode: varchar('langCode', { length: 10 }),
  isActive: boolean('isActive').default(true).notNull(),
  createdAt: timestamp('createdAt').defaultNow().notNull(),
  updatedAt: timestamp('updatedAt').defaultNow().onUpdateNow().notNull()
});

export type User = InferSelectModel<typeof users>;
