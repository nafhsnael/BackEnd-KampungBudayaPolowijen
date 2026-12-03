import bcrypt from 'bcryptjs';

export class PasswordUtil {
  static async hash(password: string): Promise<string> {
    const salt = await bcrypt.genSalt(10);
    return bcrypt.hash(password, salt);
  }

  static isBcryptHash(value: string | null | undefined): boolean {
    return typeof value === 'string' && /^\$2[aby]\$\d{2}\$[./A-Za-z0-9]{53}$/.test(value);
  }

  static async compare(plainText: string, hashedText: string): Promise<boolean> {
    // Tolak nilai non-bcrypt (mis. password_hash legacy plaintext) tanpa melempar error.
    if (!this.isBcryptHash(hashedText)) {
      return false;
    }
    return bcrypt.compare(plainText, hashedText);
  }
}
