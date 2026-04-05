import { MySqlContainer, StartedMySqlContainer } from '@testcontainers/mysql';
import { GenericContainer, StartedTestContainer } from 'testcontainers';
import { drizzle } from 'drizzle-orm/mysql2';
import mysql from 'mysql2/promise';
import { sign } from '@tma.js/init-data-node';
import { Database, databaseSchema } from '../src/database/schema';

let mysqlContainer: StartedMySqlContainer;
let redisContainer: StartedTestContainer;
let pool: mysql.Pool;
let db: Database;

const AUTH_SCHEMA_SQL = `
CREATE TABLE Users (
  tgId bigint NOT NULL,
  username varchar(255),
  firstName varchar(255),
  lastName varchar(255),
  langCode varchar(10),
  isActive boolean NOT NULL DEFAULT true,
  createdAt timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updatedAt timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (tgId)
);

CREATE TABLE RefreshTokens (
  id serial AUTO_INCREMENT,
  tokenHash char(64) NOT NULL,
  userId bigint NOT NULL,
  expiresAt timestamp NOT NULL,
  PRIMARY KEY (id),
  INDEX idx_refreshTokens_userId (userId),
  INDEX idx_refreshTokens_tokenHash (tokenHash),
  CONSTRAINT RefreshTokens_userId_Users_tgId_fk
    FOREIGN KEY (userId) REFERENCES Users(tgId) ON DELETE CASCADE
);
`;

const MORTGAGE_SCHEMA_SQL = `
CREATE TABLE MortgageProfiles (
  id serial AUTO_INCREMENT,
  userId bigint NOT NULL,
  propertyPrice decimal(15,2) NOT NULL,
  propertyType varchar(50) NOT NULL,
  downPaymentAmount decimal(15,2) NOT NULL,
  matCapitalAmount decimal(15,2),
  matCapitalIncluded boolean NOT NULL,
  mortgageTermYears int NOT NULL,
  interestRate decimal(7,4) NOT NULL,
  hash char(64) NOT NULL,
  createdAt timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updatedAt timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  INDEX idx_mortgageProfiles_userId (userId),
  INDEX idx_mortgageProfiles_hash (hash),
  CONSTRAINT MortgageProfiles_userId_Users_tgId_fk
    FOREIGN KEY (userId) REFERENCES Users(tgId) ON DELETE CASCADE
);

CREATE TABLE MortgageCalculations (
  id serial AUTO_INCREMENT,
  mortgageProfileId bigint unsigned NOT NULL,
  monthlyPayment decimal(15,2) NOT NULL,
  totalPayment decimal(15,2) NOT NULL,
  totalOverpaymentAmount decimal(15,2) NOT NULL,
  possibleTaxDeduction decimal(15,2) NOT NULL,
  savingsDueMotherCapital decimal(15,2) NOT NULL,
  recommendedIncome decimal(15,2) NOT NULL,
  paymentSchedule text NOT NULL,
  createdAt timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updatedAt timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  INDEX idx_mortgageCalculations_profileId (mortgageProfileId),
  CONSTRAINT MortgageCalculations_mortgageProfileId_MortgageProfiles_id_fk
    FOREIGN KEY (mortgageProfileId) REFERENCES MortgageProfiles(id) ON DELETE CASCADE
);
`;

const ALL_TABLES = [
  'MortgageCalculations',
  'MortgageProfiles',
  'RefreshTokens',
  'Users'
];

const AUTH_TABLES = ['RefreshTokens', 'Users'];

export type SchemaScope = 'auth' | 'full';

export async function startMySqlContainer(
  scope: SchemaScope = 'auth'
): Promise<{
  db: Database;
  pool: mysql.Pool;
}> {
  mysqlContainer = await new MySqlContainer('mysql:8.0')
    .withDatabase('test_db')
    .withUsername('test')
    .withUserPassword('test')
    .start();

  pool = mysql.createPool({
    host: mysqlContainer.getHost(),
    port: mysqlContainer.getMappedPort(3306),
    user: 'test',
    password: 'test',
    database: 'test_db',
    multipleStatements: true
  });

  const schemaSql =
    scope === 'full' ? AUTH_SCHEMA_SQL + MORTGAGE_SCHEMA_SQL : AUTH_SCHEMA_SQL;

  await pool.query(schemaSql);

  db = drizzle(pool, {
    schema: databaseSchema,
    mode: 'default'
  }) as Database;

  return { db, pool };
}

export async function startRedisContainer(): Promise<{
  host: string;
  port: number;
}> {
  redisContainer = await new GenericContainer('redis:8')
    .withExposedPorts(6379)
    .start();

  return {
    host: redisContainer.getHost(),
    port: redisContainer.getMappedPort(6379)
  };
}

export async function stopMySqlContainer(): Promise<void> {
  if (pool) await pool.end();
  if (mysqlContainer) await mysqlContainer.stop();
}

export async function stopRedisContainer(): Promise<void> {
  if (redisContainer) await redisContainer.stop();
}

export async function stopAllContainers(): Promise<void> {
  await stopMySqlContainer();
  await stopRedisContainer();
}

export async function truncateAllTables(
  scope: SchemaScope = 'auth'
): Promise<void> {
  const tables = scope === 'full' ? ALL_TABLES : AUTH_TABLES;
  const truncateStatements = tables.map(t => `TRUNCATE TABLE ${t};`).join('\n');
  await pool.query(`
    SET FOREIGN_KEY_CHECKS = 0;
    ${truncateStatements}
    SET FOREIGN_KEY_CHECKS = 1;
  `);
}

const TEST_BOT_TOKEN = 'test-bot-token:AABBCCDD';

export { TEST_BOT_TOKEN };

export interface TelegramTestUser {
  id: number;
  first_name: string;
  username?: string;
  last_name?: string;
  language_code?: string;
}

const DEFAULT_USER: TelegramTestUser = {
  id: 123456,
  username: 'testuser',
  first_name: 'Test',
  last_name: 'User',
  language_code: 'en'
};

export function buildInitData(
  user: TelegramTestUser = DEFAULT_USER,
  botToken: string = TEST_BOT_TOKEN,
  authDate: Date = new Date()
): string {
  return sign(
    {
      user: user as any,
      query_id: 'test-query-id'
    },
    botToken,
    authDate
  );
}

export async function pollForCompletion(
  requestFn: () => Promise<{ status: number; body: any }>,
  { intervalMs = 100, timeoutMs = 10_000 } = {}
): Promise<{ status: number; body: any }> {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    const res = await requestFn();
    if (res.status !== 202) return res;
    await new Promise(r => setTimeout(r, intervalMs));
  }
  throw new Error(
    `pollForCompletion timed out after ${timeoutMs}ms (still returning 202)`
  );
}
