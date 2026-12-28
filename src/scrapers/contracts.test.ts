import { CompanyTypes, PASSWORD_FIELD, SCRAPERS } from '../definitions';
import { type CompanyCredentials } from './interface';

type Equal<A, B> = [A] extends [B] ? ([B] extends [A] ? true : false) : false;
type Assert<T extends true> = T;

export type CompanyCredentialKeysMatchCompanyTypes = Assert<Equal<keyof CompanyCredentials, CompanyTypes>>;

describe('scraper contracts', () => {
  const companyIds = Object.values(CompanyTypes) as CompanyTypes[];

  test('SCRAPERS has exactly one entry for every CompanyTypes value', () => {
    expect(new Set(Object.keys(SCRAPERS))).toEqual(new Set(companyIds));
    expect(Object.keys(SCRAPERS)).toHaveLength(companyIds.length);
  });

  test('every scraper has a name and unique login fields', () => {
    for (const companyId of companyIds) {
      const scraper = SCRAPERS[companyId];

      expect(scraper).toBeDefined();
      expect(typeof scraper.name).toBe('string');
      expect(scraper.name.length).toBeGreaterThan(0);
      expect(scraper.loginFields.length).toBeGreaterThan(0);
      expect(scraper.loginFields.every(field => typeof field === 'string' && field.length > 0)).toBe(true);
      expect(new Set(scraper.loginFields).size).toBe(scraper.loginFields.length);
    }
  });

  test('every scraper login includes a password field', () => {
    for (const companyId of companyIds) {
      expect(SCRAPERS[companyId].loginFields).toContain(PASSWORD_FIELD);
    }
  });
});
