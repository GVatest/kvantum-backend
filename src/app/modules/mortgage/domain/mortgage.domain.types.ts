export enum PropertyType {
  APARTMENT_NEW = 'apartment_in_new_building',
  APARTMENT_SECONDARY = 'apartment_in_secondary_building',
  HOUSE = 'house',
  HOUSE_WITH_LAND = 'house_with_land_plot',
  LAND_PLOT = 'land_plot',
  OTHER = 'other'
}

export interface MortgagePayment {
  totalPayment: number;
  repaymentOfMortgageBody: number;
  repaymentOfMortgageInterest: number;
  mortgageBalance: number;
}

export interface MonthlyMortgagePayments {
  [month: string]: MortgagePayment;
}

export interface MortgagePaymentSchedule {
  [year: string]: MonthlyMortgagePayments;
}

export interface MortgageCalculationResult {
  monthlyPayment: number;
  totalPayment: number;
  totalOverpaymentAmount: number;
  possibleTaxDeduction: number;
  savingsDueMotherCapital: number;
  recommendedIncome: number;
  paymentSchedule: MortgagePaymentSchedule;
}

export interface MortgageCalculationInput {
  propertyPrice: number;
  propertyType: PropertyType;
  downPaymentAmount: number;
  matCapitalAmount: number | null;
  matCapitalIncluded: boolean;
  mortgageTermYears: number;
  interestRate: number;
}
