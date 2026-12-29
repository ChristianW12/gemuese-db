import { WritableSignal, computed, signal } from '@angular/core';
import { nameKey } from '../../../schema/known-attributes';
import type { Attribute } from '../../../schema/schema.service';
import { valuesFromEntry } from '../../entry-form/attribute-values';
import type { Row, RowInput, ValueInput } from '../../entry.service';

/** Editable fields of one table row. */
interface RowDraft {
  name: string;
  number: string;
  description: string;
  available: boolean;
  /** Texts of the attributes by id. Select fields hold the name of the option. */
  text: Record<number, string>;
}

/** Numbers as the backend accepts them, with a decimal comma or dot. */
const NUMBER = /^[+-]?(\d+([.,]\d*)?|[.,]\d+)$/;

function isInvalidNumber(attribute: Attribute, text: string): boolean {
  const value = text.trim();
  return String(attribute.fieldType) === 'number' && value !== '' && !NUMBER.test(value);
}

/** Reads the attribute texts of a loaded row. */
function textsFromRow(row: Row): Record<number, string> {
  const { text, options } = valuesFromEntry(row);
  for (const [id, option] of Object.entries(options)) text[Number(id)] = option?.name ?? '';
  return text;
}

/**
 * The value sent to the backend. The text of a select field becomes one of its
 * options, regardless of case. An unknown text is sent by name, so the backend
 * creates the option when the table is saved.
 */
function toValueInput(attribute: Attribute, text: string): ValueInput {
  const input: ValueInput = { attributeId: attribute.id, value: text, optionId: null };
  if (String(attribute.fieldType) !== 'select') return input;
  const name = text.trim();
  const options = attribute.options ?? [];
  const option =
    options.find((o) => o.name === name) ?? options.find((o) => nameKey(o.name) === nameKey(name));
  return option ? { ...input, value: '', optionId: option.id } : { ...input, value: name };
}

/**
 * One entry while its table is edited. Every row has its own signals, so typing
 * in a cell only updates this row, even in tables with many entries.
 */
export class EditRow {
  readonly id: number;
  private readonly state: WritableSignal<RowDraft>;

  /** The row as it is sent to the backend. */
  readonly input = computed<RowInput>(() => {
    const { name, number, description, available, text } = this.state();
    return {
      id: this.id,
      name,
      number,
      description,
      available,
      values: this.attributes.map((a) => toValueInput(a, text[a.id] ?? '')),
    };
  });

  /** The input at load or last save as JSON, to find out whether the row changed. */
  private readonly saved = signal('');
  readonly changed = computed(() => JSON.stringify(this.input()) !== this.saved());

  readonly nameMissing = computed(() => this.state().name.trim() === '');

  /** Ids of number attributes whose text is not a number. */
  readonly invalidNumbers = computed<ReadonlySet<number>>(() => {
    const { text } = this.state();
    const invalid = this.attributes.filter((a) => isInvalidNumber(a, text[a.id] ?? ''));
    return new Set(invalid.map((a) => a.id));
  });

  readonly valid = computed(() => !this.nameMissing() && this.invalidNumbers().size === 0);

  constructor(
    row: Row,
    private readonly attributes: readonly Attribute[],
  ) {
    this.id = row.id;
    this.state = signal<RowDraft>({
      name: row.name,
      number: row.number,
      description: row.description,
      available: row.available,
      text: textsFromRow(row),
    });
    this.markSaved(this.input());
  }

  get draft(): RowDraft {
    return this.state();
  }

  /** Changes one or more of the fields every entry has. */
  patch(change: Partial<Omit<RowDraft, 'text'>>): void {
    this.state.update((d) => ({ ...d, ...change }));
  }

  setText(attributeId: number, text: string): void {
    this.state.update((d) => ({ ...d, text: { ...d.text, [attributeId]: text } }));
  }

  /** The value to offer in other rows, or "" when it is empty or not valid. */
  valueToOffer(attribute: Attribute): string {
    const text = (this.state().text[attribute.id] ?? '').trim();
    return isInvalidNumber(attribute, text) ? '' : text;
  }

  /** Remembers what was saved. Later changes make the row count as changed again. */
  markSaved(input: RowInput): void {
    this.saved.set(JSON.stringify(input));
  }
}
