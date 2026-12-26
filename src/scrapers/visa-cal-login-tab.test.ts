import { type Frame } from 'puppeteer';
import { CompanyTypes } from '../definitions';
import VisaCalScraper from './visa-cal';

function createFrame(visibleAfterPolls = 1) {
  let polls = 0;
  const userName = {
    isVisible: jest.fn(() => {
      polls += 1;
      return Promise.resolve(polls >= visibleAfterPolls);
    }),
  };
  const frame = {
    url: () => 'https://connect.cal-online.co.il/col-rest/calconnect/authentication/SSO',
    waitForSelector: jest.fn().mockResolvedValue({}),
    $eval: jest.fn().mockResolvedValue(undefined),
    $: jest.fn().mockResolvedValue(userName),
  };
  return { frame: frame as unknown as Frame, raw: frame };
}

function createScraper(page: unknown) {
  const scraper = new VisaCalScraper({ companyId: CompanyTypes.visaCal, startDate: new Date('2026-01-01') });
  Object.assign(scraper, { page });
  return scraper;
}

describe('Visa Cal password login tab', () => {
  test('clicks the new password tab and returns the frame that hosts the login form', async () => {
    const { frame, raw } = createFrame(1);
    const page = {
      waitForSelector: jest.fn().mockResolvedValue({}),
      $eval: jest.fn().mockResolvedValue(undefined),
      frames: () => [frame],
    };

    const result = await createScraper(page).openLoginPopup();

    expect(result).toBe(frame);
    expect(raw.waitForSelector).toHaveBeenCalledWith(
      expect.stringContaining('[role="tab"][alt="כניסה עם שם משתמש"]'),
      expect.any(Object),
    );
    expect(raw.$eval).toHaveBeenCalledWith(expect.stringContaining('[role="tab"]'), expect.any(Function));
    expect(raw.$).toHaveBeenCalledWith('[formcontrolname="userName"]');
  });

  test('retries the tab click when the first click leaves the form closed', async () => {
    jest.useFakeTimers();
    try {
      const { frame, raw } = createFrame(1);
      let clicks = 0;
      raw.$eval.mockImplementation(() => {
        clicks += 1;
        return Promise.resolve(undefined);
      });
      raw.$.mockImplementation(() => Promise.resolve(clicks >= 2 ? { isVisible: () => Promise.resolve(true) } : null));
      const page = {
        waitForSelector: jest.fn().mockResolvedValue({}),
        $eval: jest.fn().mockResolvedValue(undefined),
        frames: () => [frame],
      };

      const promise = createScraper(page).openLoginPopup();
      await jest.advanceTimersByTimeAsync(5000);
      const result = await promise;

      expect(result).toBe(frame);
      expect(raw.$eval).toHaveBeenCalledTimes(2);
    } finally {
      jest.useRealTimers();
    }
  });
});
