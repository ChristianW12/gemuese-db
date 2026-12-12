import type { Attribute } from '../../schema/schema.service';
import type { ComboboxItem } from '../../shared/combobox/combobox';
import type { Entry, ValueInput } from '../entry.service';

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

/** Fills the form fields from a loaded entry. */
export function valuesFromEntry(e: Entry): FormValues {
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
