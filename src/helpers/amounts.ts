const INVISIBLE_AND_SPACE_REGEX = /[,\s\u00a0\u200e\u200f\u202a-\u202e]/g;
const CURRENCY_SYMBOL_REGEX = /[₪$€£]/g;
const UNSIGNED_AMOUNT_REGEX = /^\d*\.?\d+$/;

/**
 * Parse a bank amount that may contain thousands separators, currency symbols, invisible
 * direction marks, surrounding whitespace, a leading/trailing minus, or parentheses.
 *
 * `parseFloat('1,234,567.89')` stops at the second comma and returns 1234,
 * `parseFloat(' - 1,234.56')` returns NaN, and unary `+` on a formatted balance returns NaN.
 */
export function parseAmount(amount: string | number | null | undefined): number {
  if (typeof amount === 'number') {
    return Number.isFinite(amount) ? amount : Number.NaN;
  }
  if (!amount) {
    return Number.NaN;
  }

  const cleaned = amount
    .replace(INVISIBLE_AND_SPACE_REGEX, '')
    .replace(CURRENCY_SYMBOL_REGEX, '')
    .replace(/\u2212/g, '-');

  if (!cleaned) {
    return Number.NaN;
  }

  const parenthesized = /^\((.+)\)$/.exec(cleaned);
  let unsigned = parenthesized ? parenthesized[1] : cleaned;
  let isNegative = Boolean(parenthesized);

  if (!parenthesized) {
    if (unsigned.startsWith('-')) {
      isNegative = true;
      unsigned = unsigned.slice(1);
    } else if (unsigned.endsWith('-')) {
      isNegative = true;
      unsigned = unsigned.slice(0, -1);
    }
  }

  if (!UNSIGNED_AMOUNT_REGEX.test(unsigned)) {
    return Number.NaN;
  }

  const value = Number.parseFloat(unsigned);
  return isNegative ? -value : value;
}

/**
 * Same parsing rules as {@link parseAmount}, for legacy callers that expect an invalid or
 * missing cell to be treated as zero rather than NaN.
 */
export function parseForeignAmount(cellText: string | number | null | undefined): number {
  if (typeof cellText === 'number') {
    return Number.isFinite(cellText) ? cellText : 0;
  }
  if (!cellText) {
    return 0;
  }
  const parsed = parseAmount(cellText);
  return Number.isNaN(parsed) ? 0 : parsed;
}
