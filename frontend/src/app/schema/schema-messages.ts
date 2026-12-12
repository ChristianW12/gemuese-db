import { formatNumber } from '../shared/format';

/** Title and text for a confirmation dialog. */
export interface ConfirmText {
  title: string;
  message: string;
}

/**
 * Confirmation text for deleting a column. It names exactly how many stored
 * values are lost, so nobody deletes filled data by accident.
 */
export function attributeDeleteText(
  attributeName: string,
  typeName: string,
  filledCount: number,
  entryCount: number,
): ConfirmText {
  if (filledCount === 1) {
    return {
      title: `Spalte „${attributeName}“ löschen?`,
      message: `Diese Spalte ist bei 1 „${typeName}“-Eintrag ausgefüllt. Beim Löschen geht dieser gespeicherte Wert unwiderruflich verloren.`,
    };
  }
  if (filledCount > 1) {
    return {
      title: `Spalte „${attributeName}“ löschen?`,
      message: `Diese Spalte ist bei ${formatNumber(filledCount)} von ${formatNumber(entryCount)} „${typeName}“-Einträgen ausgefüllt. Beim Löschen gehen diese gespeicherten Werte unwiderruflich verloren.`,
    };
  }
  if (entryCount > 0) {
    return {
      title: `Spalte „${attributeName}“ entfernen?`,
      message: `Die Spalte wird aus „${typeName}“ entfernt. Bei allen ${formatNumber(entryCount)} Einträgen dieser Art ist sie aktuell leer.`,
    };
  }
  return {
    title: `Spalte „${attributeName}“ entfernen?`,
    message: `Die Spalte wird aus „${typeName}“ entfernt.`,
  };
}

/** Why a type cannot be deleted, or null when it has no entries. */
export function typeInUseText(typeName: string, entryCount: number): string | null {
  if (entryCount === 0) return null;
  const entries = entryCount === 1 ? '1 Eintrag' : `${formatNumber(entryCount)} Einträgen`;
  return `„${typeName}“ wird noch von ${entries} verwendet und kann daher nicht gelöscht werden.`;
}

/** How many entries have a value for a column, e.g. "bei 480 von 612 Einträgen ausgefüllt". */
export function filledText(filledCount: number, entryCount: number): string {
  if (entryCount === 0) return 'noch keine Einträge';
  if (filledCount === 0) return 'bei keinem Eintrag ausgefüllt';
  return `bei ${formatNumber(filledCount)} von ${formatNumber(entryCount)} ${entryCount === 1 ? 'Eintrag' : 'Einträgen'} ausgefüllt`;
}
