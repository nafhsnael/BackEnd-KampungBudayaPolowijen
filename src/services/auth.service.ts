import { LoginDTO, GoogleLoginDTO, RegisterDTO } from '../dtos/auth.dto';
import { IUserRepository } from '../repositories/user.repository.interface';
import { AppError, ConflictError, UnauthorizedError } from '../errors/app.error';
import { PasswordUtil } from '../utils/password.util';
import { JwtUtil } from '../utils/jwt.util';
import { TokenRepository } from '../repositories/token.repository';

export interface AuthResponseData {
  user: {
    id: string;
    email: string;
    username?: string;
    fullName: string;
    role: 'user' | 'admin';
    access?: 'user' | 'admin';
    roleTitle?: string;
    status?: 'Aktif' | 'Suspended';
    avatarUrl?: string;
  };
  accessToken: string;
}

export class AuthService {
  constructor(
    private readonly userRepository: IUserRepository,
    private readonly tokenRepository = new TokenRepository()
  ) {}

  /**
   * Standard Login with Email and Password
   */
  async login(dto: LoginDTO, adminOnly = false): Promise<AuthResponseData> {
    const identifier = dto.email.trim();
    let user = await this.userRepository.findByEmail(identifier);

    // Fallback: juga dukung login menggunakan username jika user memasukkan username
    if (!user) {
      user = await this.userRepository.findByUsername(identifier);
    }

    if (!user || !user.password) {
      throw new UnauthorizedError('Invalid email or password');
    }

    const isPasswordValid = await PasswordUtil.compare(dto.password, user.password);

    if (!isPasswordValid) {
      throw new UnauthorizedError('Invalid email or password');
    }

    if (adminOnly) {
      if (user.role !== 'admin') {
        throw new UnauthorizedError('Akun ini tidak memiliki hak akses administrator');
      }
      if (user.status !== 'Aktif') {
        throw new UnauthorizedError('Akun administrator sedang tidak aktif (Suspended). Silakan hubungi administrator.');
      }
    }

    if (user.status === 'Suspended') {
      throw new UnauthorizedError('Akun Anda sedang dinonaktifkan (Suspended). Silakan hubungi administrator.');
    }

    const accessToken = JwtUtil.generateToken({
      userId: user.id,
      email: user.email,
      fullName: user.fullName,
      role: user.role ?? 'user',
    });

    return {
      user: {
        id: user.id,
        email: user.email,
        username: user.username,
        fullName: user.fullName,
        role: user.role ?? 'user',
        access: user.role ?? 'user',
        roleTitle: user.roleTitle,
        status: user.status ?? 'Aktif',
        avatarUrl: user.avatarUrl,
      },
      accessToken,
    };
  }

  async register(dto: RegisterDTO): Promise<AuthResponseData> {
    const email = dto.email.trim().toLowerCase();
    const existingUser = await this.userRepository.findByEmail(email);
    if (existingUser) {
      throw new ConflictError('Email sudah terdaftar');
    }

    const password = await PasswordUtil.hash(dto.password);
    try {
      await this.userRepository.create({
        email,
        fullName: dto.name,
        password,
        role: 'user',
        access: 'user',
        roleTitle: 'User',
        status: 'Aktif',
      });
    } catch (error) {
      if (isUniqueConstraintViolation(error)) {
        const duplicateEmail = await this.userRepository.findByEmail(email);
        if (duplicateEmail) {
          throw new ConflictError('Email sudah terdaftar');
        }
      }
      throw error;
    }

    return this.login({ email, password: dto.password });
  }

  /**
   * OAuth Login using Google ID Token
   */
  async googleLogin(_dto: GoogleLoginDTO): Promise<AuthResponseData> {
    throw new AppError('Google OAuth belum dikonfigurasi.', 501);
  }

  async logout(token: { jti: string; exp: number }): Promise<void> {
    await this.tokenRepository.revoke(token.jti, new Date(token.exp * 1000));
  }
}

function isUniqueConstraintViolation(error: unknown): boolean {
  return (
    typeof error === 'object' &&
    error !== null &&
    'code' in error &&
    error.code === '23505'
  );
}
