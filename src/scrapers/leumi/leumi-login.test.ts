import { CompanyTypes } from '../../definitions';
import LeumiScraper from './leumi';

describe('Leumi login options', () => {
  test('navigates directly to the Leumi logon page', () => {
    const scraper = new LeumiScraper({ companyId: CompanyTypes.leumi, startDate: new Date('2026-01-01') });

    const options = scraper.getLoginOptions({ username: 'user', password: 'password' });

    expect(options.loginUrl).toBe('https://hb2.bankleumi.co.il/authenticate/logon');
  });
});
