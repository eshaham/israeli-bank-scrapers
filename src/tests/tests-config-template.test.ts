import fs from 'fs';
import path from 'path';
import { CompanyTypes } from '../definitions';

describe('live test config template', () => {
  const template = fs.readFileSync(path.join(__dirname, '.tests-config.tpl.js'), 'utf8');

  test.each(Object.values(CompanyTypes))('documents a credentials example for %s', company => {
    expect(template).toMatch(new RegExp(`//\\s*${company}:\\s*\\{`));
  });
});
