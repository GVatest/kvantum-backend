import { Module } from '@nestjs/common';
import { BullModule } from '@nestjs/bull';
import { MortgageController } from './mortgage.controller';
import { MortgageService } from './mortgage.service';
import { MortgageProcessor } from './mortgage.processor';

@Module({
  imports: [
    BullModule.registerQueue({
      name: 'mortgage-calculation',
      defaultJobOptions: {
        attempts: 3,
        backoff: { type: 'exponential', delay: 2000 },
        timeout: 30_000,
        removeOnComplete: { count: 1000 },
        removeOnFail: { count: 5000 }
      }
    })
  ],
  controllers: [MortgageController],
  providers: [MortgageService, MortgageProcessor]
})
export class MortgageModule {}
