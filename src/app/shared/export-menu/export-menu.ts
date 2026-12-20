import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  inject,
  input,
  signal,
  viewChild,
} from '@angular/core';
import { ExportPayload, ExportService } from '../../core/export.service';

let nextId = 0;

/** "Esporta" button with a small menu: Excel (CSV), text copy/share/download and print/PDF. */
@Component({
  selector: 'app-export-menu',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    class: 'relative inline-block print:hidden',
    '(document:click)': 'onDocumentClick($event)',
    '(keydown.escape)': 'close(true)',
  },
  template: `
    <button
      #trigger
      type="button"
      [id]="id + '-button'"
      aria-haspopup="menu"
      [attr.aria-expanded]="open()"
      [attr.aria-controls]="id + '-menu'"
      (click)="toggle()"
      class="flex min-h-10 items-center gap-2 rounded-lg border border-slate-200 bg-white px-3 text-sm font-semibold hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:hover:bg-slate-800"
    >
      <svg
        aria-hidden="true"
        class="size-4"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        stroke-width="1.9"
      >
        <path d="M12 4v11m0 0 4.5-4.5M12 15l-4.5-4.5M5 19h14" />
      </svg>
      {{ label() }}
    </button>
    @if (open()) {
      <div
        [id]="id + '-menu'"
        role="menu"
        [attr.aria-labelledby]="id + '-button'"
        (keydown)="onMenuKeydown($event)"
        class="absolute right-0 z-40 mt-2 w-60 overflow-hidden rounded-xl border border-slate-200 bg-white p-1 shadow-xl dark:border-slate-700 dark:bg-slate-900"
      >
        <button type="button" role="menuitem" (click)="csv()" class="menu-item">
          <span
            aria-hidden="true"
            class="menu-icon bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300"
            >XLS</span
          >
          <span
            ><strong class="block font-semibold">Excel (CSV)</strong
            ><span class="menu-hint">Apri con Excel o Fogli</span></span
          >
        </button>
        @if (canShare) {
          <button type="button" role="menuitem" (click)="share()" class="menu-item">
            <span
              aria-hidden="true"
              class="menu-icon bg-sky-100 text-sky-800 dark:bg-sky-950 dark:text-sky-300"
              >↗</span
            >
            <span
              ><strong class="block font-semibold">Condividi</strong
              ><span class="menu-hint">WhatsApp, Telegram…</span></span
            >
          </button>
        }
        <button type="button" role="menuitem" (click)="copy()" class="menu-item">
          <span
            aria-hidden="true"
            class="menu-icon bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-200"
            >⧉</span
          >
          <span
            ><strong class="block font-semibold">Copia testo</strong
            ><span class="menu-hint">Da incollare in chat</span></span
          >
        </button>
        <button type="button" role="menuitem" (click)="txt()" class="menu-item">
          <span
            aria-hidden="true"
            class="menu-icon bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-200"
            >TXT</span
          >
          <span
            ><strong class="block font-semibold">File di testo</strong
            ><span class="menu-hint">Scarica .txt</span></span
          >
        </button>
        <button type="button" role="menuitem" (click)="print()" class="menu-item">
          <span
            aria-hidden="true"
            class="menu-icon bg-rose-100 text-rose-800 dark:bg-rose-950 dark:text-rose-300"
            >PDF</span
          >
          <span
            ><strong class="block font-semibold">Stampa o PDF</strong
            ><span class="menu-hint">Scegli “Salva come PDF”</span></span
          >
        </button>
      </div>
    }
    <p
      role="status"
      aria-live="polite"
      class="pointer-events-none absolute right-0 top-full z-40 mt-2 whitespace-nowrap"
    >
      @if (feedback(); as message) {
        <span
          class="block rounded-lg bg-slate-900 px-3 py-2 text-xs font-semibold text-white shadow-lg dark:bg-white dark:text-slate-900"
          >{{ message }}</span
        >
      }
    </p>
  `,
  styles: `
    @reference '../../../styles.css';
    .menu-item {
      @apply flex min-h-12 w-full items-center gap-3 rounded-lg px-2.5 py-2 text-left text-sm hover:bg-slate-100 focus-visible:bg-slate-100 focus-visible:outline-none dark:hover:bg-slate-800 dark:focus-visible:bg-slate-800;
    }
    .menu-icon {
      @apply flex h-8 w-9 shrink-0 items-center justify-center rounded-md text-[10px] font-black tracking-wide;
    }
    .menu-hint {
      @apply block text-xs text-slate-500 dark:text-slate-400;
    }
  `,
})
export class ExportMenu {
  readonly payload = input.required<ExportPayload>();
  readonly label = input('Esporta');
  readonly open = signal(false);
  readonly feedback = signal<string | null>(null);
  readonly id = `export-${nextId++}`;
  private readonly exporter = inject(ExportService);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly trigger = viewChild.required<ElementRef<HTMLButtonElement>>('trigger');
  readonly canShare = this.exporter.canShare();
  private feedbackTimer?: ReturnType<typeof setTimeout>;

  toggle(): void {
    this.open.update((open) => !open);
    if (this.open()) {
      queueMicrotask(() =>
        this.host.nativeElement.querySelector<HTMLButtonElement>('[role="menuitem"]')?.focus(),
      );
    }
  }

  close(focusTrigger = false): void {
    if (!this.open()) return;
    this.open.set(false);
    if (focusTrigger) this.trigger().nativeElement.focus();
  }

  onDocumentClick(event: MouseEvent): void {
    if (!this.host.nativeElement.contains(event.target as Node)) this.close();
  }

  onMenuKeydown(event: KeyboardEvent): void {
    if (!['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(event.key)) return;
    event.preventDefault();
    const items = [
      ...this.host.nativeElement.querySelectorAll<HTMLButtonElement>('[role="menuitem"]'),
    ];
    const current = items.indexOf(document.activeElement as HTMLButtonElement);
    const next =
      event.key === 'Home'
        ? 0
        : event.key === 'End'
          ? items.length - 1
          : (current + (event.key === 'ArrowDown' ? 1 : -1) + items.length) % items.length;
    items[next]?.focus();
  }

  csv(): void {
    this.exporter.downloadCsv(this.payload());
    this.done('File Excel scaricato');
  }

  txt(): void {
    this.exporter.downloadText(this.payload());
    this.done('File di testo scaricato');
  }

  async copy(): Promise<void> {
    const copied = await this.exporter.copyText(this.payload());
    this.done(copied ? 'Testo copiato' : 'Copia non riuscita');
  }

  async share(): Promise<void> {
    this.close();
    await this.exporter.share(this.payload());
  }

  print(): void {
    this.close();
    this.exporter.print(this.payload());
  }

  private done(message: string): void {
    this.close(true);
    this.feedback.set(message);
    clearTimeout(this.feedbackTimer);
    this.feedbackTimer = setTimeout(() => this.feedback.set(null), 2200);
  }
}
