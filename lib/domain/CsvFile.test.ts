import { describe, expect, it } from 'vitest';
import { CsvFile } from './CsvFile';

describe('CsvFile', () => {
  it('starts with a BOM and quotes text but not numbers', () => {
    expect(CsvFile.build(['מוצר', 'יחידות'], [['קולה', 3]])).toBe('\uFEFF"מוצר","יחידות"\r\n"קולה",3\r\n');
  });

  it('keeps commas, quotes and line breaks inside one cell', () => {
    expect(CsvFile.build(['a'], [['צ"יפס, גדול\nחם']])).toContain('"צ""יפס, גדול\nחם"');
  });

  it('neutralizes text that Excel would run as a formula, but not negative numbers', () => {
    expect(CsvFile.build(['a'], [['=1+1'], ['@x'], [-5]])).toBe('\uFEFF"a"\r\n"\'=1+1"\r\n"\'@x"\r\n-5\r\n');
  });
});
