import { Test, TestingModule } from '@nestjs/testing';
import { JwtService } from '@nestjs/jwt';
import { ConfigService } from '@nestjs/config';
import { UnauthorizedException } from '@nestjs/common';
import { eq } from 'drizzle-orm';
import { AuthService } from '../auth.service';
import { UsersService } from '../../user/users.service';
import { refreshTokens } from '../schemas/refresh-tokens';
import { Database } from '../../../../database/schema';
import {
  startMySqlContainer,
  stopMySqlContainer,
  truncateAllTables,
  buildInitData,
  TEST_BOT_TOKEN
} from '../../../../../tests/test-setup';

describe('AuthService (integration)', () => {
  let service: AuthService;
  let jwtService: JwtService;
  let db: Database;

  beforeAll(async () => {
    const result = await startMySqlContainer();
    db = result.db;
  }, 60_000);

  afterAll(async () => {
    await stopMySqlContainer();
  });

  beforeEach(async () => {
    await truncateAllTables();

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        AuthService,
        UsersService,
        {
          provide: 'DATABASE',
          useValue: db
        },
        {
          provide: JwtService,
          useValue: new JwtService({ secret: 'test-jwt-secret' })
        },
        {
          provide: ConfigService,
          useValue: {
            get: jest.fn((key: string) => {
              const config: Record<string, string> = {
                TELEGRAM_BOT_TOKEN: TEST_BOT_TOKEN,
                JWT_ACCESS_EXPIRY: '15m',
                JWT_REFRESH_EXPIRY: '7d',
                JWT_REFRESH_SECRET: 'test-refresh-secret'
              };
              return config[key];
            })
          }
        }
      ]
    }).compile();

    service = module.get<AuthService>(AuthService);
    jwtService = module.get<JwtService>(JwtService);
  });

  describe('validateTelegramInitData', () => {
    it('returns parsed user on valid, HMAC-signed initData', () => {
      const initData = buildInitData({
        id: 999,
        username: 'alice',
        first_name: 'Alice',
        last_name: 'Smith',
        language_code: 'ru'
      });

      const result = service.validateTelegramInitData(initData);

      expect(result).toEqual({
        id: 999,
        username: 'alice',
        firstName: 'Alice',
        lastName: 'Smith',
        languageCode: 'ru'
      });
    });

    it('throws UnauthorizedException when signature is invalid', () => {
      const initData = buildInitData();
      const tampered = initData.replace(/hash=[^&]+/, 'hash=deadbeef');

      expect(() => service.validateTelegramInitData(tampered)).toThrow(
        UnauthorizedException
      );
    });

    it('throws UnauthorizedException when initData is expired', () => {
      const twoHoursAgo = new Date(Date.now() - 2 * 60 * 60 * 1000);
      const initData = buildInitData(undefined, undefined, twoHoursAgo);

      expect(() => service.validateTelegramInitData(initData)).toThrow(
        UnauthorizedException
      );
    });

    it('throws UnauthorizedException when user is missing from initData', () => {
      const { sign } = require('@tma.js/init-data-node');
      const initData = sign(
        { query_id: 'test-query-id' },
        TEST_BOT_TOKEN,
        new Date()
      );

      expect(() => service.validateTelegramInitData(initData)).toThrow(
        UnauthorizedException
      );
    });
  });

  describe('login', () => {
    it('validates initData, upserts user, and returns token pair', async () => {
      const initData = buildInitData({
        id: 111,
        username: 'bob',
        first_name: 'Bob'
      });

      const result = await service.login(initData);

      expect(result).toHaveProperty('accessToken');
      expect(result).toHaveProperty('refreshToken');
      expect(result).toHaveProperty('refreshExpiresMs');
      expect(typeof result.accessToken).toBe('string');
      expect(typeof result.refreshToken).toBe('string');
    });

    it('issues access token with correct payload', async () => {
      const initData = buildInitData({
        id: 222,
        username: 'carol',
        first_name: 'Carol'
      });
      const result = await service.login(initData);

      const decoded = jwtService.decode(result.accessToken) as any;
      expect(decoded.sub).toBe(222);
      expect(decoded.type).toBe('user');
    });

    it('issues refresh token signed with a separate secret', async () => {
      const initData = buildInitData({ id: 333, first_name: 'User333' });
      const result = await service.login(initData);

      const payload = jwtService.verify(result.refreshToken, {
        secret: 'test-refresh-secret'
      });
      expect(payload).toBeDefined();
    });

    it('stores hashed refresh token in the database', async () => {
      const initData = buildInitData({
        id: 444,
        username: 'dave',
        first_name: 'Dave'
      });
      await service.login(initData);

      const rows = await db
        .select()
        .from(refreshTokens)
        .where(eq(refreshTokens.userId, 444));

      expect(rows).toHaveLength(1);
      expect(rows[0].tokenHash).toHaveLength(64);
      expect(rows[0].expiresAt).toBeInstanceOf(Date);
    });

    it('handles missing optional fields from Telegram user', async () => {
      const initData = buildInitData({ id: 555, first_name: 'User555' });
      const result = await service.login(initData);

      expect(result).toHaveProperty('accessToken');
    });

    it('updates user info on repeated login', async () => {
      const initData1 = buildInitData({
        id: 666,
        username: 'eve',
        first_name: 'Eve',
        last_name: 'Original'
      });
      await service.login(initData1);

      const initData2 = buildInitData({
        id: 666,
        username: 'eve_updated',
        first_name: 'Eve',
        last_name: 'Updated'
      });
      await service.login(initData2);

      const rows = await db
        .select()
        .from(refreshTokens)
        .where(eq(refreshTokens.userId, 666));

      expect(rows).toHaveLength(2);
    });
  });

  describe('refresh', () => {
    it('throws UnauthorizedException for an invalid JWT refresh token', async () => {
      await expect(service.refresh('bad-jwt-token')).rejects.toThrow(
        UnauthorizedException
      );
    });

    it('throws UnauthorizedException when token hash is not in DB', async () => {
      const orphanToken = jwtService.sign(
        {},
        { secret: 'test-refresh-secret', expiresIn: '7d' }
      );

      await expect(service.refresh(orphanToken)).rejects.toThrow(
        UnauthorizedException
      );
    });

    it('deletes old token and issues new pair on valid refresh', async () => {
      const initData = buildInitData({
        id: 777,
        username: 'frank',
        first_name: 'Frank'
      });
      const loginResult = await service.login(initData);

      const refreshResult = await service.refresh(loginResult.refreshToken);

      expect(refreshResult).toHaveProperty('accessToken');
      expect(refreshResult).toHaveProperty('refreshToken');

      const rows = await db
        .select()
        .from(refreshTokens)
        .where(eq(refreshTokens.userId, 777));

      expect(rows).toHaveLength(1);
      expect(refreshResult.refreshToken).not.toBe(loginResult.refreshToken);
    });

    it('prevents reuse of an already-rotated refresh token', async () => {
      const initData = buildInitData({
        id: 888,
        username: 'grace',
        first_name: 'Grace'
      });
      const loginResult = await service.login(initData);

      await service.refresh(loginResult.refreshToken);

      await expect(service.refresh(loginResult.refreshToken)).rejects.toThrow(
        UnauthorizedException
      );
    });

    it('throws UnauthorizedException when user is deleted between login and refresh', async () => {
      const initData = buildInitData({
        id: 999,
        username: 'heidi',
        first_name: 'Heidi'
      });
      const loginResult = await service.login(initData);

      const { users } = require('../../user/schemas/users');
      await db.delete(users).where(eq(users.tgId, 999));

      await expect(service.refresh(loginResult.refreshToken)).rejects.toThrow(
        UnauthorizedException
      );
    });
  });

  describe('logout', () => {
    it('deletes the token hash from the database', async () => {
      const initData = buildInitData({
        id: 1111,
        username: 'ivan',
        first_name: 'Ivan'
      });
      const loginResult = await service.login(initData);

      await service.logout(loginResult.refreshToken);

      const rows = await db
        .select()
        .from(refreshTokens)
        .where(eq(refreshTokens.userId, 1111));

      expect(rows).toHaveLength(0);
    });

    it('is idempotent — does not throw when token does not exist', async () => {
      await expect(
        service.logout('non-existent-token')
      ).resolves.toBeUndefined();
    });
  });
});
