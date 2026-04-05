import {
  Inject,
  Injectable,
  ConflictException,
  NotFoundException,
  HttpException,
  HttpStatus
} from '@nestjs/common';
import { CACHE_MANAGER } from '@nestjs/cache-manager';
import { InjectQueue } from '@nestjs/bull';
import { Queue } from 'bull';
import { Cache } from 'cache-manager';
import { and, eq } from 'drizzle-orm';
import { Database } from '../../../database/schema';
import { CreateMortgageProfileDto } from './dto/create-mortgage-profile.dto';
import {
  mortgageProfiles,
  buildProfileHash
} from './schemas/mortgage-profiles';
import { mortgageCalculations } from './schemas/mortgage-calculations';
import { MortgageCalculationResult } from './domain/mortgage.domain.types';
import { buildCacheKey } from './mortgage.util';
import { MortgageCalculationJobData } from './types/mortgage.types';

@Injectable()
export class MortgageService {
  constructor(
    @Inject('DATABASE') private readonly db: Database,
    @Inject(CACHE_MANAGER) private readonly cacheManager: Cache,
    @InjectQueue('mortgage-calculation')
    private readonly calculationQueue: Queue<MortgageCalculationJobData>
  ) {}

  async create(userId: number, dto: CreateMortgageProfileDto) {
    const hash = buildProfileHash({ userId, ...dto });

    const existing = await this.db
      .select()
      .from(mortgageProfiles)
      .where(eq(mortgageProfiles.hash, hash));

    if (existing.length > 0) {
      throw new ConflictException(
        'Mortgage profile with identical parameters already exists'
      );
    }

    const [result] = await this.db
      .insert(mortgageProfiles)
      .values({
        userId,
        propertyPrice: String(dto.propertyPrice),
        propertyType: dto.propertyType,
        downPaymentAmount: String(dto.downPaymentAmount),
        matCapitalAmount:
          dto.matCapitalAmount !== null ? String(dto.matCapitalAmount) : null,
        matCapitalIncluded: dto.matCapitalIncluded,
        mortgageTermYears: dto.mortgageTermYears,
        interestRate: String(dto.interestRate),
        hash
      })
      .$returningId();
    const profileId = result.id;

    const cacheKey = buildCacheKey(dto);
    const cached = await this.cacheManager.get<string>(cacheKey);

    if (cached) {
      const calcResult: MortgageCalculationResult = JSON.parse(cached);
      await this.db.insert(mortgageCalculations).values({
        mortgageProfileId: profileId,
        monthlyPayment: String(calcResult.monthlyPayment),
        totalPayment: String(calcResult.totalPayment),
        totalOverpaymentAmount: String(calcResult.totalOverpaymentAmount),
        possibleTaxDeduction: String(calcResult.possibleTaxDeduction),
        savingsDueMotherCapital: String(calcResult.savingsDueMotherCapital),
        recommendedIncome: String(calcResult.recommendedIncome),
        paymentSchedule: JSON.stringify(calcResult.paymentSchedule)
      });
    } else {
      await this.calculationQueue.add({
        profileId,
        input: dto
      });
    }

    return { id: String(profileId) };
  }

  async findById(id: number, userId: number) {
    const [profile] = await this.db
      .select()
      .from(mortgageProfiles)
      .where(
        and(eq(mortgageProfiles.id, id), eq(mortgageProfiles.userId, userId))
      );

    if (!profile) {
      throw new NotFoundException('Mortgage profile not found');
    }

    const [calculation] = await this.db
      .select()
      .from(mortgageCalculations)
      .where(eq(mortgageCalculations.mortgageProfileId, id));

    if (!calculation) {
      throw new HttpException({ status: 'pending' }, HttpStatus.ACCEPTED);
    }

    return {
      monthlyPayment: calculation.monthlyPayment,
      totalPayment: calculation.totalPayment,
      totalOverpaymentAmount: calculation.totalOverpaymentAmount,
      possibleTaxDeduction: calculation.possibleTaxDeduction,
      savingsDueMotherCapital: calculation.savingsDueMotherCapital,
      recommendedIncome: calculation.recommendedIncome,
      mortgagePaymentSchedule: JSON.parse(calculation.paymentSchedule)
    };
  }
}
