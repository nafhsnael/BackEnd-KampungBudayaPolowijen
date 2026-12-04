import { Response } from 'express';

export interface ApiResponseOptions<T = any> {
  res: Response;
  statusCode?: number;
  message: string;
  data?: T;
  meta?: unknown;
  errors?: unknown;
}

export class ApiResponse {
  static success<T>({
    res,
    statusCode = 200,
    message,
    data,
    meta,
  }: ApiResponseOptions<T>): Response {
    return res.status(statusCode).json({
      success: true,
      message,
      data: data ?? null,
      ...(meta !== undefined ? { meta } : {}),
    });
  }

  static error({ res, statusCode = 500, message, errors }: ApiResponseOptions): Response {
    return res.status(statusCode).json({
      success: false,
      message,
      ...(errors !== undefined ? { errors } : {}),
    });
  }
}
