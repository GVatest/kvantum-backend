import { Test, TestingModule } from '@nestjs/testing';
import { UnauthorizedException } from '@nestjs/common';
import { AuthController } from '../auth.controller';
import { AuthService } from '../auth.service';

describe('AuthController', () => {
  let controller: AuthController;
  let authService: AuthService;

  const mockTokenResult = {
    accessToken: 'mock-access-token',
    refreshToken: 'mock-refresh-token',
    refreshExpiresMs: 7 * 24 * 60 * 60 * 1000
  };

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      controllers: [AuthController],
      providers: [
        {
          provide: AuthService,
          useValue: {
            login: jest.fn().mockResolvedValue(mockTokenResult),
            refresh: jest.fn().mockResolvedValue(mockTokenResult),
            logout: jest.fn().mockResolvedValue(undefined)
          }
        }
      ]
    }).compile();

    controller = module.get<AuthController>(AuthController);
    authService = module.get<AuthService>(AuthService);
  });

  describe('telegramLogin', () => {
    it('calls authService.login with initData and returns accessToken', async () => {
      const mockRes = {
        cookie: jest.fn()
      } as any;

      const result = await controller.telegramLogin(
        { initData: 'valid-init-data' },
        mockRes
      );

      expect(authService.login).toHaveBeenCalledWith('valid-init-data');
      expect(result).toEqual({ accessToken: 'mock-access-token' });
    });

    it('sets refreshToken cookie with correct options', async () => {
      const mockRes = {
        cookie: jest.fn()
      } as any;

      await controller.telegramLogin({ initData: 'valid-init-data' }, mockRes);

      expect(mockRes.cookie).toHaveBeenCalledWith(
        'refreshToken',
        'mock-refresh-token',
        {
          httpOnly: true,
          secure: true,
          sameSite: 'none',
          path: '/api/auth',
          maxAge: mockTokenResult.refreshExpiresMs
        }
      );
    });
  });

  describe('refresh', () => {
    it('reads refreshToken from cookies and returns new accessToken', async () => {
      const mockReq = {
        cookies: { refreshToken: 'old-refresh-token' }
      } as any;
      const mockRes = { cookie: jest.fn() } as any;

      const result = await controller.refresh(mockReq, mockRes);

      expect(authService.refresh).toHaveBeenCalledWith('old-refresh-token');
      expect(result).toEqual({ accessToken: 'mock-access-token' });
    });

    it('sets new refreshToken cookie on successful refresh', async () => {
      const mockReq = {
        cookies: { refreshToken: 'old-refresh-token' }
      } as any;
      const mockRes = { cookie: jest.fn() } as any;

      await controller.refresh(mockReq, mockRes);

      expect(mockRes.cookie).toHaveBeenCalledWith(
        'refreshToken',
        'mock-refresh-token',
        expect.objectContaining({
          httpOnly: true,
          secure: true,
          sameSite: 'none',
          path: '/api/auth'
        })
      );
    });

    it('throws UnauthorizedException when no refreshToken cookie', async () => {
      const mockReq = { cookies: {} } as any;
      const mockRes = { cookie: jest.fn() } as any;

      await expect(controller.refresh(mockReq, mockRes)).rejects.toThrow(
        UnauthorizedException
      );
    });

    it('throws UnauthorizedException when cookies is undefined', async () => {
      const mockReq = { cookies: undefined } as any;
      const mockRes = { cookie: jest.fn() } as any;

      await expect(controller.refresh(mockReq, mockRes)).rejects.toThrow(
        UnauthorizedException
      );
    });
  });

  describe('logout', () => {
    it('calls authService.logout and clears cookie', async () => {
      const mockReq = {
        cookies: { refreshToken: 'some-token' }
      } as any;
      const mockRes = { clearCookie: jest.fn() } as any;

      const result = await controller.logout(mockReq, mockRes);

      expect(authService.logout).toHaveBeenCalledWith('some-token');
      expect(mockRes.clearCookie).toHaveBeenCalledWith('refreshToken', {
        httpOnly: true,
        secure: true,
        sameSite: 'none',
        path: '/api/auth'
      });
      expect(result).toEqual({ message: 'Logged out' });
    });

    it('clears cookie even when no refresh token exists', async () => {
      const mockReq = { cookies: {} } as any;
      const mockRes = { clearCookie: jest.fn() } as any;

      const result = await controller.logout(mockReq, mockRes);

      expect(authService.logout).not.toHaveBeenCalled();
      expect(mockRes.clearCookie).toHaveBeenCalledWith(
        'refreshToken',
        expect.any(Object)
      );
      expect(result).toEqual({ message: 'Logged out' });
    });
  });
});
