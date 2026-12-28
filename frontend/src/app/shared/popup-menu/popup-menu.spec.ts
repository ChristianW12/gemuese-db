import { TestBed } from '@angular/core/testing';
import { PopupMenu, PopupMenuItem } from './popup-menu';

describe('PopupMenu', () => {
  function render() {
    const first = vi.fn();
    const second = vi.fn();
    const items: PopupMenuItem[] = [
      { label: 'Öffnen', action: first },
      { label: 'Bearbeiten', action: second },
    ];
    const fixture = TestBed.createComponent(PopupMenu);
    fixture.componentRef.setInput('items', items);
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;
    return { fixture, el, first, second };
  }

  it('opens at the requested position, runs an action and closes', () => {
    const { fixture, el, first, second } = render();
    expect(el.querySelector('[role="menu"]')).toBeNull();

    fixture.componentInstance.open(40, 60);
    fixture.detectChanges();
    const buttons = [...el.querySelectorAll<HTMLButtonElement>('[role="menuitem"]')];
    expect(buttons.map((b) => b.textContent?.trim())).toEqual(['Öffnen', 'Bearbeiten']);

    buttons[1].click();
    fixture.detectChanges();
    expect(first).not.toHaveBeenCalled();
    expect(second).toHaveBeenCalledTimes(1);
    expect(el.querySelector('[role="menu"]')).toBeNull();
  });

  it('supports keyboard navigation and closes on Escape', () => {
    const { fixture, el, second } = render();
    fixture.componentInstance.open(20, 20);
    fixture.detectChanges();

    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', cancelable: true }));
    fixture.detectChanges();
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', cancelable: true }));
    fixture.detectChanges();
    expect(second).toHaveBeenCalledTimes(1);
    expect(el.querySelector('[role="menu"]')).toBeNull();

    fixture.componentInstance.open(20, 20);
    fixture.detectChanges();
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', cancelable: true }));
    fixture.detectChanges();
    expect(el.querySelector('[role="menu"]')).toBeNull();
  });

  it('closes on outside click', () => {
    const { fixture, el } = render();
    fixture.componentInstance.open(20, 20);
    fixture.detectChanges();
    expect(el.querySelector('[role="menu"]')).not.toBeNull();

    document.body.click();
    fixture.detectChanges();
    expect(el.querySelector('[role="menu"]')).toBeNull();
  });
});
