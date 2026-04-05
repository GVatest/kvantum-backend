import { Test, TestingModule } from '@nestjs/testing';
import {
  ConflictException,
  HttpException,
  HttpStatus,
  NotFoundException
} from '@nestjs/common';
import { getQueueToken } from '@nestjs/bull';
import { CACHE_MANAGER } from '@nestjs/cache-manager';
import { MortgageService } from '../mortgage.service';
import { PropertyType } from '../domain/mortgage.domain.types';
import { CreateMortgageProfileDto } from '../dto/create-mortgage-profile.dto';

describe('MortgageService', () => {
  let service: MortgageService;
  let mockDb: any;
  let mockCacheManager: any;
  let mockQueue: any;

  const userId = 123456;

  const dto: CreateMortgageProfileDto = {
    propertyPrice: 10_000_000,
    propertyType: PropertyType.APARTMENT_NEW,
    downPaymentAmount: 2_000_000,
    matCapitalAmount: null,
    matCapitalIncluded: false,
    mortgageTermYears: 20,
    interestRate: 10
  };

  beforeEach(async () => {
    mockDb = {
      select: jest.fn().mockReturnThis(),
      from: jest.fn().mockReturnThis(),
      where: jest.fn().mockResolvedValue([]),
      insert: jest.fn().mockReturnThis(),
      values: jest.fn().mockReturnThis(),
      $returningId: jest.fn().mockResolvedValue([{ id: 42 }])
    };

    mockDb.insert.mockReturnValue({
      values: jest.fn().mockReturnValue({
        $returningId: jest.fn().mockResolvedValue([{ id: 42 }])
      })
    });

    const mockCalcInsert = {
      values: jest.fn().mockResolvedValue(undefined)
    };

    let insertCallCount = 0;
    mockDb.insert.mockImplementation(() => {
      insertCallCount++;
      if (insertCallCount === 1) {
        return {
          values: jest.fn().mockReturnValue({
            $returningId: jest.fn().mockResolvedValue([{ id: 42 }])
          })
        };
      }
      return mockCalcInsert;
    });

    mockCacheManager = {
      get: jest.fn().mockResolvedValue(null),
      set: jest.fn().mockResolvedValue(undefined)
    };

    mockQueue = {
      add: jest.fn().mockResolvedValue({ id: 'job-1' })
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        MortgageService,
        { provide: 'DATABASE', useValue: mockDb },
        { provide: CACHE_MANAGER, useValue: mockCacheManager },
        { provide: getQueueToken('mortgage-calculation'), useValue: mockQueue }
      ]
    }).compile();

    service = module.get<MortgageService>(MortgageService);

    jest.clearAllMocks();
    insertCallCount = 0;

    mockDb.select.mockReturnThis();
    mockDb.from.mockReturnThis();
    mockDb.where.mockResolvedValue([]);
    mockCacheManager.get.mockResolvedValue(null);

    let callCount = 0;
    mockDb.insert.mockImplementation(() => {
      callCount++;
      if (callCount === 1) {
        return {
          values: jest.fn().mockReturnValue({
            $returningId: jest.fn().mockResolvedValue([{ id: 42 }])
          })
        };
      }
      return { values: jest.fn().mockResolvedValue(undefined) };
    });
  });

  describe('create', () => {
    it('creates profile and queues job when cache misses', async () => {
      const result = await service.create(userId, dto);

      expect(result).toEqual({ id: '42' });
      expect(mockDb.insert).toHaveBeenCalledTimes(1);
      expect(mockQueue.add).toHaveBeenCalledWith(
        expect.objectContaining({
          profileId: 42,
          input: dto
        })
      );
    });

    it('creates profile and writes calculation directly when cache hits', async () => {
      const cachedResult = JSON.stringify({
        monthlyPayment: 77182.72,
        totalPayment: 18523852.8,
        totalOverpaymentAmount: 10523852.8,
        possibleTaxDeduction: 650000,
        savingsDueMotherCapital: 0,
        recommendedIncome: 154365.44,
        paymentSchedule: {}
      });
      mockCacheManager.get.mockResolvedValue(cachedResult);

      const result = await service.create(userId, dto);

      expect(result).toEqual({ id: '42' });
      expect(mockDb.insert).toHaveBeenCalledTimes(2);
      expect(mockQueue.add).not.toHaveBeenCalled();
    });

    it('throws ConflictException when duplicate hash exists', async () => {
      mockDb.where.mockResolvedValue([{ id: 99, hash: 'existing-hash' }]);

      await expect(service.create(userId, dto)).rejects.toThrow(
        ConflictException
      );
      expect(mockDb.insert).not.toHaveBeenCalled();
    });
  });

  describe('findById', () => {
    it('returns calculation result when both profile and calculation exist', async () => {
      const mockProfile = { id: 42, userId: 123456 };
      const mockCalculation = {
        mortgageProfileId: 42,
        monthlyPayment: '77182.72',
        totalPayment: '18523852.80',
        totalOverpaymentAmount: '10523852.80',
        possibleTaxDeduction: '650000.00',
        savingsDueMotherCapital: '0.00',
        recommendedIncome: '154365.44',
        paymentSchedule: JSON.stringify({ '1': { '1': {} } })
      };

      let whereCallCount = 0;
      mockDb.where.mockImplementation(() => {
        whereCallCount++;
        if (whereCallCount === 1) return Promise.resolve([mockProfile]);
        return Promise.resolve([mockCalculation]);
      });

      const result = await service.findById(42, userId);

      expect(result).toEqual({
        monthlyPayment: '77182.72',
        totalPayment: '18523852.80',
        totalOverpaymentAmount: '10523852.80',
        possibleTaxDeduction: '650000.00',
        savingsDueMotherCapital: '0.00',
        recommendedIncome: '154365.44',
        mortgagePaymentSchedule: { '1': { '1': {} } }
      });
    });

    it('throws NotFoundException when profile does not exist', async () => {
      mockDb.where.mockResolvedValue([]);

      await expect(service.findById(999, userId)).rejects.toThrow(
        NotFoundException
      );
    });

    it('throws HttpException with 202 status when calculation is pending', async () => {
      const mockProfile = { id: 42, userId: 123456 };

      let whereCallCount = 0;
      mockDb.where.mockImplementation(() => {
        whereCallCount++;
        if (whereCallCount === 1) return Promise.resolve([mockProfile]);
        return Promise.resolve([]);
      });

      try {
        await service.findById(42, userId);
        fail('Should have thrown');
      } catch (error) {
        expect(error).toBeInstanceOf(HttpException);
        expect((error as HttpException).getStatus()).toBe(HttpStatus.ACCEPTED);
        expect((error as HttpException).getResponse()).toEqual({
          status: 'pending'
        });
      }
    });

    it('throws NotFoundException when profile belongs to different user', async () => {
      mockDb.where.mockResolvedValue([]);

      await expect(service.findById(42, 999)).rejects.toThrow(
        NotFoundException
      );
    });
  });
});
