import { Test, TestingModule } from '@nestjs/testing';
import { CACHE_MANAGER } from '@nestjs/cache-manager';
import { MortgageProcessor } from '../mortgage.processor';
import { PropertyType } from '../domain/mortgage.domain.types';
import { MortgageCalculationJobData } from '../types/mortgage.types';

describe('MortgageProcessor', () => {
  let processor: MortgageProcessor;
  let mockDb: any;
  let mockCacheManager: any;

  const jobData: MortgageCalculationJobData = {
    profileId: 42,
    input: {
      propertyPrice: 10_000_000,
      propertyType: PropertyType.APARTMENT_NEW,
      downPaymentAmount: 2_000_000,
      matCapitalAmount: null,
      matCapitalIncluded: false,
      mortgageTermYears: 20,
      interestRate: 10
    }
  };

  beforeEach(async () => {
    const mockInsertValues = jest.fn().mockResolvedValue(undefined);
    mockDb = {
      insert: jest.fn().mockReturnValue({ values: mockInsertValues })
    };

    mockCacheManager = {
      set: jest.fn().mockResolvedValue(undefined)
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        MortgageProcessor,
        { provide: 'DATABASE', useValue: mockDb },
        { provide: CACHE_MANAGER, useValue: mockCacheManager }
      ]
    }).compile();

    processor = module.get<MortgageProcessor>(MortgageProcessor);
  });

  describe('handleCalculation', () => {
    it('calculates, stores in DB, and caches result', async () => {
      const mockJob = { data: jobData } as any;

      const result = await processor.handleCalculation(mockJob);

      expect(result).toHaveProperty('monthlyPayment');
      expect(result).toHaveProperty('totalPayment');
      expect(result).toHaveProperty('totalOverpaymentAmount');
      expect(result).toHaveProperty('possibleTaxDeduction');
      expect(result).toHaveProperty('savingsDueMotherCapital');
      expect(result).toHaveProperty('recommendedIncome');
      expect(result).toHaveProperty('paymentSchedule');

      expect(mockDb.insert).toHaveBeenCalled();
      const insertValues =
        mockDb.insert.mock.results[0].value.values.mock.calls[0][0];
      expect(insertValues.mortgageProfileId).toBe(42);
      expect(insertValues.monthlyPayment).toBeDefined();
      expect(insertValues.paymentSchedule).toBeDefined();

      expect(mockCacheManager.set).toHaveBeenCalledWith(
        expect.stringContaining('mortgage:calc:'),
        expect.any(String),
        86400
      );
    });

    it('stores correct numeric values as strings in DB', async () => {
      const mockJob = { data: jobData } as any;

      const result = await processor.handleCalculation(mockJob);
      const insertValues =
        mockDb.insert.mock.results[0].value.values.mock.calls[0][0];

      expect(insertValues.monthlyPayment).toBe(String(result.monthlyPayment));
      expect(insertValues.totalPayment).toBe(String(result.totalPayment));
      expect(insertValues.totalOverpaymentAmount).toBe(
        String(result.totalOverpaymentAmount)
      );
    });

    it('caches result as JSON string', async () => {
      const mockJob = { data: jobData } as any;

      const result = await processor.handleCalculation(mockJob);

      const cachedValue = mockCacheManager.set.mock.calls[0][1];
      const parsed = JSON.parse(cachedValue);
      expect(parsed.monthlyPayment).toBe(result.monthlyPayment);
      expect(parsed.totalPayment).toBe(result.totalPayment);
    });

    it('uses correct cache TTL of 86400 seconds', async () => {
      const mockJob = { data: jobData } as any;

      await processor.handleCalculation(mockJob);

      expect(mockCacheManager.set).toHaveBeenCalledWith(
        expect.any(String),
        expect.any(String),
        86400
      );
    });
  });

  describe('onFailed', () => {
    it('logs error without throwing', () => {
      const loggerSpy = jest
        .spyOn((processor as any).logger, 'error')
        .mockImplementation();

      const mockJob = {
        id: 'job-1',
        data: jobData,
        attemptsMade: 1,
        opts: { attempts: 3 }
      } as any;

      expect(() =>
        processor.onFailed(mockJob, new Error('Test error'))
      ).not.toThrow();
      expect(loggerSpy).toHaveBeenCalledWith(
        expect.stringContaining('job-1'),
        expect.any(String)
      );
    });
  });

  describe('onStalled', () => {
    it('logs warning without throwing', () => {
      const loggerSpy = jest
        .spyOn((processor as any).logger, 'warn')
        .mockImplementation();

      expect(() => processor.onStalled(123 as any)).not.toThrow();
      expect(loggerSpy).toHaveBeenCalledWith(expect.stringContaining('123'));
    });
  });
});
