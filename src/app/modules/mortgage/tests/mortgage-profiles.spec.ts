import { createHash } from 'crypto';
import { buildProfileHash } from '../schemas/mortgage-profiles';

describe('buildProfileHash', () => {
  const params = {
    userId: 123456,
    propertyPrice: 10_000_000,
    propertyType: 'apartment_in_new_building',
    downPaymentAmount: 2_000_000,
    matCapitalAmount: null,
    matCapitalIncluded: false,
    mortgageTermYears: 20,
    interestRate: 10
  };

  it('returns a 64-character hex string', () => {
    const hash = buildProfileHash(params);
    expect(hash).toMatch(/^[a-f0-9]{64}$/);
  });

  it('is deterministic for same input', () => {
    expect(buildProfileHash(params)).toBe(buildProfileHash({ ...params }));
  });

  it('differs when userId changes', () => {
    const hash1 = buildProfileHash(params);
    const hash2 = buildProfileHash({ ...params, userId: 999 });
    expect(hash1).not.toBe(hash2);
  });

  it('normalizes numeric values to strings', () => {
    const hash1 = buildProfileHash(params);
    const hash2 = buildProfileHash({
      ...params,
      propertyPrice: '10000000' as any,
      downPaymentAmount: '2000000' as any,
      interestRate: '10' as any
    });
    expect(hash1).toBe(hash2);
  });

  it('handles null matCapitalAmount', () => {
    const hash = buildProfileHash(params);
    expect(hash).toBeDefined();

    const normalized = JSON.stringify({
      userId: String(params.userId),
      propertyPrice: String(params.propertyPrice),
      propertyType: params.propertyType,
      downPaymentAmount: String(params.downPaymentAmount),
      matCapitalAmount: null,
      matCapitalIncluded: params.matCapitalIncluded,
      mortgageTermYears: params.mortgageTermYears,
      interestRate: String(params.interestRate)
    });
    const expected = createHash('sha256').update(normalized).digest('hex');
    expect(hash).toBe(expected);
  });

  it('handles non-null matCapitalAmount', () => {
    const paramsWithMat = { ...params, matCapitalAmount: 630_000 };
    const hash = buildProfileHash(paramsWithMat);

    const normalized = JSON.stringify({
      userId: String(paramsWithMat.userId),
      propertyPrice: String(paramsWithMat.propertyPrice),
      propertyType: paramsWithMat.propertyType,
      downPaymentAmount: String(paramsWithMat.downPaymentAmount),
      matCapitalAmount: String(630_000),
      matCapitalIncluded: paramsWithMat.matCapitalIncluded,
      mortgageTermYears: paramsWithMat.mortgageTermYears,
      interestRate: String(paramsWithMat.interestRate)
    });
    const expected = createHash('sha256').update(normalized).digest('hex');
    expect(hash).toBe(expected);
  });
});
