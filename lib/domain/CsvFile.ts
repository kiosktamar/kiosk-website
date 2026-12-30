// lib/domain/CsvFile.ts — builds the text of a CSV file that opens correctly in Excel.

type Cell = string | number;

export class CsvFile {
  static build(header: string[], rows: Cell[][]): string {
    const lines = [header, ...rows].map((row) => row.map(CsvFile.formatCell).join(','));
    // The BOM tells Excel that the file is UTF-8; without it Hebrew is unreadable
    return '\uFEFF' + lines.join('\r\n') + '\r\n';
  }

  private static formatCell(cell: Cell): string {
    if (typeof cell === 'number') return String(cell);
    // Excel runs text that starts with these characters as a formula; a leading ' keeps it text
    const safe = /^[=+\-@\t\r]/.test(cell) ? `'${cell}` : cell;
    return `"${safe.replaceAll('"', '""')}"`;
  }
}
