// Input types that hold text, so copy and paste make sense there.
const TEXT_FIELDS = [
  'textarea',
  'input:not([type])',
  'input[type="text"]',
  'input[type="search"]',
  'input[type="number"]',
  'input[type="date"]',
].join(',');

/**
 * Suppresses the browser context menu everywhere except in text fields or when
 * text is selected. Done in script because Wails always shows the menu in debug builds.
 */
export function restrictContextMenu(event: Event): void {
  const target = event.target;
  if (target instanceof Element && target.matches(TEXT_FIELDS)) {
    return;
  }
  const selection = window.getSelection()?.toString().trim() ?? '';
  if (selection !== '') {
    return;
  }
  event.preventDefault();
}
