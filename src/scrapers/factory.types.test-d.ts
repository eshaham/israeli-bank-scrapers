import { CompanyTypes } from '../definitions';
import createScraper from './factory';

const startDate = new Date('2024-01-01');

const hapoalim = createScraper({ companyId: CompanyTypes.hapoalim, startDate });
void hapoalim.scrape({ userCode: 'user', password: 'password' });
// @ts-expect-error Hapoalim credentials use userCode, not username
void hapoalim.scrape({ username: 'user', password: 'password' });

const leumi = createScraper({ companyId: CompanyTypes.leumi, startDate });
void leumi.scrape({ username: 'user', password: 'password' });
// @ts-expect-error Leumi credentials do not use userCode
void leumi.scrape({ userCode: 'user', password: 'password' });

const discount = createScraper({ companyId: CompanyTypes.discount, startDate });
void discount.scrape({ id: '123', password: 'password', num: '456' });
// @ts-expect-error Discount requires the account number
void discount.scrape({ id: '123', password: 'password' });

const isracard = createScraper({ companyId: CompanyTypes.isracard, startDate });
void isracard.scrape({ id: '123', password: 'password', card6Digits: '123456' });
// @ts-expect-error Isracard requires the last six card digits
void isracard.scrape({ id: '123', password: 'password' });

const yahav = createScraper({ companyId: CompanyTypes.yahav, startDate });
void yahav.scrape({ username: 'user', password: 'password', nationalID: '123' });
// @ts-expect-error Yahav requires a national ID
void yahav.scrape({ username: 'user', password: 'password' });

const oneZero = createScraper({ companyId: CompanyTypes.oneZero, startDate });
void oneZero.scrape({ email: 'user@example.com', password: 'password', otpLongTermToken: 'token' });
// @ts-expect-error OneZero requires either an OTP retriever or a long-term token
void oneZero.scrape({ email: 'user@example.com', password: 'password' });

const pagi = createScraper({ companyId: CompanyTypes.pagi, startDate });
void pagi.scrape({ username: 'user', password: 'password' });
// @ts-expect-error Pagi credentials do not use userCode
void pagi.scrape({ userCode: 'user', password: 'password' });
