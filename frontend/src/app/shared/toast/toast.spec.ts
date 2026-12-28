import { TestBed } from '@angular/core/testing';
import { ToastContainer } from './toast-container';
import { ToastService } from './toast.service';

describe('ToastService & ToastContainer', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('shows notifications with detail and auto-dismisses after the timeout', () => {
    const service = TestBed.inject(ToastService);
    service.show('Eintrag „Ochsenherz“ gespeichert', 'Tomate', 4000);
    expect(service.toasts()).toHaveLength(1);
    expect(service.toasts()[0]).toMatchObject({
      title: 'Eintrag „Ochsenherz“ gespeichert',
      detail: 'Tomate',
    });

    vi.advanceTimersByTime(3999);
    expect(service.toasts()).toHaveLength(1);

    vi.advanceTimersByTime(1);
    expect(service.toasts()).toHaveLength(0);
  });

  it('pauses auto-dismiss on hover and resumes when leaving', () => {
    const service = TestBed.inject(ToastService);
    const id = service.show('Gespeichert', undefined, 4000);

    vi.advanceTimersByTime(2000);
    service.pause(id);
    vi.advanceTimersByTime(10000);
    expect(service.toasts()).toHaveLength(1);

    service.resume(id, 2000);
    vi.advanceTimersByTime(1999);
    expect(service.toasts()).toHaveLength(1);
    vi.advanceTimersByTime(1);
    expect(service.toasts()).toHaveLength(0);
  });

  it('caps the number of simultaneous notifications to four', () => {
    const service = TestBed.inject(ToastService);
    for (let i = 1; i <= 5; i++) {
      service.show(`Meldung ${i}`);
    }
    expect(service.toasts().map((t) => t.title)).toEqual([
      'Meldung 2',
      'Meldung 3',
      'Meldung 4',
      'Meldung 5',
    ]);
  });

  it('renders notifications in ToastContainer and dismisses on close button click', () => {
    const fixture = TestBed.createComponent(ToastContainer);
    const service = TestBed.inject(ToastService);
    service.show('Vorlage „Tomaten“ gespeichert', 'Bogenformat: 3 x 8');
    fixture.detectChanges();

    const el = fixture.nativeElement as HTMLElement;
    expect(el.textContent).toContain('Vorlage „Tomaten“ gespeichert');
    expect(el.textContent).toContain('Bogenformat: 3 x 8');

    el.querySelector<HTMLButtonElement>('button[aria-label="Meldung schließen"]')!.click();
    fixture.detectChanges();
    expect(service.toasts()).toHaveLength(0);
    expect(el.querySelector('[role="status"]')).toBeNull();
  });
});
