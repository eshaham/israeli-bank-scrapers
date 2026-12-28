import { CompanyTypes } from '../definitions';
import { LoginResults } from './base-scraper-with-browser';
import BeyahadBishvilhaScraper, { parseAccountNumber, parseBalance } from './beyahad-bishvilha';

function createScraper() {
  return new BeyahadBishvilhaScraper({
    companyId: CompanyTypes.beyahadBishvilha,
    startDate: new Date('2026-01-01T00:00:00Z'),
  });
}

describe('Beyahad Bishvilha account number parsing', () => {
  test('returns an empty string when the account number element is missing', () => {
    expect(parseAccountNumber(null)).toBe('');
    expect(parseAccountNumber('  ')).toBe('');
  });

  test('trims a displayed account number', () => {
    expect(parseAccountNumber(' 1234 ')).toBe('1234');
  });
});

describe('Beyahad Bishvilha balance parsing', () => {
  test('returns undefined when the balance element is missing', () => {
    expect(parseBalance(null)).toBeUndefined();
  });

  test('parses a displayed balance', () => {
    expect(parseBalance('₪ 123')).toBe(123);
  });
});

describe('Beyahad Bishvilha login', () => {
  test('clicks the submit button using a valid Puppeteer xpath selector', async () => {
    const click = jest.fn().mockResolvedValue(undefined);
    const page = { $: jest.fn().mockResolvedValue({ click }) };
    const scraper = createScraper();
    (scraper as any).page = page;

    const submit = scraper.getLoginOptions({ id: 'user', password: 'password' }).submitButtonSelector;
    if (typeof submit !== 'function') throw new Error('expected submitButtonSelector function');
    await submit();

    expect(page.$).toHaveBeenCalledWith('xpath=//button[contains(., "התחבר")]');
    expect(click).toHaveBeenCalledTimes(1);
  });

  test('fails fast when the submit button is missing', async () => {
    const page = { $: jest.fn().mockResolvedValue(null) };
    const scraper = createScraper();
    (scraper as any).page = page;

    const submit = scraper.getLoginOptions({ id: 'user', password: 'password' }).submitButtonSelector;
    if (typeof submit !== 'function') throw new Error('expected submitButtonSelector function');

    await expect(submit()).rejects.toThrow('Login submit button not found');
  });

  test('detects the login error label as an invalid password', async () => {
    const conditions = createScraper().getLoginOptions({ id: 'user', password: 'password' }).possibleResults[
      LoginResults.InvalidPassword
    ];
    const detector = conditions?.find(condition => typeof condition === 'function');
    expect(typeof detector).toBe('function');

    const page = { $: jest.fn().mockResolvedValueOnce({}).mockResolvedValueOnce(null) };
    await expect((detector as (options: any) => Promise<boolean>)({ page })).resolves.toBe(true);
    await expect((detector as (options: any) => Promise<boolean>)({ page })).resolves.toBe(false);
    expect(page.$).toHaveBeenCalledWith('.custom-input-error-label');
  });
});
