import { Test, TestingModule } from '@nestjs/testing';
import { UsersService } from '../users.service';

describe('UsersService', () => {
  let service: UsersService;
  let mockDb: any;

  const createUserDto = {
    tgId: 123456,
    username: 'testuser',
    firstName: 'Test',
    lastName: 'User',
    langCode: 'en'
  };

  beforeEach(async () => {
    const mockOnDuplicate = jest.fn().mockResolvedValue(undefined);
    const mockValues = jest.fn().mockReturnValue({
      onDuplicateKeyUpdate: mockOnDuplicate
    });

    mockDb = {
      insert: jest.fn().mockReturnValue({ values: mockValues }),
      select: jest.fn().mockReturnThis(),
      from: jest.fn().mockReturnThis(),
      where: jest.fn().mockResolvedValue([])
    };

    mockDb._mockValues = mockValues;
    mockDb._mockOnDuplicate = mockOnDuplicate;

    const module: TestingModule = await Test.createTestingModule({
      providers: [UsersService, { provide: 'DATABASE', useValue: mockDb }]
    }).compile();

    service = module.get<UsersService>(UsersService);
  });

  describe('findOrCreate', () => {
    it('calls insert with the provided DTO', async () => {
      await service.findOrCreate(createUserDto);

      expect(mockDb.insert).toHaveBeenCalled();
      expect(mockDb._mockValues).toHaveBeenCalledWith(createUserDto);
    });

    it('sets onDuplicateKeyUpdate with updateable fields', async () => {
      await service.findOrCreate(createUserDto);

      expect(mockDb._mockOnDuplicate).toHaveBeenCalledWith({
        set: {
          username: createUserDto.username,
          firstName: createUserDto.firstName,
          lastName: createUserDto.lastName,
          langCode: createUserDto.langCode
        }
      });
    });

    it('returns a user object with correct properties', async () => {
      const result = await service.findOrCreate(createUserDto);

      expect(result.tgId).toBe(123456);
      expect(result.username).toBe('testuser');
      expect(result.firstName).toBe('Test');
      expect(result.lastName).toBe('User');
      expect(result.langCode).toBe('en');
      expect(result.isActive).toBe(true);
      expect(result.createdAt).toBeInstanceOf(Date);
      expect(result.updatedAt).toBeInstanceOf(Date);
    });

    it('handles null optional fields', async () => {
      const dtoWithNulls = {
        tgId: 123456,
        username: null,
        firstName: null,
        lastName: null,
        langCode: null
      };

      const result = await service.findOrCreate(dtoWithNulls);

      expect(result.username).toBeNull();
      expect(result.firstName).toBeNull();
      expect(result.lastName).toBeNull();
      expect(result.langCode).toBeNull();
    });
  });

  describe('findByTgId', () => {
    it('returns user when found', async () => {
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
      mockDb.where.mockResolvedValue([mockUser]);

      const result = await service.findByTgId(123456);

      expect(result).toEqual(mockUser);
    });

    it('returns null when user not found', async () => {
      mockDb.where.mockResolvedValue([]);

      const result = await service.findByTgId(999999);

      expect(result).toBeNull();
    });
  });
});
