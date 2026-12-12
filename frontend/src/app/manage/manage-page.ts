import { Component } from '@angular/core';
import { CatalogManager } from '../catalog/catalog-manager/catalog-manager';
import { EntryTable } from '../entry/entry-table/entry-table';

/** "Einträge verwalten": table of all entries plus maintenance of the lookup values. */
@Component({
  selector: 'app-manage-page',
  imports: [EntryTable, CatalogManager],
  // Wide container so the table and the three catalog columns get room in full screen.
  template: `
    <div class="mx-auto max-w-[1600px]">
      <h1 class="text-xl font-semibold text-stone-900">Einträge verwalten</h1>

      <section class="mt-6">
        <app-entry-table />
      </section>

      <section class="mt-10">
        <app-catalog-manager />
      </section>
    </div>
  `,
})
export class ManagePage {}
