import bcrypt from 'bcryptjs';

export class PasswordUtil {
  static async hash(password: string): Promise<string> {
    const salt = await bcrypt.genSalt(10);
    return bcrypt.hash(password, salt);
  }

  static isBcryptHash(value: string | null | undefined): boolean {
    const hash = typeof value === 'string' ? value.trim() : '';
    // Hash bcrypt valid: $2a$/$2b$/$2y$ + cost + 53 karakter salt+digest (total 60).
    return /^\$2[aby]\$\d{2}\$[./A-Za-z0-9]{53}$/.test(hash);
  }

  static async compare(plainText: string, hashedText: string): Promise<boolean> {
    const hash = typeof hashedText === 'string' ? hashedText.trim() : '';
    // Tolak nilai non-bcrypt/terpotong (mis. password_hash legacy plaintext) tanpa melempar error.
    if (!this.isBcryptHash(hash)) {
      return false;
    }
    try {
      return await bcrypt.compare(plainText, hash);
    } catch {
      return false;
    }
  }
}
