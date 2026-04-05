import {
  Controller,
  Get,
  UseGuards,
  Req,
  NotFoundException
} from '@nestjs/common';
import { Request } from 'express';
import { UsersService } from './users.service';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';

@Controller('users')
export class UsersController {
  constructor(private readonly service: UsersService) {}

  @Get('me')
  @UseGuards(JwtAuthGuard)
  async getMe(@Req() req: Request) {
    const userId = (req as any).user.userId;
    const user = await this.service.findByTgId(userId);
    if (!user) {
      throw new NotFoundException('User not found');
    }
    return user;
  }
}
