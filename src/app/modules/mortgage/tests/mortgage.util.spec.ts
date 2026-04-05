import { createHash } from 'crypto';
import { buildCacheKey } from '../mortgage.util';
import { PropertyType } from '../domain/mortgage.domain.types';
import { MortgageCalculationInput } from '../domain/mortgage.domain.types';

describe('buildCacheKey', () => {
  const input: MortgageCalculationInput = {
    propertyPrice: 10_000_000,
    propertyType: PropertyType.APARTMENT_NEW,
    downPaymentAmount: 2_000_000,
    matCapitalAmount: null,
    matCapitalIncluded: false,
    mortgageTermYears: 20,
    interestRate: 10
  };

  it('returns a string prefixed with mortgage:calc:', () => {
    const key = buildCacheKey(input);
    expect(key).toMatch(/^mortgage:calc:[a-f0-9]{64}$/);
  });

  it('produces deterministic output for same input', () => {
    const key1 = buildCacheKey(input);
    const key2 = buildCacheKey({ ...input });
    expect(key1).toBe(key2);
  });

  it('produces different keys for different inputs', () => {
    const key1 = buildCacheKey(input);
    const key2 = buildCacheKey({ ...input, propertyPrice: 5_000_000 });
    expect(key1).not.toBe(key2);
  });

  it('generates correct SHA-256 hash of normalized JSON', () => {
    const normalized = JSON.stringify({
      propertyPrice: input.propertyPrice,
      propertyType: input.propertyType,
      downPaymentAmount: input.downPaymentAmount,
      matCapitalAmount: input.matCapitalAmount,
      matCapitalIncluded: input.matCapitalIncluded,
      mortgageTermYears: input.mortgageTermYears,
      interestRate: input.interestRate
    });
    const expectedHash = createHash('sha256').update(normalized).digest('hex');
    expect(buildCacheKey(input)).toBe(`mortgage:calc:${expectedHash}`);
  });

  it('differentiates matCapitalIncluded true vs false', () => {
    const key1 = buildCacheKey(input);
    const key2 = buildCacheKey({ ...input, matCapitalIncluded: true });
    expect(key1).not.toBe(key2);
  });
});
