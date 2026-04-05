import { validate } from 'class-validator';
import { plainToInstance } from 'class-transformer';
import { CreateMortgageProfileDto } from '../dto/create-mortgage-profile.dto';
import { PropertyType } from '../domain/mortgage.domain.types';

function makeDto(
  overrides: Partial<Record<string, unknown>> = {}
): CreateMortgageProfileDto {
  const plain = {
    propertyPrice: 10_000_000,
    propertyType: PropertyType.APARTMENT_NEW,
    downPaymentAmount: 2_000_000,
    matCapitalAmount: null,
    matCapitalIncluded: false,
    mortgageTermYears: 20,
    interestRate: 10,
    ...overrides
  };
  return plainToInstance(CreateMortgageProfileDto, plain);
}

async function expectValid(dto: CreateMortgageProfileDto) {
  const errors = await validate(dto);
  expect(errors).toHaveLength(0);
}

async function expectInvalid(
  dto: CreateMortgageProfileDto,
  properties?: string[]
) {
  const errors = await validate(dto);
  expect(errors.length).toBeGreaterThan(0);
  if (properties) {
    const errorProps = errors.map(e => e.property);
    for (const prop of properties) {
      expect(errorProps).toContain(prop);
    }
  }
}

describe('CreateMortgageProfileDto', () => {
  describe('valid inputs', () => {
    it('accepts a valid standard input', async () => {
      await expectValid(makeDto());
    });

    it('accepts valid input with matCapital', async () => {
      await expectValid(
        makeDto({
          matCapitalIncluded: true,
          matCapitalAmount: 630_000
        })
      );
    });

    it('accepts zero down payment', async () => {
      await expectValid(makeDto({ downPaymentAmount: 0 }));
    });

    it('accepts zero interest rate', async () => {
      await expectValid(makeDto({ interestRate: 0 }));
    });

    it('accepts all property types', async () => {
      for (const type of Object.values(PropertyType)) {
        await expectValid(makeDto({ propertyType: type }));
      }
    });
  });

  describe('propertyPrice', () => {
    it('rejects missing propertyPrice', async () => {
      const dto = makeDto();
      delete (dto as any).propertyPrice;
      await expectInvalid(dto, ['propertyPrice']);
    });

    it('rejects non-numeric propertyPrice', async () => {
      await expectInvalid(makeDto({ propertyPrice: 'abc' }), ['propertyPrice']);
    });

    it('rejects propertyPrice less than 1', async () => {
      await expectInvalid(makeDto({ propertyPrice: 0 }), ['propertyPrice']);
    });

    it('rejects negative propertyPrice', async () => {
      await expectInvalid(makeDto({ propertyPrice: -100 }), ['propertyPrice']);
    });
  });

  describe('propertyType', () => {
    it('rejects invalid enum value', async () => {
      await expectInvalid(makeDto({ propertyType: 'invalid_type' }), [
        'propertyType'
      ]);
    });

    it('rejects missing propertyType', async () => {
      const dto = makeDto();
      delete (dto as any).propertyType;
      await expectInvalid(dto, ['propertyType']);
    });
  });

  describe('downPaymentAmount', () => {
    it('rejects negative downPaymentAmount', async () => {
      await expectInvalid(makeDto({ downPaymentAmount: -1 }), [
        'downPaymentAmount'
      ]);
    });

    it('rejects non-numeric downPaymentAmount', async () => {
      await expectInvalid(makeDto({ downPaymentAmount: 'abc' }), [
        'downPaymentAmount'
      ]);
    });
  });

  describe('matCapitalAmount', () => {
    it('accepts null matCapitalAmount', async () => {
      await expectValid(makeDto({ matCapitalAmount: null }));
    });

    it('accepts valid positive matCapitalAmount', async () => {
      await expectValid(makeDto({ matCapitalAmount: 630_000 }));
    });

    it('rejects negative matCapitalAmount', async () => {
      await expectInvalid(makeDto({ matCapitalAmount: -1 }), [
        'matCapitalAmount'
      ]);
    });
  });

  describe('matCapitalIncluded', () => {
    it('rejects non-boolean matCapitalIncluded', async () => {
      await expectInvalid(makeDto({ matCapitalIncluded: 'yes' }), [
        'matCapitalIncluded'
      ]);
    });

    it('rejects missing matCapitalIncluded', async () => {
      const dto = makeDto();
      delete (dto as any).matCapitalIncluded;
      await expectInvalid(dto, ['matCapitalIncluded']);
    });
  });

  describe('mortgageTermYears', () => {
    it('rejects non-integer mortgageTermYears', async () => {
      await expectInvalid(makeDto({ mortgageTermYears: 5.5 }), [
        'mortgageTermYears'
      ]);
    });

    it('rejects zero mortgageTermYears', async () => {
      await expectInvalid(makeDto({ mortgageTermYears: 0 }), [
        'mortgageTermYears'
      ]);
    });

    it('rejects negative mortgageTermYears', async () => {
      await expectInvalid(makeDto({ mortgageTermYears: -1 }), [
        'mortgageTermYears'
      ]);
    });
  });

  describe('interestRate', () => {
    it('rejects negative interestRate', async () => {
      await expectInvalid(makeDto({ interestRate: -1 }), ['interestRate']);
    });

    it('rejects non-numeric interestRate', async () => {
      await expectInvalid(makeDto({ interestRate: 'abc' }), ['interestRate']);
    });
  });

  describe('custom IsLoanAmountPositive validator', () => {
    it('rejects when downPayment equals propertyPrice', async () => {
      await expectInvalid(
        makeDto({
          propertyPrice: 5_000_000,
          downPaymentAmount: 5_000_000
        }),
        ['propertyPrice']
      );
    });

    it('rejects when downPayment + matCapital >= propertyPrice', async () => {
      await expectInvalid(
        makeDto({
          propertyPrice: 5_000_000,
          downPaymentAmount: 3_000_000,
          matCapitalIncluded: true,
          matCapitalAmount: 2_000_000
        }),
        ['propertyPrice']
      );
    });

    it('accepts when downPayment + matCapital < propertyPrice', async () => {
      await expectValid(
        makeDto({
          propertyPrice: 5_000_000,
          downPaymentAmount: 2_000_000,
          matCapitalIncluded: true,
          matCapitalAmount: 1_000_000
        })
      );
    });

    it('ignores matCapital when not included for loan amount check', async () => {
      await expectValid(
        makeDto({
          propertyPrice: 5_000_000,
          downPaymentAmount: 4_000_000,
          matCapitalIncluded: false,
          matCapitalAmount: 3_000_000
        })
      );
    });
  });
});
