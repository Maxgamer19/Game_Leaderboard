/** Очікувана прикладна помилка: глобальний обробник перетворює її на HTTP-відповідь. */
export class AppError extends Error {
  readonly statusCode: number;
  readonly code: string;

  constructor(statusCode: number, code: string, message: string) {
    super(message);
    this.name = 'AppError';
    this.statusCode = statusCode;
    this.code = code;
  }
}

export const badRequest = (code: string, message: string): AppError =>
  new AppError(400, code, message);

export const unauthorized = (message = 'Потрібен валідний API-ключ'): AppError =>
  new AppError(401, 'UNAUTHORIZED', message);

export const conflict = (code: string, message: string): AppError =>
  new AppError(409, code, message);

export const unprocessable = (code: string, message: string): AppError =>
  new AppError(422, code, message);
