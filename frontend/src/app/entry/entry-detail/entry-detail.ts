import { Component, OnInit, computed, inject, input, signal } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { AvailabilityIcon } from '../../shared/availability-icon/availability-icon';
import { ConfirmDialog } from '../../shared/confirm-dialog/confirm-dialog';
import { errorMessage } from '../../shared/errors';
import { formatAttributeValue, formatDate } from '../../shared/format';
import { ToastService } from '../../shared/toast/toast.service';
import { Entry, EntryService } from '../entry.service';

/** Shows one entry with all images and details. */
@Component({
  selector: 'app-entry-detail',
  imports: [RouterLink, ConfirmDialog, AvailabilityIcon],
  templateUrl: './entry-detail.html',
  host: {
    class: 'flex min-h-0 flex-1 flex-col overflow-hidden',
    '(document:keydown)': 'onKeydown($event)',
  },
})
export class EntryDetail implements OnInit {
  /** Route parameter :id. */
  readonly id = input.required<string>();

  private readonly entries = inject(EntryService);
  private readonly toast = inject(ToastService);
  private readonly router = inject(Router);

  protected readonly entry = signal<Entry | null>(null);
  protected readonly error = signal('');
  protected readonly formatDate = formatDate;
  protected readonly formatAttributeValue = formatAttributeValue;

  /** The image shown large; starts with the cover (the backend sends it first). */
  protected readonly selectedImageId = signal<number | null>(null);
  protected readonly selectedImage = computed(() => {
    const imgs = this.entry()?.images ?? [];
    return imgs.find((img) => img.id === this.selectedImageId()) ?? imgs[0] ?? null;
  });

  async ngOnInit(): Promise<void> {
    try {
      this.entry.set(await this.entries.get(Number(this.id())));
    } catch (err) {
      this.error.set(errorMessage(err));
    }
  }

  /** Left/Right arrow keys cycle through images when the entry has more than one. */
  protected onKeydown(event: KeyboardEvent): void {
    if (event.ctrlKey || event.metaKey || event.altKey || event.shiftKey) return;
    if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
    if (document.querySelector('dialog[open]')) return;
    const target = event.target;
    if (
      target instanceof Element &&
      target.matches('input, textarea, select, [contenteditable="true"]')
    ) {
      return;
    }
    const imgs = this.entry()?.images ?? [];
    if (imgs.length <= 1) return;

    event.preventDefault();
    const currentIdx = Math.max(
      0,
      imgs.findIndex((img) => img.id === this.selectedImage()?.id),
    );
    const delta = event.key === 'ArrowRight' ? 1 : -1;
    const nextIdx = (currentIdx + delta + imgs.length) % imgs.length;
    this.selectedImageId.set(imgs[nextIdx].id);
  }

  protected async delete(): Promise<void> {
    try {
      const name = this.entry()?.name;
      await this.entries.delete(Number(this.id()));
      this.toast.show(name ? `Eintrag „${name}“ gelöscht` : 'Eintrag gelöscht');
      await this.router.navigate(['/eintraege']);
    } catch (err) {
      this.error.set(errorMessage(err));
    }
  }
}
