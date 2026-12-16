import type { PlantType } from '../../schema/schema.service';
import { formatAttributeValue } from '../../shared/format';
import type { AttributeValue, Summary } from '../entry.service';

/** Id of the sidebar section for the types. Attribute sections use "attr:<id>". */
export const TYPE_SECTION = 'type';

/** A selectable value in the sidebar, with the number of entries using it. */
export interface FilterOption {
  key: string;
  label: string;
  count: number;
}

/** One collapsible block in the sidebar, e.g. "Art" or "Kochtyp". */
export interface FilterSection {
  id: string;
  title: string;
  options: FilterOption[];
  /** For attribute sections: the attribute and the type it belongs to. */
  attributeId?: number;
  typeId?: number;
}

/** Selected values of one attribute. typeId tells which entries the filter applies to. */
export interface AttributeFilter {
  typeId: number;
  keys: ReadonlySet<string>;
}

/** Everything selected in the sidebar. Empty sets mean "no filter". */
export interface FilterSelection {
  types: ReadonlySet<number>;
  attributes: ReadonlyMap<number, AttributeFilter>;
}

/** Availability filter: only unavailable entries, only available ones, or all. */
export type Availability = 'unavailable' | 'available' | 'all';

/** The three positions of the availability slider, from left to right. */
export const AVAILABILITY_STEPS: readonly { value: Availability; label: string }[] = [
  { value: 'unavailable', label: 'Nicht verfügbar' },
  { value: 'available', label: 'Verfügbar' },
  { value: 'all', label: 'Alle' },
];

/** Checks an entry against the availability slider. */
export function matchesAvailability(e: Summary, availability: Availability): boolean {
  if (availability === 'all') return true;
  return availability === 'available' ? e.available : !e.available;
}

/** A single active filter, shown as a removable chip. */
export interface ActiveFilter {
  sectionId: string;
  key: string;
  label: string;
}

export function emptySelection(): FilterSelection {
  return { types: new Set(), attributes: new Map() };
}

export function hasSelection(s: FilterSelection): boolean {
  return s.types.size > 0 || [...s.attributes.values()].some((f) => f.keys.size > 0);
}

/** Only select and boolean columns have a small set of values worth filtering by. */
function isFilterable(fieldType: string): boolean {
  return fieldType === 'select' || fieldType === 'boolean';
}

/** Key of a value for filtering: the option id for select, "1"/"0" for boolean. */
export function valueKey(v: AttributeValue): string {
  return v.optionId !== null ? String(v.optionId) : v.value;
}

/** Card subtitle: the type followed by the select values, e.g. "Tomate · Rot". */
export function cardText(e: Summary): string {
  const selects = (e.attributes ?? []).filter((a) => String(a.fieldType) === 'select');
  return [e.plantType.name, ...selects.map((a) => a.value)].join(' · ');
}

/** Text the fuzzy search looks at: name, number, type and all attribute values except Ja/Nein. */
export function searchText(e: Summary): string {
  const values = (e.attributes ?? [])
    .filter((a) => String(a.fieldType) !== 'boolean')
    .map((a) => formatAttributeValue(a.fieldType, a.value));
  return [e.name, e.number, e.plantType.name, ...values].filter(Boolean).join(' ');
}

/** The "Art" section: all types used by entries, with counts, sorted by name. */
export function typeSection(entries: readonly Summary[]): FilterSection {
  const byId = new Map<number, FilterOption>();
  for (const e of entries) {
    const option = byId.get(e.plantType.id);
    if (option) option.count++;
    else
      byId.set(e.plantType.id, { key: String(e.plantType.id), label: e.plantType.name, count: 1 });
  }
  const options = [...byId.values()].sort((a, b) => a.label.localeCompare(b.label, 'de'));
  return { id: TYPE_SECTION, title: 'Art', options };
}

/**
 * Sections for the filterable columns of the selected types, in type and column
 * order. Only values used by at least one entry are offered. With several types
 * selected, the type name is added to the title, e.g. "Farbe (Tomate)".
 */
