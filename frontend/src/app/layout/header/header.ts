import { Component, inject } from '@angular/core';
import { RouterLink, RouterLinkActive } from '@angular/router';
import { UpdateService } from '../../update/update.service';

/** Top bar that stays visible on every page. */
@Component({
  selector: 'app-header',
  imports: [RouterLink, RouterLinkActive],
  templateUrl: './header.html',
})
export class Header {
  protected readonly update = inject(UpdateService);

  constructor() {
    // Runs in the background; the app does not wait for the answer.
    void this.update.check();
  }
}
