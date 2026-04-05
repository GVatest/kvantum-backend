import {
  Controller,
  Post,
  Get,
  Body,
  Param,
  Req,
  UseGuards,
  ParseIntPipe
} from '@nestjs/common';
import { MortgageService } from './mortgage.service';
import { CreateMortgageProfileDto } from './dto/create-mortgage-profile.dto';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { Request } from 'express';

@Controller('mortgage-profiles')
@UseGuards(JwtAuthGuard)
export class MortgageController {
  constructor(private readonly mortgageService: MortgageService) {}

  @Post()
  async create(@Body() dto: CreateMortgageProfileDto, @Req() req: Request) {
    const userId = (req as any).user.userId;
    return this.mortgageService.create(userId, dto);
  }

  @Get(':id')
  async findOne(@Param('id', ParseIntPipe) id: number, @Req() req: Request) {
    const userId = (req as any).user.userId;
    return this.mortgageService.findById(id, userId);
  }
}
