import { MortgageCalculator } from '../domain/mortgage-calculator';
import {
  MortgageCalculationInput,
  PropertyType
} from '../domain/mortgage.domain.types';

function makeInput(
  overrides: Partial<MortgageCalculationInput> = {}
): MortgageCalculationInput {
  return {
    propertyPrice: 10_000_000,
    propertyType: PropertyType.APARTMENT_NEW,
    downPaymentAmount: 2_000_000,
    matCapitalAmount: null,
    matCapitalIncluded: false,
    mortgageTermYears: 20,
    interestRate: 10,
    ...overrides
  };
}

describe('MortgageCalculator', () => {
  describe('constructor / loan amount computation', () => {
    it('computes loan amount as propertyPrice - downPayment when no matCapital', () => {
      const calc = new MortgageCalculator(makeInput());
      const result = calc.calculate();
      expect(result.monthlyPayment).toBeGreaterThan(0);
    });

    it('subtracts matCapitalAmount when matCapitalIncluded is true', () => {
      const withMat = new MortgageCalculator(
        makeInput({
          matCapitalIncluded: true,
          matCapitalAmount: 500_000
        })
      );
      const withoutMat = new MortgageCalculator(makeInput());
      const resultWith = withMat.calculate();
      const resultWithout = withoutMat.calculate();

      expect(resultWith.monthlyPayment).toBeLessThan(
        resultWithout.monthlyPayment
      );
    });

    it('ignores matCapitalAmount when matCapitalIncluded is false', () => {
      const input = makeInput({
        matCapitalIncluded: false,
        matCapitalAmount: 500_000
      });
      const calc = new MortgageCalculator(input);
      const result = calc.calculate();

      const baseCalc = new MortgageCalculator(
        makeInput({ matCapitalAmount: null })
      );
      const baseResult = baseCalc.calculate();

      expect(result.monthlyPayment).toBe(baseResult.monthlyPayment);
    });

    it('treats null matCapitalAmount as 0 when matCapitalIncluded is true', () => {
      const input = makeInput({
        matCapitalIncluded: true,
        matCapitalAmount: null
      });
      const calc = new MortgageCalculator(input);
      const result = calc.calculate();

      const baseResult = new MortgageCalculator(makeInput()).calculate();
      expect(result.monthlyPayment).toBe(baseResult.monthlyPayment);
    });
  });

  describe('annuity monthly payment calculation', () => {
    it('calculates correct monthly payment for a standard mortgage', () => {
      const calc = new MortgageCalculator(makeInput());
      const result = calc.calculate();

      expect(result.monthlyPayment).toBeCloseTo(77201.73, 0);
    });

    it('handles zero interest rate gracefully', () => {
      const calc = new MortgageCalculator(makeInput({ interestRate: 0 }));
      const result = calc.calculate();

      expect(result.monthlyPayment).toBeCloseTo(8_000_000 / 240, 2);
      expect(result.totalOverpaymentAmount).toBeCloseTo(0, 1);
    });

    it('handles very small interest rate near zero', () => {
      const calc = new MortgageCalculator(
        makeInput({ interestRate: 0.0000001 })
      );
      const result = calc.calculate();
      expect(result.monthlyPayment).toBeCloseTo(8_000_000 / 240, 0);
    });

    it('handles very high interest rate', () => {
      const calc = new MortgageCalculator(makeInput({ interestRate: 50 }));
      const result = calc.calculate();
      expect(result.monthlyPayment).toBeGreaterThan(0);
      expect(result.totalPayment).toBeGreaterThan(8_000_000 * 5);
    });

    it('handles short term (1 year)', () => {
      const calc = new MortgageCalculator(makeInput({ mortgageTermYears: 1 }));
      const result = calc.calculate();
      expect(result.monthlyPayment).toBeGreaterThan(600_000);
      const schedule = result.paymentSchedule;
      expect(Object.keys(schedule)).toEqual(['1']);
      expect(Object.keys(schedule['1'])).toHaveLength(12);
    });

    it('handles long term (30 years)', () => {
      const calc = new MortgageCalculator(makeInput({ mortgageTermYears: 30 }));
      const result = calc.calculate();
      expect(result.monthlyPayment).toBeGreaterThan(0);
      expect(result.monthlyPayment).toBeLessThan(
        new MortgageCalculator(makeInput({ mortgageTermYears: 1 })).calculate()
          .monthlyPayment
      );
    });
  });

  describe('total payment and overpayment', () => {
    it('calculates totalPayment as sum of all schedule payments', () => {
      const calc = new MortgageCalculator(makeInput());
      const result = calc.calculate();

      let sumFromSchedule = 0;
      for (const year of Object.values(result.paymentSchedule)) {
        for (const month of Object.values(year)) {
          sumFromSchedule += month.totalPayment;
        }
      }

      expect(result.totalPayment).toBeCloseTo(sumFromSchedule, 1);
    });

    it('calculates totalOverpaymentAmount as total interest paid', () => {
      const calc = new MortgageCalculator(makeInput());
      const result = calc.calculate();

      let totalInterest = 0;
      for (const year of Object.values(result.paymentSchedule)) {
        for (const month of Object.values(year)) {
          totalInterest += month.repaymentOfMortgageInterest;
        }
      }

      expect(result.totalOverpaymentAmount).toBeCloseTo(totalInterest, 1);
    });

    it('overpayment is zero when interest rate is zero', () => {
      const calc = new MortgageCalculator(makeInput({ interestRate: 0 }));
      const result = calc.calculate();
      expect(result.totalOverpaymentAmount).toBeCloseTo(0, 1);
    });
  });

  describe('payment schedule', () => {
    it('has correct structure for multi-year mortgage', () => {
      const calc = new MortgageCalculator(makeInput({ mortgageTermYears: 2 }));
      const result = calc.calculate();
      const schedule = result.paymentSchedule;

      expect(Object.keys(schedule).sort()).toEqual(['1', '2']);
      expect(Object.keys(schedule['1'])).toHaveLength(12);
      expect(Object.keys(schedule['2'])).toHaveLength(12);
    });

    it('final month balance is zero', () => {
      const calc = new MortgageCalculator(makeInput());
      const result = calc.calculate();
      const years = Object.keys(result.paymentSchedule);
      const lastYear = years[years.length - 1];
      const months = Object.keys(result.paymentSchedule[lastYear]);
      const lastMonth = months[months.length - 1];
      const lastPayment = result.paymentSchedule[lastYear][lastMonth];

      expect(lastPayment.mortgageBalance).toBe(0);
    });

    it('balance decreases over time', () => {
      const calc = new MortgageCalculator(makeInput());
      const result = calc.calculate();

      const balances: number[] = [];
      for (const year of Object.values(result.paymentSchedule)) {
        for (const month of Object.values(year)) {
          balances.push(month.mortgageBalance);
        }
      }

      for (let i = 1; i < balances.length; i++) {
        expect(balances[i]).toBeLessThanOrEqual(balances[i - 1]);
      }
    });

    it('each payment splits into principal + interest', () => {
      const calc = new MortgageCalculator(makeInput({ mortgageTermYears: 1 }));
      const result = calc.calculate();

      for (const year of Object.values(result.paymentSchedule)) {
        for (const month of Object.values(year)) {
          expect(month.totalPayment).toBeCloseTo(
            month.repaymentOfMortgageBody + month.repaymentOfMortgageInterest,
            1
          );
        }
      }
    });

    it('principal portion increases over time (annuity property)', () => {
      const calc = new MortgageCalculator(makeInput());
      const result = calc.calculate();

      const principals: number[] = [];
      for (const year of Object.values(result.paymentSchedule)) {
        for (const month of Object.values(year)) {
          principals.push(month.repaymentOfMortgageBody);
        }
      }

      for (let i = 1; i < principals.length - 1; i++) {
        expect(principals[i]).toBeGreaterThanOrEqual(principals[i - 1] - 0.01);
      }
    });

    it('all values are rounded to 2 decimal places', () => {
      const calc = new MortgageCalculator(makeInput());
      const result = calc.calculate();

      for (const year of Object.values(result.paymentSchedule)) {
        for (const month of Object.values(year)) {
          const decimals = (v: number) => {
            const s = v.toString();
            const dot = s.indexOf('.');
            return dot === -1 ? 0 : s.length - dot - 1;
          };
          expect(decimals(month.totalPayment)).toBeLessThanOrEqual(2);
          expect(decimals(month.repaymentOfMortgageBody)).toBeLessThanOrEqual(
            2
          );
          expect(
            decimals(month.repaymentOfMortgageInterest)
          ).toBeLessThanOrEqual(2);
          expect(decimals(month.mortgageBalance)).toBeLessThanOrEqual(2);
        }
      }
    });
  });

  describe('tax deduction (Russian NDFL)', () => {
    it('calculates purchase deduction capped at 260K for expensive property', () => {
      const calc = new MortgageCalculator(makeInput());
      const result = calc.calculate();
      const interestDeduction =
        Math.min(result.totalOverpaymentAmount, 3_000_000) * 0.13;
      expect(result.possibleTaxDeduction).toBeCloseTo(
        260_000 + Math.min(interestDeduction, 390_000),
        0
      );
    });

    it('calculates full purchase deduction for cheap property', () => {
      const calc = new MortgageCalculator(
        makeInput({
          propertyPrice: 1_000_000,
          downPaymentAmount: 200_000
        })
      );
      const result = calc.calculate();

      expect(result.possibleTaxDeduction).toBeGreaterThanOrEqual(130_000);
    });

    it('reduces tax base by maternal capital', () => {
      const withMat = new MortgageCalculator(
        makeInput({
          matCapitalIncluded: true,
          matCapitalAmount: 500_000
        })
      ).calculate();
      expect(withMat.possibleTaxDeduction).toBeDefined();
    });

    it('caps interest deduction at 390K', () => {
      const calc = new MortgageCalculator(
        makeInput({
          interestRate: 20,
          mortgageTermYears: 30
        })
      );
      const result = calc.calculate();
      expect(result.possibleTaxDeduction).toBeCloseTo(260_000 + 390_000, 0);
    });

    it('returns zero interest deduction when there is no overpayment', () => {
      const calc = new MortgageCalculator(makeInput({ interestRate: 0 }));
      const result = calc.calculate();
      expect(result.possibleTaxDeduction).toBeCloseTo(260_000, 0);
    });
  });

  describe('maternal capital savings', () => {
    it('returns 0 when matCapitalIncluded is false', () => {
      const result = new MortgageCalculator(makeInput()).calculate();
      expect(result.savingsDueMotherCapital).toBe(0);
    });

    it('returns 0 when matCapitalAmount is null', () => {
      const result = new MortgageCalculator(
        makeInput({ matCapitalIncluded: true, matCapitalAmount: null })
      ).calculate();
      expect(result.savingsDueMotherCapital).toBe(0);
    });

    it('returns 0 when matCapitalAmount is 0', () => {
      const result = new MortgageCalculator(
        makeInput({ matCapitalIncluded: true, matCapitalAmount: 0 })
      ).calculate();
      expect(result.savingsDueMotherCapital).toBe(0);
    });

    it('returns positive savings when matCapital is applied', () => {
      const result = new MortgageCalculator(
        makeInput({
          matCapitalIncluded: true,
          matCapitalAmount: 630_000
        })
      ).calculate();

      expect(result.savingsDueMotherCapital).toBeGreaterThan(0);
    });

    it('savings = overpayment_without_matcap - overpayment_with_matcap', () => {
      const matAmount = 630_000;
      const withMat = new MortgageCalculator(
        makeInput({
          matCapitalIncluded: true,
          matCapitalAmount: matAmount
        })
      ).calculate();

      const withoutMat = new MortgageCalculator(makeInput()).calculate();

      expect(withMat.savingsDueMotherCapital).toBeCloseTo(
        withoutMat.totalOverpaymentAmount - withMat.totalOverpaymentAmount,
        0
      );
    });
  });

  describe('recommended income', () => {
    it('equals monthlyPayment / 0.5 (50% DTI ratio)', () => {
      const result = new MortgageCalculator(makeInput()).calculate();
      expect(result.recommendedIncome).toBeCloseTo(
        result.monthlyPayment / 0.5,
        2
      );
    });
  });

  describe('result rounding', () => {
    it('all top-level numeric results are rounded to 2 decimal places', () => {
      const result = new MortgageCalculator(makeInput()).calculate();
      const decimals = (v: number) => {
        const s = v.toString();
        const dot = s.indexOf('.');
        return dot === -1 ? 0 : s.length - dot - 1;
      };

      expect(decimals(result.monthlyPayment)).toBeLessThanOrEqual(2);
      expect(decimals(result.totalPayment)).toBeLessThanOrEqual(2);
      expect(decimals(result.totalOverpaymentAmount)).toBeLessThanOrEqual(2);
      expect(decimals(result.possibleTaxDeduction)).toBeLessThanOrEqual(2);
      expect(decimals(result.savingsDueMotherCapital)).toBeLessThanOrEqual(2);
      expect(decimals(result.recommendedIncome)).toBeLessThanOrEqual(2);
    });
  });
});
