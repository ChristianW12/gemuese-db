import { Routes } from '@angular/router';
import type { EntryForm } from './entry/entry-form/entry-form';
import type { EntryTableEdit } from './entry/entry-table/entry-table-edit/entry-table-edit';
import type { SheetFormatPage } from './label/sheet-format-page/sheet-format-page';
import type { TemplateBuilder } from './label/template-builder/template-builder';

/** Asks before unsaved changes of a label template are lost. */
const confirmLeave = (page: TemplateBuilder) => page.canLeave();

/** Asks before unsaved changes of an entry form are lost. */
const confirmLeaveEntry = (page: EntryForm) => page.canLeave();

/** Asks before unsaved changes of an edited table are lost. */
const confirmLeaveTable = (page: EntryTableEdit) => page.canLeave();

/** Asks before unsaved changes of a sheet format are lost. */
const confirmLeaveFormat = (page: SheetFormatPage) => page.canLeave();

// Pages are loaded lazily, so the app only loads the code of the page being shown.
export const routes: Routes = [
  { path: '', pathMatch: 'full', redirectTo: 'eintraege' },
  {
    path: 'eintraege',
    title: 'Alle Einträge',
    loadComponent: () => import('./entry/entry-list/entry-list').then((m) => m.EntryList),
  },
  {
    // Must come before ":id", otherwise "neu" would be treated as an ID.
    path: 'eintraege/neu',
    title: 'Neuer Eintrag',
    canDeactivate: [confirmLeaveEntry],
    loadComponent: () => import('./entry/entry-form/entry-form').then((m) => m.EntryForm),
  },
  {
    path: 'eintraege/:id',
    title: 'Eintrag',
    loadComponent: () => import('./entry/entry-detail/entry-detail').then((m) => m.EntryDetail),
  },
  {
    path: 'eintraege/:id/bearbeiten',
    title: 'Eintrag bearbeiten',
    canDeactivate: [confirmLeaveEntry],
    loadComponent: () => import('./entry/entry-form/entry-form').then((m) => m.EntryForm),
  },
  {
    path: 'tabelle',
    title: 'Tabelle',
    loadComponent: () => import('./entry/entry-table/entry-table').then((m) => m.EntryTable),
  },
  {
    // ":id" is the type whose entries are edited.
    path: 'tabelle/:id/bearbeiten',
    title: 'Tabelle bearbeiten',
    canDeactivate: [confirmLeaveTable],
    loadComponent: () =>
      import('./entry/entry-table/entry-table-edit/entry-table-edit').then((m) => m.EntryTableEdit),
  },
  {
    path: 'schema',
    title: 'Arten & Schema',
    loadComponent: () => import('./schema/schema-page/schema-page').then((m) => m.SchemaPage),
  },
  {
    path: 'import',
    title: 'Import',
    loadComponent: () => import('./import/import-page/import-page').then((m) => m.ImportPage),
  },
  {
    path: 'etiketten',
    title: 'Etiketten',
    loadComponent: () => import('./label/template-list/template-list').then((m) => m.TemplateList),
  },
  {
    // The fixed paths must come before ":id".
    path: 'etiketten/formate',
    title: 'Bogenformate',
    canDeactivate: [confirmLeaveFormat],
    loadComponent: () =>
      import('./label/sheet-format-page/sheet-format-page').then((m) => m.SheetFormatPage),
  },
  {
    path: 'etiketten/drucken',
    title: 'Etiketten drucken',
    loadComponent: () => import('./label/label-print/label-print').then((m) => m.LabelPrint),
  },
  {
    path: 'etiketten/neu',
    title: 'Neue Vorlage',
    canDeactivate: [confirmLeave],
    loadComponent: () =>
      import('./label/template-builder/template-builder').then((m) => m.TemplateBuilder),
  },
  {
    path: 'etiketten/:id',
    title: 'Vorlage bearbeiten',
    canDeactivate: [confirmLeave],
    loadComponent: () =>
      import('./label/template-builder/template-builder').then((m) => m.TemplateBuilder),
  },
  // The former page "Einträge verwalten" was replaced by "Arten & Schema".
  { path: 'verwalten', redirectTo: 'schema' },
  { path: '**', redirectTo: 'eintraege' },
];