export function attributeSections(
  entries: readonly Summary[],
  types: readonly PlantType[],
  selectedTypes: ReadonlySet<number>,
): FilterSection[] {
  if (selectedTypes.size === 0) return [];

  // attribute id -> value key -> number of entries
  const counts = new Map<number, Map<string, number>>();
  for (const e of entries) {
    if (!selectedTypes.has(e.plantType.id)) continue;
    for (const v of e.attributes ?? []) {
      if (!isFilterable(v.fieldType)) continue;
      const c = counts.get(v.attributeId) ?? new Map<string, number>();
      c.set(valueKey(v), (c.get(valueKey(v)) ?? 0) + 1);
      counts.set(v.attributeId, c);
    }
  }

  const sections: FilterSection[] = [];
  for (const t of types) {
    if (!selectedTypes.has(t.id)) continue;
    for (const a of t.attributes ?? []) {
      const c = counts.get(a.id);
      if (!c || !isFilterable(a.fieldType)) continue;

      const candidates =
        String(a.fieldType) === 'select'
          ? (a.options ?? []).map((o) => ({ key: String(o.id), label: o.name }))
          : [
              { key: '1', label: 'Ja' },
              { key: '0', label: 'Nein' },
            ];
      const options = candidates
        .filter((o) => c.has(o.key))
        .map((o) => ({ ...o, count: c.get(o.key)! }));

      sections.push({
        id: `attr:${a.id}`,
        title: selectedTypes.size > 1 ? `${a.name} (${t.name})` : a.name,
        options,
        attributeId: a.id,
        typeId: t.id,
      });
    }
  }
  return sections;
}

/**
 * Checks an entry against the selection. Types are combined with OR.
 * Every attribute filter only applies to entries of its own type; values of
 * the same attribute are combined with OR, different attributes with AND.
 */
export function matchesSelection(e: Summary, s: FilterSelection): boolean {
  if (s.types.size > 0 && !s.types.has(e.plantType.id)) return false;
  for (const [attributeId, f] of s.attributes) {
    if (f.keys.size === 0 || f.typeId !== e.plantType.id) continue;
    const v = (e.attributes ?? []).find((a) => a.attributeId === attributeId);
    if (!v || !f.keys.has(valueKey(v))) return false;
  }
  return true;
}

/**
 * Adds or removes a type. Attribute filters of types that are no longer
 * selected are dropped, so no invisible filter stays active.
 */
export function toggleType(s: FilterSelection, typeId: number): FilterSelection {
  const types = new Set(s.types);
  if (types.has(typeId)) types.delete(typeId);
  else types.add(typeId);

  const attributes = new Map([...s.attributes].filter(([, f]) => types.has(f.typeId)));
  return { types, attributes };
}

/**
 * Drops selected types and values that no entry uses anymore, e.g. after an
 * entry was changed while the list kept its filters. Otherwise such a filter
 * would hide entries without showing a chip for it.
 */
export function pruneSelection(
  s: FilterSelection,
  entries: readonly Summary[],
  types: readonly PlantType[],
): FilterSelection {
  const typeKeys = new Set(typeSection(entries).options.map((o) => o.key));
  const keptTypes = new Set([...s.types].filter((id) => typeKeys.has(String(id))));

  const attributes = new Map<number, AttributeFilter>();
  for (const section of attributeSections(entries, types, keptTypes)) {
    const f = s.attributes.get(section.attributeId!);
    if (!f || f.typeId !== section.typeId) continue;
    const keys = new Set(section.options.map((o) => o.key).filter((k) => f.keys.has(k)));
    if (keys.size) attributes.set(section.attributeId!, { typeId: f.typeId, keys });
  }
  return { types: keptTypes, attributes };
}

/** Adds or removes a value of an attribute filter. */
export function toggleAttribute(
  s: FilterSelection,
  attributeId: number,
  typeId: number,
  key: string,
): FilterSelection {
  const keys = new Set(s.attributes.get(attributeId)?.keys ?? []);
  if (keys.has(key)) keys.delete(key);
  else keys.add(key);

  const attributes = new Map(s.attributes);
  if (keys.size) attributes.set(attributeId, { typeId, keys });
  else attributes.delete(attributeId);
  return { ...s, attributes };
}

/** Selected keys of a section, for highlighting in the sidebar. */
export function selectedKeys(s: FilterSelection, section: FilterSection): ReadonlySet<string> {
  if (section.id === TYPE_SECTION) return new Set([...s.types].map(String));
  return s.attributes.get(section.attributeId!)?.keys ?? new Set();
}

/** Active filters in sidebar order, e.g. "Art: Tomate" or "Farbe: Rot". */
export function activeFilters(
  s: FilterSelection,
  sections: readonly FilterSection[],
): ActiveFilter[] {
  return sections.flatMap((section) => {
    const keys = selectedKeys(s, section);
    return section.options
      .filter((o) => keys.has(o.key))
      .map((o) => ({ sectionId: section.id, key: o.key, label: `${section.title}: ${o.label}` }));
  });
}
