import { DOCUMENT } from '@angular/common';
import { inject, Injectable } from '@angular/core';

export type ExportCell = string | number | null | undefined;

/** Everything a page needs to export one view: a table for CSV and a readable text. */
export interface ExportPayload {
  /** File name without extension. */
  filename: string;
  /** Human title, also used as the PDF document title. */
  title: string;
  headers: string[];
  rows: ExportCell[][];
  text: string;
}

@Injectable({ providedIn: 'root' })
export class ExportService {
  private readonly document = inject(DOCUMENT);

  /** CSV for Excel in Italian locale: semicolons, decimal commas and a UTF-8 BOM. */
  toCsv(payload: Pick<ExportPayload, 'headers' | 'rows'>): string {
    const cell = (value: ExportCell) => {
      if (value === null || value === undefined) return '';
      const raw = typeof value === 'number' ? String(value).replace('.', ',') : value;
      return /[";\n\r]/.test(raw) ? `"${raw.replaceAll('"', '""')}"` : raw;
    };
    return [payload.headers, ...payload.rows].map((row) => row.map(cell).join(';')).join('\r\n');
  }

  downloadCsv(payload: ExportPayload): void {
    this.download(
      `${payload.filename}.csv`,
      `\uFEFF${this.toCsv(payload)}`,
      'text/csv;charset=utf-8',
    );
  }

  downloadText(payload: ExportPayload): void {
    this.download(`${payload.filename}.txt`, payload.text, 'text/plain;charset=utf-8');
  }

  async copyText(payload: ExportPayload): Promise<boolean> {
    const clipboard = this.document.defaultView?.navigator.clipboard;
    if (clipboard) {
      try {
        await clipboard.writeText(payload.text);
        return true;
      } catch {
        // Fall back to the selection API below.
      }
    }
    const area = this.document.createElement('textarea');
    area.value = payload.text;
    area.setAttribute('readonly', '');
    area.style.position = 'fixed';
    area.style.opacity = '0';
    this.document.body.append(area);
    area.select();
    let copied = false;
    try {
      copied = this.document.execCommand('copy');
    } catch {
      copied = false;
    }
    area.remove();
    return copied;
  }

  canShare(): boolean {
    return typeof this.document.defaultView?.navigator.share === 'function';
  }

  /** Native share sheet (WhatsApp, Telegram…). Returns false when cancelled or unavailable. */
  async share(payload: ExportPayload): Promise<boolean> {
    const navigator = this.document.defaultView?.navigator;
    if (!navigator?.share) return false;
    try {
      await navigator.share({ title: payload.title, text: payload.text });
      return true;
    } catch {
      return false;
    }
  }

  /** Print in light colors with a meaningful title, so "Salva come PDF" gets a good file name. */
  print(payload: Pick<ExportPayload, 'filename'>): void {
    const view = this.document.defaultView;
    if (!view) return;
    const root = this.document.documentElement;
    const wasDark = root.classList.contains('dark');
    const title = this.document.title;
    root.classList.remove('dark');
    root.classList.add('printing');
    this.document.title = payload.filename;
    const restore = () => {
      root.classList.toggle('dark', wasDark);
      root.classList.remove('printing');
      this.document.title = title;
      view.removeEventListener('afterprint', restore);
    };
    view.addEventListener('afterprint', restore);
    view.print();
  }

  private download(name: string, content: string, type: string): void {
    const view = this.document.defaultView;
    if (!view) return;
    const url = view.URL.createObjectURL(new Blob([content], { type }));
    const link = this.document.createElement('a');
    link.href = url;
    link.download = name;
    link.rel = 'noopener';
    this.document.body.append(link);
    link.click();
    link.remove();
    view.setTimeout(() => view.URL.revokeObjectURL(url), 1000);
  }
}

export function slugify(value: string): string {
  return value
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');
}
