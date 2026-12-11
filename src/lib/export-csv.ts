import { Platform } from 'react-native';
import { File, Paths } from 'expo-file-system';
import * as Sharing from 'expo-sharing';

type CsvValue = string | number | null | undefined;

function quoteCsv(value: CsvValue) {
  const raw = value === null || value === undefined ? '' : String(value);
  const text = typeof value === 'string' && /^[\s]*[=+\-@]/.test(raw) ? `'${raw}` : raw;
  return `"${text.replace(/"/g, '""')}"`;
}

export async function exportCsv(filename: string, rows: CsvValue[][]) {
  const contents = `\uFEFF${rows.map((row) => row.map(quoteCsv).join(',')).join('\r\n')}`;

  if (Platform.OS === 'web') {
    if (typeof document === 'undefined' || typeof URL.createObjectURL !== 'function') {
      throw new Error('CSV downloads are not available in this browser.');
    }
    const url = URL.createObjectURL(new Blob([contents], { type: 'text/csv;charset=utf-8' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = filename;
    link.style.display = 'none';
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
    return;
  }

  const file = new File(Paths.cache, `${Date.now()}-${filename}`);
  file.create();
  await file.write(contents);
  if (!(await Sharing.isAvailableAsync())) {
    throw new Error('The CSV report was created, but file sharing is not available on this device.');
  }
  await Sharing.shareAsync(file.uri, {
    mimeType: 'text/csv',
    dialogTitle: 'Export report for Excel',
    UTI: 'public.comma-separated-values-text',
  });
}
