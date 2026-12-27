export type ValidationIssue = {
  field: string;
  message: string;
};

export class AppError extends Error {
  constructor(
    public statusCode: number,
    message: string,
    public errors?: ValidationIssue[],
  ) {
    super(message);
    this.name = "AppError";
  }
}
