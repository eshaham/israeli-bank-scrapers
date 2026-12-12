import fs from 'fs';
import { Parser } from '@json2csv/plainjs';
import { ilMoment } from '../helpers/dates';
import path from 'path';
import { type TransactionsAccount } from '../transactions';

let testsConfig: Record<string, any>;
let configurationLoaded = false;

export function getDefaultTestsConfig() {
  const startDate = new Date();
  startDate.setMonth(startDate.getMonth() - 1);

  return {
    options: {
      startDate,
      combineInstallments: false,
      showBrowser: false,
      verbose: false,
      args: [],
    },
    credentials: {},
    companyAPI: {
      enabled: false,
      excelFilesDist: '',
      invalidPassword: false,
    },
  };
}

export function getTestsConfig() {
  if (configurationLoaded) {
    return testsConfig;
  }

  configurationLoaded = true;

  try {
    const environmentConfig = process.env.TESTS_CONFIG;
    if (environmentConfig) {
      testsConfig = JSON.parse(environmentConfig);
      return testsConfig;
    }
  } catch (e) {
    throw new Error(`failed to parse environment variable 'TESTS_CONFIG' with error '${(e as Error).message}'`);
  }

  try {
    const configPath = path.join(__dirname, '.tests-config.js');
    testsConfig = require(configPath);
    return testsConfig;
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code !== 'MODULE_NOT_FOUND') {
      throw new Error(`failed to load test configuration '${(e as Error).message}'`);
    }
    testsConfig = getDefaultTestsConfig();
    return testsConfig;
  }
}

export function maybeTestCompanyAPI(scraperId: string, filter?: (config: any) => boolean) {
  if (!configurationLoaded) {
    getTestsConfig();
  }
  return testsConfig?.companyAPI?.enabled && testsConfig.credentials?.[scraperId] && (!filter || filter(testsConfig))
    ? test
    : test.skip;
}

export function extendAsyncTimeout(timeout = 120000) {
  jest.setTimeout(timeout);
}

export function exportTransactions(fileName: string, accounts: TransactionsAccount[]) {
  const config = getTestsConfig();

  if (
    !config.companyAPI?.enabled ||
    !config.companyAPI.excelFilesDist ||
    !fs.existsSync(config.companyAPI.excelFilesDist)
  ) {
    return;
  }

  let data: any = [];

  for (let i = 0; i < accounts.length; i += 1) {
    const account = accounts[i];

    data = [
      ...data,
      ...account.txns.map(txn => {
        return {
          account: account.accountNumber,
          balance: `account balance: ${account.balance}`,
          ...txn,
          date: ilMoment(txn.date).format('DD/MM/YYYY'),
          processedDate: ilMoment(txn.processedDate).format('DD/MM/YYYY'),
        };
      }),
    ];
  }

  if (data.length === 0) {
    data = [
      {
        comment: 'no transaction found for requested time frame',
      },
    ];
  }

  const parser = new Parser({ withBOM: true });
  const csv = parser.parse(data);
  const filePath = `${path.join(config.companyAPI.excelFilesDist, fileName)}.csv`;
  fs.writeFileSync(filePath, csv);
}
