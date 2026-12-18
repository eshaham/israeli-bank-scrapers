/**
 * Parse a bank amount that may contain thousands separators or spaces around the sign.
 *
 * `parseFloat('1,234,567.89')` stops at the second comma and returns 1234, and
 * `parseFloat(' - 1,234.56')` returns NaN. Both are common in rendered bank tables.
 */
export function parseAmount(amount: string): number {
  if (!amount) {
    return Number.NaN;
  }
  return Number.parseFloat(amount.replace(/,/g, '').replace(/\s+/g, ''));
}
