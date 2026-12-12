/* eslint-disable @typescript-eslint/consistent-type-imports */
import { CompanyTypes } from '../definitions';
import AmexScraper from './amex';
import BehatsdaaScraper from './behatsdaa';
import BeinleumiScraper from './beinleumi';
import BeyahadBishvilhaScraper from './beyahad-bishvilha';
import DiscountScraper from './discount';
import HapoalimScraper from './hapoalim';
import { type CompanyCredentials } from './interface';
import IsracardScraper from './isracard';
import LeumiScraper from './leumi/leumi';
import MassadScraper from './massad';
import MaxScraper from './max';
import MercantileScraper from './mercantile';
import MizrahiScraper from './mizrahi';
import OneZeroScraper from './one-zero';
import OtsarHahayalScraper from './otsar-hahayal';
import PagiScraper from './pagi';
import UnionBankScraper from './union-bank';
import VisaCalScraper from './visa-cal';
import YahavScraper from './yahav';

type Equal<A, B> = [A] extends [B] ? ([B] extends [A] ? true : false) : false;
type Assert<T extends true> = T;
type ScrapeCredentials<T> = T extends { scrape(credentials: infer C): unknown } ? C : never;

type CredentialsOf<T> = T extends { prototype: infer Instance } ? ScrapeCredentials<Instance> : never;

// These assertions fail type-check when a scraper's credentials drift from the public company map.
export type CompanyCredentialAssertions = [
  Assert<Equal<CredentialsOf<typeof AmexScraper>, CompanyCredentials[CompanyTypes.amex]>>,
  Assert<Equal<CredentialsOf<typeof BehatsdaaScraper>, CompanyCredentials[CompanyTypes.behatsdaa]>>,
  Assert<Equal<CredentialsOf<typeof BeinleumiScraper>, CompanyCredentials[CompanyTypes.beinleumi]>>,
  Assert<Equal<CredentialsOf<typeof BeyahadBishvilhaScraper>, CompanyCredentials[CompanyTypes.beyahadBishvilha]>>,
  Assert<Equal<CredentialsOf<typeof DiscountScraper>, CompanyCredentials[CompanyTypes.discount]>>,
  Assert<Equal<CredentialsOf<typeof HapoalimScraper>, CompanyCredentials[CompanyTypes.hapoalim]>>,
  Assert<Equal<CredentialsOf<typeof IsracardScraper>, CompanyCredentials[CompanyTypes.isracard]>>,
  Assert<Equal<CredentialsOf<typeof LeumiScraper>, CompanyCredentials[CompanyTypes.leumi]>>,
  Assert<Equal<CredentialsOf<typeof MassadScraper>, CompanyCredentials[CompanyTypes.massad]>>,
  Assert<Equal<CredentialsOf<typeof MaxScraper>, CompanyCredentials[CompanyTypes.max]>>,
  Assert<Equal<CredentialsOf<typeof MercantileScraper>, CompanyCredentials[CompanyTypes.mercantile]>>,
  Assert<Equal<CredentialsOf<typeof MizrahiScraper>, CompanyCredentials[CompanyTypes.mizrahi]>>,
  Assert<Equal<CredentialsOf<typeof OneZeroScraper>, CompanyCredentials[CompanyTypes.oneZero]>>,
  Assert<Equal<CredentialsOf<typeof OtsarHahayalScraper>, CompanyCredentials[CompanyTypes.otsarHahayal]>>,
  Assert<Equal<CredentialsOf<typeof PagiScraper>, CompanyCredentials[CompanyTypes.pagi]>>,
  Assert<Equal<CredentialsOf<typeof UnionBankScraper>, CompanyCredentials[CompanyTypes.union]>>,
  Assert<Equal<CredentialsOf<typeof VisaCalScraper>, CompanyCredentials[CompanyTypes.visaCal]>>,
  Assert<Equal<CredentialsOf<typeof YahavScraper>, CompanyCredentials[CompanyTypes.yahav]>>,
];
