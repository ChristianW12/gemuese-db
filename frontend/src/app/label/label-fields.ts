import type { Entry } from '../entry/entry.service';
import type { Attribute, PlantType } from '../schema/schema.service';
import { formatAttributeValue } from '../shared/format';
import { Align, ImagePosition, ImageSettings, Kind, LabelField } from './label.service';

/** The parts of an entry a label can show. */
export type LabelData = Pick<
  Entry,
  'name' | 'number' | 'description' | 'plantType' | 'available' | 'attributes'
>;

/** German names of the fields every entry has, in the order offered by the builder. */
export const FIXED_FIELDS: readonly { kind: Kind; name: string }[] = [
  { kind: Kind.KindName, name: 'Name' },
  { kind: Kind.KindNumber, name: 'Nummer' },
  { kind: Kind.KindPlantType, name: 'Art' },
  { kind: Kind.KindAvailable, name: 'Verfügbar' },
  { kind: Kind.KindDescription, name: 'Beschreibung' },
];

/** Shown for a missing value when the field is not hidden. */
const PLACEHOLDER = '–';

/**
 * More characters than this never fit on one line of an A4 sheet, even in the
 * smallest font. Cutting long descriptions keeps the page small.
 */
const MAX_CHARS_PER_LINE = 600;

/** Whether an entry can have no value for the field; only then hiding makes sense. */
export function canBeMissing(kind: Kind): boolean {
  return kind === Kind.KindNumber || kind === Kind.KindDescription || kind === Kind.KindAttribute;
}

/** The types a template applies to. */
export function typesInScope(
  scope: { appliesToAll: boolean; plantTypeIds: readonly number[] },
  types: readonly PlantType[],
): PlantType[] {
  return scope.appliesToAll ? [...types] : types.filter((t) => scope.plantTypeIds.includes(t.id));
}

export function appliesTo(
  scope: { appliesToAll: boolean; plantTypeIds: readonly number[] },
  typeId: number,
): boolean {
  return scope.appliesToAll || scope.plantTypeIds.includes(typeId);
}

/** Columns with the same key are treated as one field, e.g. "Farbe" and "farbe". */
function nameKey(name: string): string {
  return name.trim().toLocaleLowerCase('de');
}

/** A column offered by the builder; combines columns with the same name. */
export interface ColumnChoice {
  name: string;
  attributeIds: number[];
  /** Types having the column, if not all types in scope do. Empty = all have it. */
  onlyIn: string[];
}

/** All columns of the given types, combined by name, in type and column order. */
export function columnChoices(types: readonly PlantType[]): ColumnChoice[] {
  const groups = new Map<string, { name: string; attributeIds: number[]; typeNames: string[] }>();
  for (const t of types) {
    const usedKeys = new Set<string>();
    for (const a of t.attributes ?? []) {
      let key = nameKey(a.name);
      // The database only ignores the case of ASCII letters, so one type may have
      // "Größe" and "GRÖßE". They must stay separate fields.
      if (usedKeys.has(key)) key = `${key}#${a.id}`;
      usedKeys.add(key);

      const group = groups.get(key) ?? { name: a.name, attributeIds: [], typeNames: [] };
      group.attributeIds.push(a.id);
      group.typeNames.push(t.name);
      groups.set(key, group);
    }
  }
  return [...groups.values()].map((g) => ({
    name: g.name,
    attributeIds: g.attributeIds,
    onlyIn: g.typeNames.length === types.length ? [] : g.typeNames,
  }));
}

/** All columns by id, to look up names. */
export function attributesById(types: readonly PlantType[]): Map<number, Attribute> {
  return new Map(types.flatMap((t) => (t.attributes ?? []).map((a) => [a.id, a] as const)));
}

/** Name of a field for the builder and as caption. Empty when its column is gone. */
export function fieldName(
  field: Pick<LabelField, 'kind' | 'attributeIds'>,
  attributes: ReadonlyMap<number, Attribute>,
): string {
  if (field.kind === Kind.KindText) return 'Freier Text';
  if (field.kind !== Kind.KindAttribute) {
    return FIXED_FIELDS.find((f) => f.kind === field.kind)?.name ?? '';
  }
  for (const id of field.attributeIds) {
    const a = attributes.get(id);
    if (a) return a.name;
  }
  return '';
}

/** A field with the settings new fields start with. */
export function newField(kind: Kind, attributeIds: number[] = [], text = ''): LabelField {
  return {
    kind,
    text,
    attributeIds,
    // "Rot" alone is often unclear, "Farbe: Rot" is not.
    showLabel: kind === Kind.KindAttribute,
    hideIfMissing: true,
    fontSize: kind === Kind.KindName ? 12 : 9,
    bold: kind === Kind.KindName,
    align: Align.AlignLeft,
    maxLines: kind === Kind.KindDescription ? 3 : 1,
  };
}

/** A field in the builder. name is remembered to find the column again when types change. */
export type NamedField = LabelField & { name: string };

/**
 * Adapts the linked columns to the types in scope: links to other types are
 * dropped, columns with the same name of types without a link are added.
 * added contains the names of the fields that got new links.
 */
