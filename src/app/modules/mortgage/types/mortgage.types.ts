import { MortgageCalculationInput } from '../domain/mortgage.domain.types';

export interface MortgageCalculationJobData {
  profileId: number;
  input: MortgageCalculationInput;
}
