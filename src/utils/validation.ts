const isNonEmptyString = (value: unknown): value is string =>
  typeof value === "string" && value.length > 0;

const isValidEmail = (value: string): boolean =>
  value.length <= 255 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);

export { isNonEmptyString, isValidEmail };
