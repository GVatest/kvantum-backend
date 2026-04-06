import { AuthUser } from '../../auth/types/auth-user.type';
import { Test, TestingModule } from '@nestjs/testing';
import { NotFoundException } from '@nestjs/common';
import { UsersController } from '../users.controller';
import { UsersService } from '../users.service';

describe('UsersController', () => {
  let controller: UsersController;
  let usersService: UsersService;

  const mockUser = {
    tgId: 123456,
    username: 'testuser',
    firstName: 'Test',
    lastName: 'User',
    langCode: 'en',
    isActive: true,
    createdAt: new Date(),
    updatedAt: new Date()
  };

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      controllers: [UsersController],
      providers: [
        {
          provide: UsersService,
          useValue: {
            findByTgId: jest.fn().mockResolvedValue(mockUser)
          }
        }
      ]
    }).compile();

    controller = module.get<UsersController>(UsersController);
    usersService = module.get<UsersService>(UsersService);
  });

  describe('getMe', () => {
    it('returns the authenticated user', async () => {
      const authUser: AuthUser = { userId: 123456, type: 'access' };

      const result = await controller.getMe(authUser);

      expect(usersService.findByTgId).toHaveBeenCalledWith(123456);
      expect(result).toEqual(mockUser);
    });

    it('throws NotFoundException when user not found', async () => {
      (usersService.findByTgId as jest.Mock).mockResolvedValue(null);
      const authUser: AuthUser = { userId: 999, type: 'access' };

      await expect(controller.getMe(authUser)).rejects.toThrow(
        NotFoundException
      );
    });
  });
});
