import { DOLLAR_CURRENCY, EURO_CURRENCY, SHEKEL_CURRENCY } from '../constants';
import { getAmountData } from './beyahad-bishvilha';

describe('beyahad bishvilha getAmountData', () => {
  test.each<[string, number, string]>([
    ['₪1,234.56', 1234.56, SHEKEL_CURRENCY],
    ['₪ - 1,234.56', -1234.56, SHEKEL_CURRENCY],
    ['$1,234,567.89', 1234567.89, DOLLAR_CURRENCY],
    ['€-1,234.56', -1234.56, EURO_CURRENCY],
    ['ILS 1,234.56', 1234.56, SHEKEL_CURRENCY],
    ['USD - 1,234.56', -1234.56, DOLLAR_CURRENCY],
    ['EUR  1,234.56', 1234.56, EURO_CURRENCY],
  ])('parses %j', (input, amount, currency) => {
    expect(getAmountData(input)).toEqual({ amount, currency });
  });
});
