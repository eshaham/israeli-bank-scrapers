import {
  clickButton,
  clickLink,
  dropdownElements,
  dropdownSelect,
  elementPresentOnPage,
  fillInput,
  pageEval,
  pageEvalAll,
  setValue,
  waitUntilElementDisappear,
  waitUntilElementFound,
  waitUntilIframeFound,
} from './elements-interactions';
import { TimeoutError } from './waiting';

function createPage() {
  return {
    waitForSelector: jest.fn().mockResolvedValue(undefined),
    waitForFunction: jest.fn().mockResolvedValue(undefined),
    $eval: jest.fn().mockResolvedValue(undefined),
    $$eval: jest.fn().mockResolvedValue(['result']),
    $: jest.fn(),
    type: jest.fn().mockResolvedValue(undefined),
    select: jest.fn().mockResolvedValue(undefined),
    evaluate: jest.fn().mockResolvedValue([]),
    frames: jest.fn().mockReturnValue([]),
  };
}

describe('elements interactions', () => {
  test('waits for elements to appear and disappear', async () => {
    const page = createPage();

    await waitUntilElementFound(page as any, '#submit', true, 500);
    await waitUntilElementDisappear(page as any, '#spinner', 500);

    expect(page.waitForSelector).toHaveBeenNthCalledWith(1, '#submit', { visible: true, timeout: 500 });
    expect(page.waitForSelector).toHaveBeenNthCalledWith(2, '#spinner', { hidden: true, timeout: 500 });
  });

  test('waits for an iframe and rejects when it never appears', async () => {
    jest.useFakeTimers();
    const frame = { url: () => 'https://example.com/frame' };
    const page = createPage();
    page.frames.mockReturnValue([frame]);

    await expect(waitUntilIframeFound(page as any, f => f === frame, 'secret frame')).resolves.toBe(frame);

    const missingPage = createPage();
    const result = waitUntilIframeFound(missingPage as any, () => false, 'missing frame', 2000);
    const rejection = expect(result).rejects.toBeInstanceOf(TimeoutError);
    await jest.advanceTimersByTimeAsync(2000);
    await rejection;

    jest.useRealTimers();
  });

  test('fills inputs, sets values, and clicks buttons and links', async () => {
    const page = createPage();

    await fillInput(page as any, '#user', 'user');
    await setValue(page as any, '#user', 'user');
    await clickButton(page as any, '#submit');
    await clickLink(page as any, '#link');

    expect(page.$eval).toHaveBeenCalledTimes(4);
    expect(page.type).toHaveBeenCalledWith('#user', 'user');
  });

  test('evaluates all elements and elements with fallbacks', async () => {
    const page = createPage();
    page.$$eval.mockResolvedValueOnce(['first']);
    await expect(pageEvalAll(page as any, '.item', [], elements => elements)).resolves.toEqual(['first']);

    page.$eval.mockResolvedValueOnce('value');
    await expect(pageEval(page as any, '.item', 'default', element => element)).resolves.toBe('value');
  });

  test('swallows the missing-selector error and rethrows other evaluation errors', async () => {
    const page = createPage();
    page.$$eval.mockRejectedValueOnce(new Error('Error: failed to find elements matching selector'));
    await expect(pageEvalAll(page as any, '.item', ['default'], elements => elements)).resolves.toEqual(['default']);

    page.$eval.mockRejectedValueOnce(new Error('boom'));
    await expect(pageEval(page as any, '.item', 'default', element => element)).rejects.toThrow('boom');

    page.$$eval.mockRejectedValueOnce(new Error('boom'));
    await expect(pageEvalAll(page as any, '.item', ['default'], elements => elements)).rejects.toThrow('boom');
  });

  test('detects present elements and reads dropdown values', async () => {
    const page = createPage();
    page.$.mockResolvedValueOnce({}).mockResolvedValueOnce(null);
    page.evaluate.mockResolvedValue([{ name: 'One', value: '1' }]);

    await expect(elementPresentOnPage(page as any, '#present')).resolves.toBe(true);
    await expect(elementPresentOnPage(page as any, '#missing')).resolves.toBe(false);
    await expect(dropdownElements(page as any, '#select')).resolves.toEqual([{ name: 'One', value: '1' }]);

    await dropdownSelect(page as any, '#select', '1');
    expect(page.select).toHaveBeenCalledWith('#select', '1');
  });
});
