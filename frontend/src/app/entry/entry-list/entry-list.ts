import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { errorMessage } from '../../shared/errors';
import { joinNames } from '../../shared/format';
import { fuzzyFilter } from '../../shared/fuzzy';
import { EntryService, Summary } from '../entry.service';

/** Overview of all entries as cards with cover image and a fuzzy search field. */
@Component({
  selector: 'app-entry-list',
  imports: [RouterLink],
  templateUrl: './entry-list.html',
})
export class EntryList implements OnInit {
  private readonly entries = inject(EntryService);

  protected readonly all = signal<Summary[]>([]);
  protected readonly query = signal('');
  protected readonly loading = signal(true);
  protected readonly error = signal('');

  protected readonly joinNames = joinNames;

  /** Search covers the name and the variety, genus and color names. */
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
    try {
      this.all.set(await this.entries.list());
    } catch (err) {
      this.error.set(errorMessage(err));
    } finally {
      this.loading.set(false);
    }
  }
}
