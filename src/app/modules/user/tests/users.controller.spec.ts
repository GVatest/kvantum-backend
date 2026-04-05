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
      const mockReq = { user: { userId: 123456 } } as any;

      const result = await controller.getMe(mockReq);

      expect(usersService.findByTgId).toHaveBeenCalledWith(123456);
      expect(result).toEqual(mockUser);
    });

    it('throws NotFoundException when user not found', async () => {
      (usersService.findByTgId as jest.Mock).mockResolvedValue(null);
      const mockReq = { user: { userId: 999 } } as any;

      await expect(controller.getMe(mockReq)).rejects.toThrow(
        NotFoundException
      );
    });
  });
});
