import {
  MortgageCalculationInput,
  MortgageCalculationResult,
  MortgagePaymentSchedule
} from './mortgage.domain.types';

function round2(value: number): number {
  return Math.round(value * 100) / 100;
}

export class MortgageCalculator {
  private readonly loanAmount: number;
  private readonly totalMonths: number;
  private readonly monthlyRate: number;

  constructor(private readonly input: MortgageCalculationInput) {
    const matCapital = input.matCapitalIncluded
      ? (input.matCapitalAmount ?? 0)
      : 0;
    this.loanAmount =
      input.propertyPrice - input.downPaymentAmount - matCapital;
    this.totalMonths = input.mortgageTermYears * 12;
    this.monthlyRate = input.interestRate / 12 / 100;
  }

  calculate(): MortgageCalculationResult {
    const monthlyPayment = this.calcMonthlyPayment(this.loanAmount);
    const schedule = this.buildSchedule(monthlyPayment);
    let totalPayment = 0;
    let totalInterest = 0;

    for (const year of Object.values(schedule)) {
      for (const month of Object.values(year)) {
        totalPayment += month.totalPayment;
        totalInterest += month.repaymentOfMortgageInterest;
      }
    }

    const totalOverpaymentAmount = totalInterest;

    return {
      monthlyPayment: round2(monthlyPayment),
      totalPayment: round2(totalPayment),
      totalOverpaymentAmount: round2(totalOverpaymentAmount),
      possibleTaxDeduction: round2(
        this.calcTaxDeduction(totalOverpaymentAmount)
      ),
      savingsDueMotherCapital: round2(
        this.calcMatCapitalSavings(totalOverpaymentAmount)
      ),
      recommendedIncome: round2(monthlyPayment / 0.5),
      paymentSchedule: schedule
    };
  }

  private calcMonthlyPayment(loanAmount: number): number {
    if (Math.abs(this.monthlyRate) < 1e-10) {
      return loanAmount / this.totalMonths;
    }

    const power = Math.pow(1 + this.monthlyRate, this.totalMonths);
    return (loanAmount * this.monthlyRate * power) / (power - 1);
  }

  private calcTaxDeduction(totalOverpaymentAmount: number): number {
    const matCapital = this.input.matCapitalIncluded
      ? (this.input.matCapitalAmount ?? 0)
      : 0;

    const taxBase = this.input.propertyPrice - matCapital;

    let purchaseDeduction = Math.min(taxBase, 2_000_000) * 0.13;
    purchaseDeduction = Math.min(purchaseDeduction, 260_000);

    let interestDeduction = Math.min(totalOverpaymentAmount, 3_000_000) * 0.13;
    interestDeduction = Math.min(interestDeduction, 390_000);

    return purchaseDeduction + interestDeduction;
  }

  private calcMatCapitalSavings(totalOverpaymentAmount: number): number {
    if (
      !this.input.matCapitalIncluded ||
      !this.input.matCapitalAmount ||
      this.input.matCapitalAmount <= 0
    ) {
      return 0;
    }

    const loanWithoutMatCapital =
      this.input.propertyPrice - this.input.downPaymentAmount;
    const monthlyPaymentWithout = this.calcMonthlyPayment(
      loanWithoutMatCapital
    );
    const totalPaymentWithout = monthlyPaymentWithout * this.totalMonths;
    const overpaymentWithout = totalPaymentWithout - loanWithoutMatCapital;

    return overpaymentWithout - totalOverpaymentAmount;
  }

  private buildSchedule(monthlyPayment: number): MortgagePaymentSchedule {
    let balance = this.loanAmount;
    const schedule: MortgagePaymentSchedule = {};

    for (let i = 0; i < this.totalMonths; i++) {
      let interestForMonth = balance * this.monthlyRate;
      let principalForMonth = monthlyPayment - interestForMonth;
      let totalMonthPayment = monthlyPayment;

      if (i === this.totalMonths - 1) {
        principalForMonth = balance;
        interestForMonth = balance * this.monthlyRate;
        totalMonthPayment = principalForMonth + interestForMonth;
      }

      balance -= principalForMonth;
      if (balance < 1e-8) balance = 0;

      const yearKey = String(Math.floor(i / 12) + 1);
      const monthKey = String((i % 12) + 1);

      if (!schedule[yearKey]) schedule[yearKey] = {};
      schedule[yearKey][monthKey] = {
        totalPayment: round2(totalMonthPayment),
        repaymentOfMortgageBody: round2(principalForMonth),
        repaymentOfMortgageInterest: round2(interestForMonth),
        mortgageBalance: round2(balance)
      };
    }

    return schedule;
  }
}
