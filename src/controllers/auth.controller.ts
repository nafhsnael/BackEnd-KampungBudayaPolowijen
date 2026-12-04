import { Request, Response, NextFunction } from 'express';
import { AuthService } from '../services/auth.service';
import { ApiResponse } from '../utils/response.util';
import { UnauthorizedError } from '../errors/app.error';

export class AuthController {
  constructor(private readonly authService: AuthService) {}

  register = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const result = await this.authService.register(req.body);
      ApiResponse.success({
        res,
        statusCode: 201,
        message: 'Registration successful',
        data: result,
      });
    } catch (error) {
      next(error);
    }
  };

  /**
   * POST /api/auth/login
   */
  login = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const result = await this.authService.login(req.body);
      ApiResponse.success({
        res,
        statusCode: 200,
        message: 'Login successful',
        data: result,
      });
    } catch (error) {
      next(error);
    }
  };

  adminLogin = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const result = await this.authService.login(req.body, true);
      ApiResponse.success({
        res,
        statusCode: 200,
        message: 'Admin login successful',
        data: result,
      });
    } catch (error) {
      next(error);
    }
  };

  logout = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      if (!req.auth) throw new UnauthorizedError('Authentication is required');
      await this.authService.logout(req.auth);
      ApiResponse.success({
        res,
        statusCode: 200,
        message: 'Logout successful',
        data: null,
      });
    } catch (error) {
      next(error);
    }
  };

  /**
   * POST /api/auth/google
   */
  googleLogin = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const result = await this.authService.googleLogin(req.body);
      ApiResponse.success({
        res,
        statusCode: 200,
        message: 'Google login successful',
        data: result,
      });
    } catch (error) {
      next(error);
    }
  };
}
