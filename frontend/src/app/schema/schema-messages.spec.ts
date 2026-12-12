import { attributeDeleteText, filledText, typeInUseText } from './schema-messages';

describe('schema-messages', () => {
  it('names the lost values when a filled column is deleted', () => {
    expect(attributeDeleteText('Kochtyp', 'Kartoffel', 480, 1612)).toEqual({
      title: 'Spalte „Kochtyp“ löschen?',
      message:
        'Diese Spalte ist bei 480 von 1.612 „Kartoffel“-Einträgen ausgefüllt. Beim Löschen gehen diese gespeicherten Werte unwiderruflich verloren.',
    });
  });

  it('uses the singular for exactly one filled entry', () => {
    expect(attributeDeleteText('Kochtyp', 'Kartoffel', 1, 5).message).toBe(
      'Diese Spalte ist bei 1 „Kartoffel“-Eintrag ausgefüllt. Beim Löschen geht dieser gespeicherte Wert unwiderruflich verloren.',
    );
  });

  it('says the column is empty when no entry has a value', () => {
    expect(attributeDeleteText('Wuchshöhe', 'Tomate', 0, 612)).toEqual({
      title: 'Spalte „Wuchshöhe“ entfernen?',
      message:
        'Die Spalte wird aus „Tomate“ entfernt. Bei allen 612 Einträgen dieser Art ist sie aktuell leer.',
    });
  });

  it('keeps it short for a type without entries', () => {
    expect(attributeDeleteText('Wuchshöhe', 'Tomate', 0, 0).message).toBe(
      'Die Spalte wird aus „Tomate“ entfernt.',
    );
  });

  it('explains why a used type cannot be deleted', () => {
    expect(typeInUseText('Tomate', 0)).toBeNull();
    expect(typeInUseText('Tomate', 1)).toBe(
      '„Tomate“ wird noch von 1 Eintrag verwendet und kann daher nicht gelöscht werden.',
    );
    expect(typeInUseText('Tomate', 1200)).toBe(
      '„Tomate“ wird noch von 1.200 Einträgen verwendet und kann daher nicht gelöscht werden.',
    );
  });

  it('describes how many entries are filled', () => {
    expect(filledText(480, 612)).toBe('bei 480 von 612 Einträgen ausgefüllt');
    expect(filledText(0, 612)).toBe('bei keinem Eintrag ausgefüllt');
    expect(filledText(0, 0)).toBe('noch keine Einträge');
  });
});
