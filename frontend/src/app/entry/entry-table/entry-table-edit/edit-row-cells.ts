import { Component, input, output, signal } from '@angular/core';
import { Attribute, FieldType } from '../../../schema/schema.service';
import { formatMonths } from '../../../shared/months';
import { SuggestInput, Suggestion } from '../../../shared/suggest-input/suggest-input';
import { EditRow } from './edit-row';

/** Fields look like plain cells until they are hovered or focused. */
const FIELD =
  'w-full rounded border bg-transparent px-2 py-1 text-sm text-stone-900 focus:border-green-700 focus:bg-white focus:outline-none focus:ring-1 focus:ring-green-700';

const NO_SUGGESTIONS: readonly Suggestion[] = [];

/** The cells of one editable table row: <tr app-edit-row [row]="..." [attributes]="..."></tr> */
@Component({
  selector: 'tr[app-edit-row]',
  imports: [SuggestInput],
  templateUrl: './edit-row-cells.html',
  host: { '[class]': "row().changed() ? 'bg-green-50' : 'bg-white'" },
})
export class EditRowCells {
  readonly row = input.required<EditRow>();
  readonly attributes = input.required<readonly Attribute[]>();
  /** Returns the values that already exist in a column. Called when its cell is entered. */
  readonly suggestionsFor = input.required<(attribute: Attribute) => readonly Suggestion[]>();
  /** The user wants to change a month column; the page opens the month picker. */
  readonly editMonths = output<Attribute>();

  protected readonly FieldType = FieldType;
  protected readonly formatMonths = formatMonths;

  protected fieldClass(invalid = false): string {
    return `${FIELD} ${invalid ? 'border-red-600' : 'border-transparent hover:border-stone-300'}`;
  }

  /**
   * Suggestions of the cell that was entered last. They are only collected then,
   * so a table with many rows stays fast.
   */
  private readonly offered = signal<{ id: number; items: readonly Suggestion[] } | null>(null);

  protected offer(attribute: Attribute): void {
    this.offered.set({ id: attribute.id, items: this.suggestionsFor()(attribute) });
  }

  protected suggestions(attribute: Attribute): readonly Suggestion[] {
    const offered = this.offered();
    return offered?.id === attribute.id ? offered.items : NO_SUGGESTIONS;
  }
}
