import { CompanyTypes } from '../../definitions';
import { LoginResults } from '../base-scraper-with-browser';
import LeumiScraper, { parseLeumiBalance, waitForPostLogin } from './leumi';

function createScraper() {
  return new LeumiScraper({
    companyId: CompanyTypes.leumi,
    startDate: new Date('2026-01-01T00:00:00Z'),
  });
}

function getInvalidPasswordPredicate() {
  const conditions = createScraper().getLoginOptions({ username: 'user', password: 'password' }).possibleResults[
    LoginResults.InvalidPassword
  ];
  const predicate = conditions?.find(condition => typeof condition === 'function');
  if (typeof predicate !== 'function') throw new Error('expected invalid password predicate');
  return predicate as (options: { page?: any }) => Promise<boolean>;
}

describe('parseLeumiBalance', () => {
  test.each<[string | number | null | undefined, number | undefined]>([
    [undefined, undefined],
    [null, undefined],
    ['', undefined],
    ['1,234.56', 1234.56],
    ['-2,000.50', -2000.5],
    ['₪3,000.25', 3000.25],
    [0, 0],
    [1234.56, 1234.56],
  ])('parses %j as %s', (value, expected) => {
    expect(parseLeumiBalance(value)).toBe(expected);
  });
});

describe('Leumi invalid password detection', () => {
  test.each([
    ['legacy wording', 'אחד או יותר מפרטי ההזדהות שמסרת שגויים. ניתן לנסות שוב', true],
    ['redesigned wording', 'אחד או יותר מפרטי ההזדהות שהוקלדו שגויים. ניתן לנסות שוב', true],
    ['unrelated page', 'התחברות למערכת', false],
  ])('classifies %s text', async (_name, bodyText, expected) => {
    const page = { evaluate: jest.fn().mockResolvedValue(bodyText) };
    await expect(getInvalidPasswordPredicate()({ page })).resolves.toBe(expected);
    expect(page.evaluate).toHaveBeenCalledTimes(1);
  });

  test('waits for the invalid password message using a valid xpath selector', async () => {
    const page = {
      waitForSelector: jest.fn((selector: string) =>
        selector.includes('אחד או יותר מפרטי ההזדהות') ? Promise.resolve({}) : new Promise(() => {}),
      ),
    };

    await expect(waitForPostLogin(page as any)).resolves.toBeUndefined();
    const selectors = page.waitForSelector.mock.calls.map(([selector]) => selector);
    expect(selectors).toContain('xpath///div[contains(string(),"אחד או יותר מפרטי ההזדהות")]');
  });
});
