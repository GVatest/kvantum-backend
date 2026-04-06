import { AuthUser } from '../../auth/types/auth-user.type';
import { Test, TestingModule } from '@nestjs/testing';
import { MortgageController } from '../mortgage.controller';
import { MortgageService } from '../mortgage.service';
import { PropertyType } from '../domain/mortgage.domain.types';

describe('MortgageController', () => {
  let controller: MortgageController;
  let mortgageService: MortgageService;

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      controllers: [MortgageController],
      providers: [
        {
          provide: MortgageService,
          useValue: {
            create: jest.fn().mockResolvedValue({ id: '42' }),
            findById: jest.fn().mockResolvedValue({
              monthlyPayment: '77182.72',
              totalPayment: '18523852.80',
              totalOverpaymentAmount: '10523852.80',
              possibleTaxDeduction: '650000.00',
              savingsDueMotherCapital: '0.00',
              recommendedIncome: '154365.44',
              mortgagePaymentSchedule: {}
            })
          }
        }
      ]
    }).compile();

    controller = module.get<MortgageController>(MortgageController);
    mortgageService = module.get<MortgageService>(MortgageService);
  });

  describe('create', () => {
    it('extracts userId from request and delegates to service', async () => {
      const dto = {
        propertyPrice: 10_000_000,
        propertyType: PropertyType.APARTMENT_NEW,
        downPaymentAmount: 2_000_000,
        matCapitalAmount: null,
        matCapitalIncluded: false,
        mortgageTermYears: 20,
        interestRate: 10
      };

      const mockUser: AuthUser = { userId: 123456, type: 'access' };

      const result = await controller.create(dto, mockUser);

      expect(mortgageService.create).toHaveBeenCalledWith(123456, dto);
      expect(result).toEqual({ id: '42' });
    });
  });

  describe('findOne', () => {
    it('extracts userId from request and delegates to service', async () => {
      const mockUser: AuthUser = { userId: 123456, type: 'access' };

      const result = await controller.findOne(42, mockUser);

      expect(mortgageService.findById).toHaveBeenCalledWith(42, 123456);
      expect(result).toHaveProperty('monthlyPayment');
    });
  });
});
