import { Component, inject } from '@angular/core';
import { Router, RouterOutlet } from '@angular/router';
import { Header } from './layout/header/header';
import { ToastContainer } from './shared/toast/toast-container';

@Component({
  imports: [RouterOutlet, Header, ToastContainer],
  selector: 'app-root',
  styleUrl: './app.css',
  templateUrl: './app.html',
  host: {
    class: 'flex h-screen flex-col overflow-hidden print:block print:h-auto print:overflow-visible',
    '(document:keydown)': 'onKeydown($event)',
  },
})
export class App {
  private readonly router = inject(Router);

  /** Global shortcut: Ctrl+N opens the form for a new entry. */
  protected onKeydown(event: KeyboardEvent): void {
    const mod = event.ctrlKey || event.metaKey;
    if (!mod || event.altKey || event.shiftKey || event.key.toLowerCase() !== 'n') return;
    if (document.querySelector('dialog[open]')) return;
    event.preventDefault();
    void this.router.navigate(['/eintraege/neu']);
  }
}