export function syncFieldLinks<T extends NamedField>(
  fields: readonly T[],
  scope: readonly PlantType[],
  allTypes: readonly PlantType[],
): { fields: T[]; added: string[] } {
  const byId = attributesById(allTypes);
  const inScope = attributesById(scope);
  // Columns that already belong to a field must not be linked twice.
  const used = new Set(fields.flatMap((f) => f.attributeIds.filter((id) => inScope.has(id))));
  const added: string[] = [];

  const synced = fields.map((f) => {
    if (f.kind !== Kind.KindAttribute) return f;

    // After renaming a column of one type, a field can have several names.
    const linkedNames = f.attributeIds.flatMap((id) => byId.get(id)?.name ?? []);
    const names = new Set((linkedNames.length ? linkedNames : [f.name]).map(nameKey));
    const ids = f.attributeIds.filter((id) => inScope.has(id));
    const linkedTypes = new Set(ids.map((id) => inScope.get(id)!.plantTypeId));

    let gotNew = false;
    for (const t of scope) {
      if (linkedTypes.has(t.id)) continue;
      const match = (t.attributes ?? []).find((a) => names.has(nameKey(a.name)) && !used.has(a.id));
      if (!match) continue;
      ids.push(match.id);
      used.add(match.id);
      gotNew = true;
    }
    const name = linkedNames[0] ?? f.name;
    if (gotNew) added.push(name);
    return { ...f, attributeIds: ids, name };
  });
  return { fields: synced, added };
}

/** A line as it is printed. */
export interface LabelLine {
  text: string;
  fontSize: number;
  bold: boolean;
  align: string;
  maxLines: number;
}

/** Name and value of a field for an entry. An empty value means "missing". */
function resolveField(
  field: LabelField,
  data: LabelData,
  attributes: ReadonlyMap<number, Attribute>,
): { name: string; value: string } {
  const name = fieldName(field, attributes);
  switch (field.kind) {
    case Kind.KindName:
      return { name, value: data.name };
    case Kind.KindNumber:
      return { name, value: data.number };
    case Kind.KindPlantType:
      return { name, value: data.plantType.name };
    case Kind.KindDescription:
      return { name, value: data.description };
    case Kind.KindAvailable:
      // "Ja" is only clear with the field name in front of it.
      if (field.showLabel) return { name, value: data.available ? 'Ja' : 'Nein' };
      return { name, value: data.available ? 'Verfügbar' : 'Nicht verfügbar' };
    case Kind.KindText:
      return { name, value: field.text };
    case Kind.KindAttribute: {
      const a = (data.attributes ?? []).find((v) => field.attributeIds.includes(v.attributeId));
      if (!a) return { name, value: '' };
      return { name: a.name, value: a.value && formatAttributeValue(a.fieldType, a.value) };
    }
    default:
      return { name, value: '' };
  }
}

/**
 * The lines of a label for one entry. Fields without a value are left out, so
 * the following lines move up, or show "–" if hideIfMissing is off.
 */
export function resolveLines(
  fields: readonly LabelField[],
  data: LabelData,
  attributes: ReadonlyMap<number, Attribute>,
): LabelLine[] {
  const lines: LabelLine[] = [];
  for (const f of fields) {
    const { name, value } = resolveField(f, data, attributes);
    const trimmed = value.trim();
    if (!trimmed && (f.hideIfMissing || !canBeMissing(f.kind))) continue;

    const text = trimmed || PLACEHOLDER;
    lines.push({
      text: (f.showLabel && name ? `${name}: ${text}` : text).slice(
        0,
        MAX_CHARS_PER_LINE * f.maxLines,
      ),
      fontSize: f.fontSize,
      bold: f.bold,
      align: f.align,
      maxLines: f.maxLines,
    });
  }
  return lines;
}

/** Settings of a template without a cover image. */
export const NO_IMAGE: ImageSettings = {
  position: ImagePosition.ImageNone,
  size: 20,
  hideIfMissing: true,
  smallCount: 0,
  smallSize: 8,
};

/**
 * Address of the image on a label. Null means there is no image and the text
 * uses the full width, an empty text means the space for the image stays free.
 */
export function resolveImage(settings: ImageSettings, coverUrl: string): string | null {
  if (settings.position === ImagePosition.ImageNone) return null;
  return coverUrl || (settings.hideIfMissing ? null : '');
}

/** Minimal image shape needed to pick small additional images. */
export interface SmallImageCandidate {
  id: number;
  url: string;
  isCover: boolean;
}

/**
 * Resolves the small additional images below the cover. The cover itself is
 * never repeated. selectedIds === null uses the first non-cover images in
 * import order; otherwise the selected images in click order (skipping missing ones).
 */
export function resolveSmallImages(
  settings: ImageSettings,
  images: readonly SmallImageCandidate[],
  selectedIds: readonly number[] | null,
): string[] {
  if (settings.position === ImagePosition.ImageNone || settings.smallCount <= 0) return [];
  const candidates = images.filter((img) => !img.isCover);
  const chosen =
    selectedIds === null
      ? candidates
      : selectedIds.flatMap((id) => candidates.find((c) => c.id === id) ?? []);
  return chosen.slice(0, settings.smallCount).map((img) => img.url);
}

/** Everything a label shows for one entry. */
export interface LabelContent {
  lines: readonly LabelLine[];
  /** See resolveImage. */
  image: string | null;
  /** URLs of small images below the cover (empty string = preview placeholder). */
  smallImages: readonly string[];
}

/** Example data for the preview when no entry of the type exists yet. */
export function sampleData(type: PlantType | undefined): LabelData {
  const sampleValue = (a: Attribute): string => {
    switch (String(a.fieldType)) {
      case 'number':
        return '12.5';
      case 'date':
        return '2026-05-01';
      case 'months':
        return '2,3,4';
      case 'boolean':
        return '1';
      case 'select':
        return a.options?.[0]?.name ?? 'Beispiel';
      default:
        return 'Beispiel';
    }
  };
  return {
    name: 'Beispiel-Eintrag',
    number: 'A-01',
    description: 'Beispiel für eine Beschreibung.',
    available: true,
    plantType: { id: type?.id ?? 0, name: type?.name ?? 'Art' },
    attributes: (type?.attributes ?? []).map((a) => ({
      attributeId: a.id,
      name: a.name,
      fieldType: a.fieldType,
      value: sampleValue(a),
      optionId: null,
    })),
  };
}
