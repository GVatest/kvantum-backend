import { Inject, Injectable } from '@nestjs/common';
import { eq } from 'drizzle-orm';
import { type User, users } from './schemas/users';
import { Database } from '../../../database/schema';
import { CreateUserDto } from './dto/create-user.dto';

@Injectable()
export class UsersService {
  constructor(@Inject('DATABASE') private readonly db: Database) {}

  async findOrCreate(dto: CreateUserDto): Promise<User> {
    const now = new Date();

    await this.db
      .insert(users)
      .values(dto)
      .onDuplicateKeyUpdate({
        set: {
          username: dto.username,
          firstName: dto.firstName,
          lastName: dto.lastName,
          langCode: dto.langCode
        }
      });

    return {
      tgId: dto.tgId,
      username: dto.username,
      firstName: dto.firstName,
      lastName: dto.lastName,
      langCode: dto.langCode,
      isActive: true,
      createdAt: now,
      updatedAt: now
    };
  }

  async findByTgId(tgId: number): Promise<User | null> {
    const [user] = await this.db
      .select()
      .from(users)
      .where(eq(users.tgId, tgId));
    return user || null;
  }
}
