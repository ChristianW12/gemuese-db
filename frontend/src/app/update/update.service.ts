import { Injectable, signal } from '@angular/core';
import { Service as UpdateApi } from '../../../bindings/gemuese-db/internal/update';
import type { Info } from '../../../bindings/gemuese-db/internal/update';
import { errorMessage } from '../shared/errors';

export type { Info };

/** Where the update stands: ready to install, running, finished or failed. */
export type UpdateState = 'idle' | 'installing' | 'installed' | 'error';

/**
 * Looks for a newer version once at startup and installs it on request.
 * The new version replaces the program file; it runs at the next start.
 */
@Injectable({ providedIn: 'root' })
export class UpdateService {
  /** Result of the check; null until the check has run. */
  readonly info = signal<Info | null>(null);
  readonly state = signal<UpdateState>('idle');
  readonly error = signal('');

  /** Checks for a newer version. Failures stay silent: no connection must not disturb the app. */
  async check(): Promise<void> {
    try {
      this.info.set(await UpdateApi.Check());
    } catch (err) {
      console.warn('Update-Prüfung fehlgeschlagen:', errorMessage(err));
    }
  }

  /** Downloads and installs the new version. */
  async install(): Promise<void> {
    if (this.state() === 'installing') return;
    this.state.set('installing');
    this.error.set('');
    try {
      await UpdateApi.Install();
      this.state.set('installed');
    } catch (err) {
      this.error.set(errorMessage(err));
      this.state.set('error');
    }
  }
}
