import { createHash } from 'crypto';
import { MortgageCalculationInput } from './domain/mortgage.domain.types';

export function buildCacheKey(input: MortgageCalculationInput): string {
  const normalized = JSON.stringify({
    propertyPrice: input.propertyPrice,
    propertyType: input.propertyType,
    downPaymentAmount: input.downPaymentAmount,
    matCapitalAmount: input.matCapitalAmount,
    matCapitalIncluded: input.matCapitalIncluded,
    mortgageTermYears: input.mortgageTermYears,
    interestRate: input.interestRate
  });
  const hash = createHash('sha256').update(normalized).digest('hex');
  return `mortgage:calc:${hash}`;
}
