import { getExtraScrap } from './hapoalim';

const transaction = {
  eventAmount: -100,
  eventActivityTypeCode: 1,
  currentBalance: 500,
  pfmDetails: '?pfm=1',
  activityDescription: 'Test',
  referenceNumber: 7,
  serialNumber: 1,
};

describe('Hapoalim getExtraScrap error handling', () => {
  test('keeps the original transactions when extra details requests fail', async () => {
    const page = {
      evaluate: jest.fn().mockRejectedValue(new Error('network failure')),
    };

    await expect(
      getExtraScrap({ transactions: [transaction] } as any, 'https://base.example', page as any, '123'),
    ).resolves.toEqual({ transactions: [transaction] });
  });
});
