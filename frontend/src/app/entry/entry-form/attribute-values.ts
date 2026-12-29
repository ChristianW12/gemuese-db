import { nameKey, optionNamesOfOtherTypes } from '../../schema/known-attributes';
import type { Attribute, PlantType } from '../../schema/schema.service';
import type { ComboboxItem } from '../../shared/combobox/combobox';
import type { Suggestion } from '../../shared/suggest-input/suggest-input';
import type { Entry, Summary, ValueInput } from '../entry.service';

/**
 * Values typed into the dynamic fields, keyed by attribute id.
 * Select fields hold the chosen option, all others the raw text.
 * Values of other types stay here when the type is switched back and forth,
 * but only the attributes of the current type are sent on save.
 */
export interface FormValues {
  text: Record<number, string>;
  options: Record<number, ComboboxItem | null>;
}

export function emptyFormValues(): FormValues {
  return { text: {}, options: {} };
}

/** Fills the form fields from a loaded entry or table row. */
export function valuesFromEntry(e: Pick<Entry, 'attributes'>): FormValues {
  const values = emptyFormValues();
  for (const a of e.attributes ?? []) {
    const fieldType = String(a.fieldType);
    if (fieldType === 'select') {
      values.options[a.attributeId] =
        a.optionId !== null ? { id: a.optionId, name: a.value } : null;
    } else if (fieldType === 'number') {
      // Stored with a dot, shown with a German decimal comma; the backend accepts both.
      values.text[a.attributeId] = a.value.replace('.', ',');
    } else {
      values.text[a.attributeId] = a.value;
    }
  }
  return values;
}

/**
 * Options offered by a select field: its own ones and those of equally named
 * columns of other types. The latter do not exist in this column yet and have
 * a negative id; the form creates them when they are chosen.
 */
export function selectItems(types: readonly PlantType[], attribute: Attribute): ComboboxItem[] {
  return [
    ...(attribute.options ?? []),
    ...optionNamesOfOtherTypes(types, attribute).map((name, i) => ({ id: -(i + 1), name })),
  ];
}

/** Key of the stored values shared by all columns with this name and field type. */
export function suggestionKey(a: { name: string; fieldType: unknown }): string {
  return `${String(a.fieldType)}|${nameKey(a.name)}`;
}

/** Different values already stored in text and number columns, by suggestionKey. */
export function valueSuggestions(entries: readonly Summary[]): Map<string, Suggestion[]> {
  const byKey = new Map<string, Set<string>>();
  for (const a of entries.flatMap((e) => e.attributes ?? [])) {
    const fieldType = String(a.fieldType);
    if (fieldType !== 'text' && fieldType !== 'number') continue;
    const key = suggestionKey(a);
    const values = byKey.get(key) ?? new Set<string>();
    values.add(fieldType === 'number' ? a.value.replace('.', ',') : a.value);
    byKey.set(key, values);
  }
  return new Map([...byKey].map(([key, values]) => [key, [...values].map((name) => ({ name }))]));
}

/** True when the entry has at least one filled attribute. */
export function hasFilledValues(e: Entry): boolean {
  return (e.attributes ?? []).some((a) => a.value !== '');
}

/** Builds the values sent to the backend for the attributes of the current type. */
export function toValueInputs(attributes: readonly Attribute[], values: FormValues): ValueInput[] {
  return attributes.map((a) =>
    String(a.fieldType) === 'select'
      ? { attributeId: a.id, value: '', optionId: values.options[a.id]?.id ?? null }
      : { attributeId: a.id, value: values.text[a.id] ?? '', optionId: null },
  );
}
