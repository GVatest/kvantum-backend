import {
  bigint,
  char,
  index,
  mysqlTable,
  serial,
  timestamp
} from 'drizzle-orm/mysql-core';
import { users } from '../../user/schemas/users';

export const refreshTokens = mysqlTable(
  'RefreshTokens',
  {
    id: serial('id').primaryKey(),
    tokenHash: char('tokenHash', { length: 64 }).notNull(),
    userId: bigint('userId', { mode: 'number' })
      .notNull()
      .references(() => users.tgId, { onDelete: 'cascade' }),
    expiresAt: timestamp('expiresAt').notNull()
  },
  table => [
    index('idx_refreshTokens_userId').on(table.userId),
    index('idx_refreshTokens_tokenHash').on(table.tokenHash)
  ]
);
