import {
  IsNumber,
  IsEnum,
  IsOptional,
  IsBoolean,
  IsInt,
  Min,
  ValidationOptions,
  ValidationArguments,
  registerDecorator,
  Max
} from 'class-validator';
import { PropertyType } from '../domain/mortgage.domain.types';

function IsLoanAmountPositive(validationOptions?: ValidationOptions) {
  return function (object: object, propertyName: string) {
    registerDecorator({
      name: 'isLoanAmountPositive',
      target: object.constructor,
      propertyName,
      options: validationOptions,
      validator: {
        validate(_: unknown, args: ValidationArguments) {
          const dto = args.object as CreateMortgageProfileDto;
          const matCapital = dto.matCapitalIncluded
            ? (dto.matCapitalAmount ?? 0)
            : 0;
          const loanAmount =
            dto.propertyPrice - dto.downPaymentAmount - matCapital;
          return loanAmount > 0;
        },
        defaultMessage() {
          return 'Loan amount must be greater than 0. The sum of down payment and maternal capital must be less than the property price.';
        }
      }
    });
  };
}

export class CreateMortgageProfileDto {
  @IsNumber()
  @Min(1)
  @IsLoanAmountPositive()
  propertyPrice: number;

  @IsEnum(PropertyType)
  propertyType: PropertyType;

  @IsNumber()
  @Min(0)
  downPaymentAmount: number;

  @IsOptional()
  @IsNumber()
  @Min(0)
  matCapitalAmount: number | null;

  @IsBoolean()
  matCapitalIncluded: boolean;

  @IsInt()
  @Min(1)
  @Max(50)
  mortgageTermYears: number;

  @IsNumber()
  @Min(0)
  @Max(100)
  interestRate: number;
}
