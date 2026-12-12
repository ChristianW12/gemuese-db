import { Component, OnInit, computed, inject, input, signal } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { AvailabilityIcon } from '../../shared/availability-icon/availability-icon';
import { ConfirmDialog } from '../../shared/confirm-dialog/confirm-dialog';
import { errorMessage } from '../../shared/errors';
import { formatAttributeValue, formatDate } from '../../shared/format';
import { Entry, EntryService } from '../entry.service';

/** Shows one entry with all images and details. */
@Component({
  selector: 'app-entry-detail',
  imports: [RouterLink, ConfirmDialog, AvailabilityIcon],
  templateUrl: './entry-detail.html',
})
export class EntryDetail implements OnInit {
  /** Route parameter :id. */
  readonly id = input.required<string>();

  private readonly entries = inject(EntryService);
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

  protected async delete(): Promise<void> {
    try {
      await this.entries.delete(Number(this.id()));
      await this.router.navigate(['/eintraege']);
    } catch (err) {
      this.error.set(errorMessage(err));
    }
  }
}
