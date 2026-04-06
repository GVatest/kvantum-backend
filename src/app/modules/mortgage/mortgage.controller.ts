import {
  Controller,
  Post,
  Get,
  Body,
  Param,
  UseGuards,
  ParseIntPipe
} from '@nestjs/common';
import { MortgageService } from './mortgage.service';
import { CreateMortgageProfileDto } from './dto/create-mortgage-profile.dto';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { AuthUser } from '../auth/types/auth-user.type';

@Controller('mortgage-profiles')
@UseGuards(JwtAuthGuard)
export class MortgageController {
  constructor(private readonly mortgageService: MortgageService) {}

  @Post()
  async create(
    @Body() dto: CreateMortgageProfileDto,
    @CurrentUser() user: AuthUser
  ) {
    return this.mortgageService.create(user.userId, dto);
  }

  @Get(':id')
  async findOne(
    @Param('id', ParseIntPipe) id: number,
    @CurrentUser() user: AuthUser
  ) {
    return this.mortgageService.findById(id, user.userId);
  }
}
