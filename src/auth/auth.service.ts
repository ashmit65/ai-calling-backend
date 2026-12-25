import { Injectable, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PrismaService } from '../prisma/prisma.service';
import * as bcrypt from 'bcryptjs';
import * as jwt from 'jsonwebtoken';
import { AuthUser, JwtPayload } from './auth.types';

@Injectable()
export class AuthService {
  constructor(private readonly prisma: PrismaService, private readonly config: ConfigService) {}

  async login(email: string, password: string) {
    const user = await this.prisma.user.findUnique({ where: { email: email.toLowerCase().trim() } });
    if (!user || !user.active || !(await bcrypt.compare(password, user.passwordHash))) {
      throw new UnauthorizedException('Invalid email or password');
    }
    const safeUser: AuthUser = { id: user.id, email: user.email, name: user.name, role: user.role, clientId: user.clientId };
    return { accessToken: this.sign(safeUser), user: safeUser };
  }

  verify(token: string): JwtPayload {
    try { return jwt.verify(token, this.secret()) as JwtPayload; }
    catch { throw new UnauthorizedException('Invalid or expired token'); }
  }

  private sign(user: AuthUser) { return jwt.sign(user, this.secret(), { expiresIn: this.config.get<string>('JWT_EXPIRES_IN') || '24h' } as jwt.SignOptions); }
  private secret() {
    const secret = this.config.get<string>('JWT_SECRET');
    if (!secret) throw new Error('JWT_SECRET is not configured');
    return secret;
  }
}
