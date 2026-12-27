import { Attribute, FIELD_TYPE_LABELS, FieldType, PlantType } from './schema.service';

/**
 * Every type has its own columns, but columns with the same name mean the same
 * thing ("Farbe" of Tomate and Kartoffel). These functions derive the overall
 * list of columns and their values from the schema of all types.
 */

/** A column name with its field type and all types that have it. */
export interface KnownAttribute {
  name: string;
  fieldType: FieldType;
  typeNames: string[];
}

/** Names are equal when they only differ in case or surrounding spaces. */
export function nameKey(name: string): string {
  return name.trim().toLowerCase();
}

/** All columns of all types, one item per name and field type. */
export function knownAttributes(types: readonly PlantType[]): KnownAttribute[] {
  const known = new Map<string, KnownAttribute>();
  for (const t of types) {
    for (const a of t.attributes ?? []) {
      const key = `${a.fieldType}|${nameKey(a.name)}`;
      const item = known.get(key);
      if (item) item.typeNames.push(t.name);
      else known.set(key, { name: a.name, fieldType: a.fieldType, typeNames: [t.name] });
    }
  }
  return [...known.values()];
}

/** Where a known column is used, e.g. "Auswahl bei Kartoffel, Tomate und 3 weiteren". */
export function usageText(a: KnownAttribute): string {
  const label = a.fieldType === FieldType.$zero ? '' : FIELD_TYPE_LABELS[a.fieldType];
  const more = a.typeNames.length - 2;
  const names = a.typeNames.slice(0, 2).join(', ');
  return `${label} bei ${names}${more > 0 ? ` und ${more} weiteren` : ''}`;
}

/**
 * Select values that columns with the same name have in other types but that
 * are missing in this column, e.g. "Gelb" of Tomate for "Farbe" of Kartoffel.
 */
export function optionNamesOfOtherTypes(
  types: readonly PlantType[],
  attribute: Attribute,
): string[] {
  const seen = new Set((attribute.options ?? []).map((o) => nameKey(o.name)));
  const names: string[] = [];
  for (const a of types.flatMap((t) => t.attributes ?? [])) {
    if (a.fieldType !== FieldType.FieldSelect || nameKey(a.name) !== nameKey(attribute.name)) {
      continue;
    }
    for (const o of a.options ?? []) {
      if (seen.has(nameKey(o.name))) continue;
      seen.add(nameKey(o.name));
      names.push(o.name);
    }
  }
  return names;
}
