import {
  OnQueueFailed,
  OnQueueStalled,
  Process,
  Processor
} from '@nestjs/bull';
import { Inject, Logger } from '@nestjs/common';
import { CACHE_MANAGER } from '@nestjs/cache-manager';
import { Job } from 'bull';
import { Cache } from 'cache-manager';
import { Database } from '../../../database/schema';
import { MortgageCalculator } from './domain/mortgage-calculator';
import { mortgageCalculations } from './schemas/mortgage-calculations';
import { buildCacheKey } from './mortgage.util';
import { MortgageCalculationJobData } from './types/mortgage.types';

@Processor('mortgage-calculation')
export class MortgageProcessor {
  private readonly logger = new Logger(MortgageProcessor.name);

  constructor(
    @Inject('DATABASE') private readonly db: Database,
    @Inject(CACHE_MANAGER) private readonly cacheManager: Cache
  ) {}

  @Process()
  async handleCalculation(job: Job<MortgageCalculationJobData>) {
    const { profileId, input } = job.data;

    const result = new MortgageCalculator(input).calculate();

    await this.db.insert(mortgageCalculations).values({
      mortgageProfileId: profileId,
      monthlyPayment: String(result.monthlyPayment),
      totalPayment: String(result.totalPayment),
      totalOverpaymentAmount: String(result.totalOverpaymentAmount),
      possibleTaxDeduction: String(result.possibleTaxDeduction),
      savingsDueMotherCapital: String(result.savingsDueMotherCapital),
      recommendedIncome: String(result.recommendedIncome),
      paymentSchedule: JSON.stringify(result.paymentSchedule)
    });

    const cacheKey = buildCacheKey(input);
    await this.cacheManager.set(cacheKey, JSON.stringify(result), 86400);

    return result;
  }

  @OnQueueFailed()
  onFailed(job: Job<MortgageCalculationJobData>, error: Error) {
    this.logger.error(
      `Job ${job.id} failed (attempt ${job.attemptsMade}/${job.opts.attempts}): ${error.message}`
    );
  }

  @OnQueueStalled()
  onStalled(jobId: number) {
    this.logger.warn(`Job ${jobId} stalled`);
  }
}
