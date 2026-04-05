import { users } from '../app/modules/user/schemas/users';
import { refreshTokens } from '../app/modules/auth/schemas/refresh-tokens';
import { mortgageProfiles } from '../app/modules/mortgage/schemas/mortgage-profiles';
import { mortgageCalculations } from '../app/modules/mortgage/schemas/mortgage-calculations';
import { MySql2Database } from 'drizzle-orm/mysql2';

export { users, refreshTokens, mortgageProfiles, mortgageCalculations };

export const databaseSchema = {
  users,
  refreshTokens,
  mortgageProfiles,
  mortgageCalculations
} as const;

export type Database = MySql2Database<typeof databaseSchema>;
