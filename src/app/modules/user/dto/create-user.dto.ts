import { IsString, IsNotEmpty, IsOptional, IsInt } from 'class-validator';

export class CreateUserDto {
  @IsInt()
  @IsNotEmpty()
  tgId: number;

  @IsOptional()
  @IsString()
  username: string | null;

  @IsOptional()
  @IsString()
  firstName: string | null;

  @IsOptional()
  @IsString()
  lastName: string | null;

  @IsOptional()
  @IsString()
  langCode: string | null;
}
