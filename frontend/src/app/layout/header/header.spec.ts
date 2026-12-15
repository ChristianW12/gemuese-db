import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { Info, UpdateService, UpdateState } from '../../update/update.service';
import { Header } from './header';

describe('Header update button', () => {
  /** Renders the header with a fake update service in the given state. */
  function render(info: Partial<Info> | null, state: UpdateState = 'idle', error = '') {
    const install = vi.fn();
    const check = vi.fn();
    TestBed.configureTestingModule({
      imports: [Header],
      providers: [
        provideRouter([]),
        {
          provide: UpdateService,
          useValue: {
            info: signal(info),
            state: signal(state),
            error: signal(error),
            check,
            install,
          },
        },
      ],
    });
    const fixture = TestBed.createComponent(Header);
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;
    const button = () =>
      [...el.querySelectorAll('button')].find((b) => b.textContent?.includes('herunterladen'));
    return { el, button, install, check };
  }

  const newer = { available: true, version: 'v0.3.0', current: 'v0.2.0' };

  it('checks for an update when the app starts', () => {
    const { check } = render(null);
    expect(check).toHaveBeenCalledTimes(1);
  });

  it('shows no button before the check has an answer', () => {
    expect(render(null).button()).toBeUndefined();
  });

  it('shows no button when the app is up to date', () => {
    expect(render({ ...newer, available: false }).button()).toBeUndefined();
  });

  it('shows the button for a newer version and installs on click', () => {
    const { button, install } = render(newer);
    expect(button()!.textContent).toContain('Update herunterladen');
    expect(button()!.title).toContain('v0.3.0');
    button()!.click();
    expect(install).toHaveBeenCalledTimes(1);
  });

  it('shows progress while the update is downloading', () => {
    const busy = render(newer, 'installing');
    expect(busy.el.textContent).toContain('Wird heruntergeladen');
    expect(busy.button()).toBeUndefined();
  });

  it('shows the restart hint after the update is installed', () => {
    const done = render(newer, 'installed');
    expect(done.el.textContent).toContain('Update installiert');
    expect(done.button()).toBeUndefined();
  });

  it('shows the error and lets the user try again', () => {
    const { el, button } = render(newer, 'error', 'Die Prüfsumme stimmt nicht.');
    expect(el.querySelector('[role="alert"]')?.textContent).toContain('Prüfsumme');
    expect(button()).toBeDefined();
  });
});
