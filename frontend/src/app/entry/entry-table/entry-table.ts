import { Component, OnInit, computed, inject, signal, viewChild } from '@angular/core';
import { RouterLink } from '@angular/router';
import { ConfirmDialog } from '../../shared/confirm-dialog/confirm-dialog';
import { errorMessage } from '../../shared/errors';
import { formatDate, joinNames } from '../../shared/format';
import { fuzzyFilter } from '../../shared/fuzzy';
import { EntryService, Summary } from '../entry.service';

/** Table of all entries for the management page, with edit and delete actions. */
@Component({
  selector: 'app-entry-table',
  imports: [RouterLink, ConfirmDialog],
  templateUrl: './entry-table.html',
})
export class EntryTable implements OnInit {
  private readonly entries = inject(EntryService);

  protected readonly all = signal<Summary[]>([]);
  protected readonly query = signal('');
  protected readonly error = signal('');
  protected readonly formatDate = formatDate;

  /** The entry waiting for delete confirmation. */
  protected readonly toDelete = signal<Summary | null>(null);
  private readonly confirmDialog = viewChild.required(ConfirmDialog);

  protected readonly filtered = computed(() =>
    this.query().trim()
      ? fuzzyFilter(
          this.all(),
          this.query(),
          (e) => `${e.name} ${joinNames(e.variety, e.genus, e.color)}`,
        )
      : this.all(),
  );

  async ngOnInit(): Promise<void> {
    await this.reload();
  }

  protected askDelete(entry: Summary): void {
    this.toDelete.set(entry);
    this.confirmDialog().show();
  }

  protected async delete(): Promise<void> {
    const entry = this.toDelete();
    if (!entry) return;
    try {
      await this.entries.delete(entry.id);
      await this.reload();
    } catch (err) {
      this.error.set(errorMessage(err));
    }
  }

  private async reload(): Promise<void> {
    try {
      this.all.set(await this.entries.list());
      this.error.set('');
    } catch (err) {
      this.error.set(errorMessage(err));
    }
  }
}
