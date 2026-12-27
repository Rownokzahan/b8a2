const isNonEmptyString = (value: unknown): value is string =>
  typeof value === "string" && value.length > 0;

const isValidEmail = (value: string): boolean =>
  value.length <= 255 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);

const isPositiveInteger = (value: unknown): value is number =>
  typeof value === "number" &&
  Number.isInteger(value) &&
  value > 0 &&
  value <= 2147483647;

const isValidDateString = (value: unknown): value is string => {
  if (typeof value !== "string") return false;
  const match =
    /^(\d{4}-\d{2}-\d{2})T(\d{2}):(\d{2})(?::(\d{2})(?:\.\d{1,3})?)?(Z|[+-]\d{2}:\d{2})$/.exec(
      value,
    );
  if (
    !match ||
    Number(match[2]) > 23 ||
    Number(match[3]) > 59 ||
    Number(match[4] ?? 0) > 59
  ) {
    return false;
  }
  const day = new Date(`${match[1]}T00:00:00.000Z`);
  return (
    Number.isFinite(day.getTime()) &&
    day.toISOString().slice(0, 10) === match[1] &&
    Number.isFinite(Date.parse(value))
  );
};

const isValidPrice = (value: unknown): value is number =>
  typeof value === "number" &&
  Number.isFinite(value) &&
  value >= 0 &&
  value <= 99999999.99 &&
  Math.abs(value * 100 - Math.round(value * 100)) < 0.0000001;

export {
  isNonEmptyString,
  isValidEmail,
  isPositiveInteger,
  isValidDateString,
  isValidPrice,
};
