import type { Column, Mapping } from './import.service';

/** What a column after the four fixed ones contains. */
export type Role = 'attribute' | 'available' | 'ignore';

/** One column with its chosen role and field type in the mapping step. */
export interface ColumnChoice {
  column: number;
  role: Role;
  fieldType: string;
}

/** Guesses a role from a column header, or "attribute" for anything else. */
function suggestRole(header: string): Role {
  const h = header.trim().toLowerCase();
  if (['verfügbar', 'available'].includes(h)) return 'available';
  return 'attribute';
}

/** Suggests a role for each column. Availability is used only once. */
export function suggestChoices(columns: Column[]): ColumnChoice[] {
  const taken = new Set<Role>();
  return columns.map((c) => {
    const suggested = suggestRole(c.header);
    const role = taken.has(suggested) ? 'attribute' : suggested;
    taken.add(role);
    const fieldType = c.detected === 'empty' ? 'text' : c.detected;
    return { column: c.index, role, fieldType };
  });
}

/** Turns the choices into the mapping the backend expects. */
export function buildMapping(choices: ColumnChoice[]): Mapping {
  return {
    availableColumn: choices.find((c) => c.role === 'available')?.column ?? -1,
    attributes: choices
      .filter((c) => c.role === 'attribute')
      .map((c) => ({ column: c.column, fieldType: c.fieldType })),
  };
}
