import { Inject, Injectable, UnauthorizedException } from "@nestjs/common";
import { JwtService } from "@nestjs/jwt";
import { ConfigService } from "@nestjs/config";
import { createHash, randomUUID } from "crypto";
import { eq } from "drizzle-orm";
import {
  validate,
  parse,
  deepSnakeToCamelObjKeys,
} from "@tma.js/init-data-node";
import { Database } from "../../../database/schema";
import { refreshTokens } from "./schemas/refresh-tokens";
import { UsersService } from "../user/users.service";
import type { StringValue } from "ms";

interface ParsedTelegramUser {
  id: number;
  username?: string;
  firstName?: string;
  lastName?: string;
  languageCode?: string;
}

function parseDuration(duration: string): number {
  const match = duration.match(/^(\d+)([dhms])$/);
  if (!match) return 7 * 24 * 60 * 60 * 1000;
  const value = parseInt(match[1]);
  const unit = match[2];
  switch (unit) {
    case "d":
      return value * 24 * 60 * 60 * 1000;
    case "h":
      return value * 60 * 60 * 1000;
    case "m":
      return value * 60 * 1000;
    case "s":
      return value * 1000;
    default:
      return 7 * 24 * 60 * 60 * 1000;
  }
}

function hashToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

@Injectable()
export class AuthService {
  private readonly accessExpiry: StringValue;
  private readonly refreshExpiry: StringValue;
  private readonly refreshExpiresMs: number;
  private readonly refreshSecret: string;
  private readonly botToken: string;

  constructor(
    @Inject("DATABASE") private readonly db: Database,
    private readonly jwtService: JwtService,
    private readonly configService: ConfigService,
    private readonly usersService: UsersService,
  ) {
    this.botToken = this.configService.get<string>("TELEGRAM_BOT_TOKEN")!;
    this.accessExpiry = this.configService.get<string>(
      "JWT_ACCESS_EXPIRY",
    ) as StringValue;
    this.refreshExpiry = this.configService.get<string>(
      "JWT_REFRESH_EXPIRY",
    ) as StringValue;
    this.refreshExpiresMs = parseDuration(this.refreshExpiry);
    this.refreshSecret = this.configService.get<string>("JWT_REFRESH_SECRET")!;
  }

  validateTelegramInitData(initData: string): ParsedTelegramUser {
    try {
      validate(initData, this.botToken, { expiresIn: 3600 });
    } catch {
      throw new UnauthorizedException("Invalid or expired initData");
    }

    const parsed = deepSnakeToCamelObjKeys(parse(initData));

    if (!parsed.user) {
      throw new UnauthorizedException("Missing user in initData");
    }

    return parsed.user as ParsedTelegramUser;
  }

  async login(initData: string): Promise<{
    accessToken: string;
    refreshToken: string;
    refreshExpiresMs: number;
  }> {
    const telegramUser = this.validateTelegramInitData(initData);

    const user = await this.usersService.findOrCreate({
      tgId: telegramUser.id,
      username: telegramUser.username || null,
      firstName: telegramUser.firstName || null,
      lastName: telegramUser.lastName || null,
      langCode: telegramUser.languageCode || null,
    });

    return this.issueTokenPair(user.tgId);
  }

  async refresh(refreshToken: string): Promise<{
    accessToken: string;
    refreshToken: string;
    refreshExpiresMs: number;
  }> {
    try {
      this.jwtService.verify(refreshToken, {
        secret: this.refreshSecret,
      });
    } catch {
      throw new UnauthorizedException("Invalid refresh token");
    }

    const tokenHash = hashToken(refreshToken);

    const result = await this.db.transaction(async (tx) => {
      const [tokenRecord] = await tx
        .select()
        .from(refreshTokens)
        .where(eq(refreshTokens.tokenHash, tokenHash));

      if (!tokenRecord) {
        throw new UnauthorizedException("Invalid refresh token");
      }

      await tx
        .delete(refreshTokens)
        .where(eq(refreshTokens.id, tokenRecord.id));

      return tokenRecord;
    });

    const user = await this.usersService.findByTgId(result.userId);
    if (!user) {
      throw new UnauthorizedException("User not found");
    }

    return this.issueTokenPair(user.tgId);
  }

  private async issueTokenPair(tgId: number): Promise<{
    accessToken: string;
    refreshToken: string;
    refreshExpiresMs: number;
  }> {
    const accessToken = this.jwtService.sign(
      { sub: tgId, type: "user" },
      { expiresIn: this.accessExpiry },
    );

    const refreshToken = this.jwtService.sign(
      { jti: randomUUID() },
      { secret: this.refreshSecret, expiresIn: this.refreshExpiry },
    );

    const expiresAt = new Date(Date.now() + this.refreshExpiresMs);

    await this.db.insert(refreshTokens).values({
      tokenHash: hashToken(refreshToken),
      userId: tgId,
      expiresAt,
    });

    return {
      accessToken,
      refreshToken,
      refreshExpiresMs: this.refreshExpiresMs,
    };
  }

  async logout(refreshToken: string): Promise<void> {
    const tokenHash = hashToken(refreshToken);
    await this.db
      .delete(refreshTokens)
      .where(eq(refreshTokens.tokenHash, tokenHash));
  }
}
