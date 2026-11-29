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

export class NotImplementedError extends AppError {
  constructor(operation: string) {
    super(501, 'NOT_IMPLEMENTED', `${operation} ще не реалізовано`);
    this.name = 'NotImplementedError';
  }
}
