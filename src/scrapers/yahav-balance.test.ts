import { getAccountBalance } from './yahav';

function row(...balance: string[]) {
  return { innerDivs: ['', '15/12/2026', '123', 'Transfer', '', '25.00', ...balance] };
}

describe('Yahav account balance', () => {
  it('reads the newest running balance, including multiple thousands separators', () => {
    expect(getAccountBalance([row('1,234,567.89'), row('1,234,542.89')])).toBe(1234567.89);
  });

  it('preserves zero and negative balances', () => {
    expect(getAccountBalance([row('0.00')])).toBe(0);
    expect(getAccountBalance([row(' -1,234.50 ')])).toBe(-1234.5);
  });

  it('returns undefined for an empty table or a missing balance column', () => {
    expect(getAccountBalance([])).toBeUndefined();
    expect(getAccountBalance([row(), row('100')])).toBeUndefined();
  });

  it.each(['', '   ', 'N/A', '12.34abc', '1,23'])('rejects malformed balance "%s"', value => {
    expect(getAccountBalance([row(value)])).toBeUndefined();
  });
});
