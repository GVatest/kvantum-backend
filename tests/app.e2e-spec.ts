import { Test, TestingModule } from '@nestjs/testing';
import { INestApplication, ValidationPipe } from '@nestjs/common';
import request from 'supertest';
import cookieParser from 'cookie-parser';
import { JwtService } from '@nestjs/jwt';
import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { JwtModule } from '@nestjs/jwt';
import { PassportModule } from '@nestjs/passport';
import { BullModule } from '@nestjs/bull';
import { CacheModule } from '@nestjs/cache-manager';
import { redisStore } from 'cache-manager-redis-store';
import mysql from 'mysql2/promise';

import { AuthController } from '../src/app/modules/auth/auth.controller';
import { AuthService } from '../src/app/modules/auth/auth.service';
import { JwtStrategy } from '../src/app/modules/auth/strategies/jwt.strategy';
import { UsersController } from '../src/app/modules/user/users.controller';
import { UsersService } from '../src/app/modules/user/users.service';
import { MortgageController } from '../src/app/modules/mortgage/mortgage.controller';
import { MortgageService } from '../src/app/modules/mortgage/mortgage.service';
import { MortgageProcessor } from '../src/app/modules/mortgage/mortgage.processor';
import { Database } from '../src/database/schema';
import { PropertyType } from '../src/app/modules/mortgage/domain/mortgage.domain.types';
import {
  startMySqlContainer,
  startRedisContainer,
  stopAllContainers,
  truncateAllTables,
  buildInitData,
  pollForCompletion,
  TEST_BOT_TOKEN
} from './test-setup';

