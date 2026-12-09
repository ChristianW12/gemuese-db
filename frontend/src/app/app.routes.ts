import { Routes } from '@angular/router';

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
    loadComponent: () => import('./entry/entry-form/entry-form').then((m) => m.EntryForm),
  },
  {
    path: 'verwalten',
    title: 'Einträge verwalten',
    loadComponent: () => import('./manage/manage-page').then((m) => m.ManagePage),
  },
  { path: '**', redirectTo: 'eintraege' },
];
