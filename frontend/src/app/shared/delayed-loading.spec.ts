import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { delayedLoading } from './delayed-loading';

describe('delayedLoading', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('never shows for loads faster than the delay', () => {
    const loading = signal(true);
    const visible = TestBed.runInInjectionContext(() => delayedLoading(loading, 150));
    TestBed.tick();
    expect(visible()).toBe(false);

    vi.advanceTimersByTime(100);
    loading.set(false);
    TestBed.tick();
    vi.advanceTimersByTime(100);
    expect(visible()).toBe(false);
  });

  it('shows after the delay and hides immediately when finished', () => {
    const loading = signal(true);
    const visible = TestBed.runInInjectionContext(() => delayedLoading(loading, 150));
    TestBed.tick();
    expect(visible()).toBe(false);

    vi.advanceTimersByTime(149);
    expect(visible()).toBe(false);

    vi.advanceTimersByTime(1);
    expect(visible()).toBe(true);

    loading.set(false);
    TestBed.tick();
    expect(visible()).toBe(false);
  });
});