describe('App E2E', () => {
  let app: INestApplication;
  let jwtService: JwtService;
  let pool: mysql.Pool;
  let db: Database;
  let redisHost: string;
  let redisPort: number;

  beforeAll(async () => {
    const [mysqlResult, redisResult] = await Promise.all([
      startMySqlContainer('full'),
      startRedisContainer()
    ]);
    db = mysqlResult.db;
    pool = mysqlResult.pool;
    redisHost = redisResult.host;
    redisPort = redisResult.port;

    @Module({
      imports: [
        ConfigModule.forRoot({
          isGlobal: true,
          ignoreEnvFile: true,
          load: [
            () => ({
              HOST: 'localhost',
              PORT: 3306,
              USERNAME: 'test',
              PASSWORD: 'test',
              DATABASE: 'test_db',
              REDIS_HOST: redisHost,
              REDIS_PORT: redisPort,
              JWT_SECRET: 'test-jwt-secret',
              JWT_REFRESH_SECRET: 'test-refresh-secret',
              JWT_ACCESS_EXPIRY: '15m',
              JWT_REFRESH_EXPIRY: '7d',
              TELEGRAM_BOT_TOKEN: TEST_BOT_TOKEN
            })
          ]
        }),
        PassportModule,
        JwtModule.register({
          secret: 'test-jwt-secret',
          signOptions: { expiresIn: '15m' }
        }),
        BullModule.forRoot({
          redis: { host: redisHost, port: redisPort }
        }),
        BullModule.registerQueue({
          name: 'mortgage-calculation',
          defaultJobOptions: {
            attempts: 3,
            backoff: { type: 'exponential', delay: 2000 },
            timeout: 30_000,
            removeOnComplete: { count: 1000 },
            removeOnFail: { count: 5000 }
          }
        }),
        CacheModule.register({
          isGlobal: true,
          store: redisStore as any,
          host: redisHost,
          port: redisPort,
          ttl: 86400
        })
      ],
      controllers: [AuthController, UsersController, MortgageController],
      providers: [
        AuthService,
        JwtStrategy,
        UsersService,
        MortgageService,
        MortgageProcessor,
        { provide: 'DATABASE', useValue: db }
      ]
    })
    class TestAppModule {}

    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [TestAppModule]
    }).compile();

    app = moduleFixture.createNestApplication();
    app.use(cookieParser());
    app.useGlobalPipes(
      new ValidationPipe({
        whitelist: true,
        transform: true,
        forbidNonWhitelisted: true
      })
    );
    app.setGlobalPrefix('api');

    await app.init();

    jwtService = moduleFixture.get<JwtService>(JwtService);
  }, 90_000);

  afterAll(async () => {
    if (app) await app.close();
    await stopAllContainers();
  });

  beforeEach(async () => {
    await truncateAllTables('full');
  });

  function getValidAccessToken(userId = 123456): string {
    return jwtService.sign({ sub: userId, type: 'user' });
  }

  describe('Auth endpoints', () => {
    describe('POST /api/auth/telegram', () => {
      it('returns 201 with accessToken on valid login', async () => {
        const initData = buildInitData();
        const res = await request(app.getHttpServer())
          .post('/api/auth/telegram')
          .send({ initData })
          .expect(201);

        expect(res.body).toHaveProperty('accessToken');
        expect(typeof res.body.accessToken).toBe('string');
      });

      it('sets refreshToken cookie on login', async () => {
        const initData = buildInitData();
        const res = await request(app.getHttpServer())
          .post('/api/auth/telegram')
          .send({ initData })
          .expect(201);

        const cookies = res.headers['set-cookie'];
        expect(cookies).toBeDefined();
        const refreshCookie = Array.isArray(cookies)
          ? cookies.find((c: string) => c.startsWith('refreshToken='))
          : (cookies as string);
        expect(refreshCookie).toBeDefined();
        expect(refreshCookie).toContain('HttpOnly');
        expect(refreshCookie).toContain('Secure');
        expect(refreshCookie).toContain('Path=/api/auth');
      });

      it('returns 400 when initData is missing', async () => {
        await request(app.getHttpServer())
          .post('/api/auth/telegram')
          .send({})
          .expect(400);
      });

      it('returns 400 when body has unknown properties', async () => {
        const initData = buildInitData();
        await request(app.getHttpServer())
          .post('/api/auth/telegram')
          .send({ initData, extraField: 'hack' })
          .expect(400);
      });

      it('returns 401 when initData signature is invalid', async () => {
        await request(app.getHttpServer())
          .post('/api/auth/telegram')
          .send({ initData: 'user=bad&hash=deadbeef&auth_date=1' })
          .expect(401);
      });
    });

    describe('POST /api/auth/refresh', () => {
      it('returns 401 when no refreshToken cookie', async () => {
        await request(app.getHttpServer())
          .post('/api/auth/refresh')
          .expect(401);
      });

      it('returns new tokens when refreshToken cookie is valid', async () => {
        const initData = buildInitData();
        const loginRes = await request(app.getHttpServer())
          .post('/api/auth/telegram')
          .send({ initData })
          .expect(201);

        const cookies = loginRes.headers['set-cookie'];
        const refreshCookie = Array.isArray(cookies)
          ? cookies.find((c: string) => c.startsWith('refreshToken='))!
          : (cookies as string);

        const refreshRes = await request(app.getHttpServer())
          .post('/api/auth/refresh')
          .set('Cookie', refreshCookie)
          .expect(201);

        expect(refreshRes.body).toHaveProperty('accessToken');
        expect(typeof refreshRes.body.accessToken).toBe('string');
      });

      it('prevents reuse of rotated refresh token', async () => {
        const initData = buildInitData();
        const loginRes = await request(app.getHttpServer())
          .post('/api/auth/telegram')
          .send({ initData })
          .expect(201);

        const cookies = loginRes.headers['set-cookie'];
        const refreshCookie = Array.isArray(cookies)
          ? cookies.find((c: string) => c.startsWith('refreshToken='))!
          : (cookies as string);

        await request(app.getHttpServer())
          .post('/api/auth/refresh')
          .set('Cookie', refreshCookie)
          .expect(201);

        await request(app.getHttpServer())
          .post('/api/auth/refresh')
          .set('Cookie', refreshCookie)
          .expect(401);
      });
    });

    describe('POST /api/auth/logout', () => {
      it('returns 401 without JWT', async () => {
        await request(app.getHttpServer()).post('/api/auth/logout').expect(401);
      });

      it('returns 201 with valid JWT and clears cookie', async () => {
        const initData = buildInitData();
        await request(app.getHttpServer())
          .post('/api/auth/telegram')
          .send({ initData })
          .expect(201);

        const token = getValidAccessToken();
        const res = await request(app.getHttpServer())
          .post('/api/auth/logout')
          .set('Authorization', `Bearer ${token}`)
          .expect(201);

        expect(res.body).toEqual({ message: 'Logged out' });
      });
    });
  });

  describe('Users endpoints', () => {
    describe('GET /api/users/me', () => {
      it('returns 401 without JWT', async () => {
        await request(app.getHttpServer()).get('/api/users/me').expect(401);
      });

      it('returns user when authenticated and user exists', async () => {
        const initData = buildInitData({
          id: 123456,
          username: 'testuser',
          first_name: 'Test',
          last_name: 'User',
          language_code: 'en'
        });
        await request(app.getHttpServer())
          .post('/api/auth/telegram')
          .send({ initData })
          .expect(201);

        const token = getValidAccessToken(123456);
        const res = await request(app.getHttpServer())
          .get('/api/users/me')
          .set('Authorization', `Bearer ${token}`)
          .expect(200);

        expect(res.body).toHaveProperty('tgId', 123456);
        expect(res.body).toHaveProperty('username', 'testuser');
      });

      it('returns 404 when user not found in DB', async () => {
        const token = getValidAccessToken(999999);
        await request(app.getHttpServer())
          .get('/api/users/me')
          .set('Authorization', `Bearer ${token}`)
          .expect(404);
      });
    });
  });

  describe('Mortgage endpoints', () => {
    const validBody = {
      propertyPrice: 10_000_000,
      propertyType: PropertyType.APARTMENT_NEW,
      downPaymentAmount: 2_000_000,
      matCapitalAmount: null,
      matCapitalIncluded: false,
      mortgageTermYears: 20,
      interestRate: 10
    };

    async function loginTestUser(userId = 123456) {
      const initData = buildInitData({
        id: userId,
        username: 'testuser',
        first_name: 'Test'
      });
      await request(app.getHttpServer())
        .post('/api/auth/telegram')
        .send({ initData })
        .expect(201);
    }

    describe('POST /api/mortgage-profiles', () => {
      it('returns 401 without JWT', async () => {
        await request(app.getHttpServer())
          .post('/api/mortgage-profiles')
          .send(validBody)
          .expect(401);
      });

      it('returns 201 with valid body and JWT', async () => {
        await loginTestUser(7777);
        const token = getValidAccessToken(7777);
        const res = await request(app.getHttpServer())
          .post('/api/mortgage-profiles')
          .set('Authorization', `Bearer ${token}`)
          .send(validBody)
          .expect(201);

        expect(res.body).toHaveProperty('id');
        expect(typeof res.body.id).toBe('string');

        await pollForCompletion(async () => {
          const r = await request(app.getHttpServer())
            .get(`/api/mortgage-profiles/${res.body.id}`)
            .set('Authorization', `Bearer ${token}`);
          return { status: r.status, body: r.body };
        });
      }, 15_000);

      it('returns 400 for invalid body (missing fields)', async () => {
        await loginTestUser();
        const token = getValidAccessToken();
        await request(app.getHttpServer())
          .post('/api/mortgage-profiles')
          .set('Authorization', `Bearer ${token}`)
          .send({ propertyPrice: 1000 })
          .expect(400);
      });

      it('returns 400 for invalid property type', async () => {
        await loginTestUser();
        const token = getValidAccessToken();
        await request(app.getHttpServer())
          .post('/api/mortgage-profiles')
          .set('Authorization', `Bearer ${token}`)
          .send({ ...validBody, propertyType: 'invalid' })
          .expect(400);
      });

      it('returns 400 when loan amount is not positive', async () => {
        await loginTestUser();
        const token = getValidAccessToken();
        await request(app.getHttpServer())
          .post('/api/mortgage-profiles')
          .set('Authorization', `Bearer ${token}`)
          .send({
            ...validBody,
            propertyPrice: 1_000_000,
            downPaymentAmount: 1_000_000
          })
          .expect(400);
      });

      it('returns 400 for non-integer mortgageTermYears', async () => {
        await loginTestUser();
        const token = getValidAccessToken();
        await request(app.getHttpServer())
          .post('/api/mortgage-profiles')
          .set('Authorization', `Bearer ${token}`)
          .send({ ...validBody, mortgageTermYears: 5.5 })
          .expect(400);
      });

      it('returns 400 when unknown properties are included', async () => {
        await loginTestUser();
        const token = getValidAccessToken();
        await request(app.getHttpServer())
          .post('/api/mortgage-profiles')
          .set('Authorization', `Bearer ${token}`)
          .send({ ...validBody, hackerField: 'xss' })
          .expect(400);
      });

      it('returns 409 for duplicate mortgage profile', async () => {
        await loginTestUser();
        const token = getValidAccessToken();

        const createRes = await request(app.getHttpServer())
          .post('/api/mortgage-profiles')
          .set('Authorization', `Bearer ${token}`)
          .send(validBody)
          .expect(201);

        await request(app.getHttpServer())
          .post('/api/mortgage-profiles')
          .set('Authorization', `Bearer ${token}`)
          .send(validBody)
          .expect(409);

        await pollForCompletion(async () => {
          const r = await request(app.getHttpServer())
            .get(`/api/mortgage-profiles/${createRes.body.id}`)
            .set('Authorization', `Bearer ${token}`);
          return { status: r.status, body: r.body };
        });
      }, 15_000);
    });

    describe('GET /api/mortgage-profiles/:id', () => {
      it('returns 401 without JWT', async () => {
        await request(app.getHttpServer())
          .get('/api/mortgage-profiles/42')
          .expect(401);
      });

      it('returns 400 for non-numeric id', async () => {
        await loginTestUser();
        const token = getValidAccessToken();
        await request(app.getHttpServer())
          .get('/api/mortgage-profiles/abc')
          .set('Authorization', `Bearer ${token}`)
          .expect(400);
      });

      it('returns 404 when profile not found', async () => {
        await loginTestUser();
        const token = getValidAccessToken();
        await request(app.getHttpServer())
          .get('/api/mortgage-profiles/999')
          .set('Authorization', `Bearer ${token}`)
          .expect(404);
      });

      it('returns completed calculation after job is processed', async () => {
        await loginTestUser();
        const token = getValidAccessToken();

        const createRes = await request(app.getHttpServer())
          .post('/api/mortgage-profiles')
          .set('Authorization', `Bearer ${token}`)
          .send(validBody)
          .expect(201);

        const profileId = createRes.body.id;

        const res = await pollForCompletion(async () => {
          const r = await request(app.getHttpServer())
            .get(`/api/mortgage-profiles/${profileId}`)
            .set('Authorization', `Bearer ${token}`);
          return { status: r.status, body: r.body };
        });

        expect(res.status).toBe(200);
        expect(res.body).toHaveProperty('monthlyPayment');
        expect(res.body).toHaveProperty('totalPayment');
        expect(res.body).toHaveProperty('totalOverpaymentAmount');
        expect(res.body).toHaveProperty('possibleTaxDeduction');
        expect(res.body).toHaveProperty('savingsDueMotherCapital');
        expect(res.body).toHaveProperty('recommendedIncome');
        expect(res.body).toHaveProperty('mortgagePaymentSchedule');

        expect(Number(res.body.monthlyPayment)).toBeGreaterThan(0);
        expect(Number(res.body.totalPayment)).toBeGreaterThan(
          Number(res.body.monthlyPayment)
        );
        expect(Number(res.body.totalOverpaymentAmount)).toBeGreaterThan(0);
        expect(Number(res.body.recommendedIncome)).toBeGreaterThan(0);

        const years = Object.keys(res.body.mortgagePaymentSchedule);
        expect(years.length).toBe(20);

        for (const year of years) {
          const months = Object.keys(res.body.mortgagePaymentSchedule[year]);
          expect(months.length).toBe(12);
        }
      }, 15_000);

      it('serves second profile from cache (fast path)', async () => {
        await loginTestUser(111111);
        const token1 = getValidAccessToken(111111);

        const createRes1 = await request(app.getHttpServer())
          .post('/api/mortgage-profiles')
          .set('Authorization', `Bearer ${token1}`)
          .send(validBody)
          .expect(201);

        await pollForCompletion(async () => {
          const r = await request(app.getHttpServer())
            .get(`/api/mortgage-profiles/${createRes1.body.id}`)
            .set('Authorization', `Bearer ${token1}`);
          return { status: r.status, body: r.body };
        });

        await loginTestUser(222222);
        const token2 = getValidAccessToken(222222);

        const createRes2 = await request(app.getHttpServer())
          .post('/api/mortgage-profiles')
          .set('Authorization', `Bearer ${token2}`)
          .send(validBody)
          .expect(201);

        const res = await request(app.getHttpServer())
          .get(`/api/mortgage-profiles/${createRes2.body.id}`)
          .set('Authorization', `Bearer ${token2}`)
          .expect(200);

        expect(res.body).toHaveProperty('monthlyPayment');
        expect(res.body).toHaveProperty('mortgagePaymentSchedule');
      }, 15_000);
    });
  });

  describe('Global configuration', () => {
    it('returns 404 for routes without /api prefix', async () => {
      await request(app.getHttpServer()).get('/users/me').expect(404);
    });

    it('returns 404 for unknown routes', async () => {
      await request(app.getHttpServer()).get('/api/unknown').expect(404);
    });
  });
});
