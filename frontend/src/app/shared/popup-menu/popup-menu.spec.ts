import { TestBed } from '@angular/core/testing';
import { PopupMenu, PopupMenuItem } from './popup-menu';

describe('PopupMenu', () => {
  afterEach(() => vi.restoreAllMocks());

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

  it('stays inside the window, even when the items only arrive after opening', () => {
    const { fixture, el } = render();
    vi.spyOn(HTMLElement.prototype, 'offsetWidth', 'get').mockReturnValue(180);
    vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockReturnValue(100);
    fixture.componentRef.setInput('items', []);
    fixture.detectChanges();

    fixture.componentInstance.open(window.innerWidth - 5, window.innerHeight - 20);
    fixture.componentRef.setInput('items', [{ label: 'Öffnen', action: vi.fn() }]);
    fixture.detectChanges();
    const menu = el.querySelector<HTMLElement>('[role="menu"]')!;
    expect(menu.style.left).toBe(`${window.innerWidth - 180 - 8}px`);
    expect(menu.style.top).toBe(`${window.innerHeight - 100 - 8}px`);
  });

  it('closes on a right-click elsewhere and when an element scrolls', () => {
    const { fixture, el } = render();
    const menu = () => el.querySelector('[role="menu"]');
    const other = document.body.appendChild(document.createElement('div'));
    // Scroll events of elements do not bubble.
    for (const event of [new MouseEvent('contextmenu', { bubbles: true }), new Event('scroll')]) {
      fixture.componentInstance.open(20, 20);
      fixture.detectChanges();
      menu()!.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true }));
      fixture.detectChanges();
      expect(menu()).not.toBeNull();

      other.dispatchEvent(event);
      fixture.detectChanges();
      expect(menu()).toBeNull();
    }
    other.remove();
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
