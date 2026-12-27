import { testTypes } from '../entry/entry-list/entry-list.test-data';
import type { PlantType } from '../schema/schema.service';
import {
  NO_IMAGE,
  NamedField,
  attributesById,
  columnChoices,
  fieldName,
  newField,
  resolveImage,
  resolveLines,
  resolveSmallImages,
  sampleData,
  syncFieldLinks,
  typesInScope,
} from './label-fields';
import { ImagePosition, Kind, LabelField } from './label.service';
import { testEntry } from './label.test-data';

const [kartoffel, tomate] = testTypes;
const attributes = attributesById(testTypes);

function named(attributeIds: number[], name = ''): NamedField {
  return { ...newField(Kind.KindAttribute, attributeIds), name };
}

describe('typesInScope', () => {
  it('returns all or only the assigned types', () => {
    expect(typesInScope({ appliesToAll: true, plantTypeIds: [] }, testTypes)).toEqual(testTypes);
    expect(typesInScope({ appliesToAll: false, plantTypeIds: [1] }, testTypes)).toEqual([tomate]);
    expect(typesInScope({ appliesToAll: false, plantTypeIds: [] }, testTypes)).toEqual([]);
  });
});

describe('columnChoices', () => {
  it('combines columns with the same name and names the types of the others', () => {
    expect(columnChoices(testTypes)).toEqual([
      { name: 'Farbe', attributeIds: [20, 10], onlyIn: [] },
      { name: 'Kochtyp', attributeIds: [21], onlyIn: ['Kartoffel'] },
      { name: 'Notiz', attributeIds: [22], onlyIn: ['Kartoffel'] },
      { name: 'Veredelt', attributeIds: [11], onlyIn: ['Tomate'] },
    ]);
  });

  it('shows no hint when there is only one type', () => {
    expect(columnChoices([tomate]).every((c) => c.onlyIn.length === 0)).toBe(true);
  });

  it('ignores case, but never combines two columns of the same type', () => {
    const types = [
      {
        id: 1,
        name: 'A',
        attributes: [
          { id: 1, name: 'Größe' },
          { id: 2, name: 'GRÖßE' },
        ],
      },
      { id: 2, name: 'B', attributes: [{ id: 3, name: 'größe' }] },
    ] as unknown as PlantType[];
    expect(columnChoices(types).map((c) => c.attributeIds)).toEqual([[1, 3], [2]]);
  });
});

describe('syncFieldLinks', () => {
  it('adds the column with the same name of a new type', () => {
    const { fields, added } = syncFieldLinks([named([10], 'Farbe')], testTypes, testTypes);
    expect(fields[0].attributeIds).toEqual([10, 20]);
    expect(added).toEqual(['Farbe']);
  });

  it('drops links to types that are no longer in scope', () => {
    const { fields, added } = syncFieldLinks([named([10, 20], 'Farbe')], [tomate], testTypes);
    expect(fields[0].attributeIds).toEqual([10]);
    expect(added).toEqual([]);
  });

  it('finds the column again after its type was removed and added', () => {
    const without = syncFieldLinks([named([21], 'Kochtyp')], [tomate], testTypes).fields;
    expect(without[0].attributeIds).toEqual([]);
    expect(without[0].name).toBe('Kochtyp');
    expect(syncFieldLinks(without, testTypes, testTypes).fields[0].attributeIds).toEqual([21]);
  });

  it('never links a column to two fields and leaves fixed fields alone', () => {
    const name = { ...newField(Kind.KindName), name: 'Name' };
    const input = [name, named([10], 'Farbe'), named([20], 'Farbe')];
    const { fields, added } = syncFieldLinks(input, testTypes, testTypes);
    expect(fields.map((f) => f.attributeIds)).toEqual([[], [10], [20]]);
    expect(added).toEqual([]);
  });
});

describe('fieldName', () => {
  it('names fixed fields, columns and deleted columns', () => {
    expect(fieldName(newField(Kind.KindPlantType), attributes)).toBe('Art');
    expect(fieldName(newField(Kind.KindText), attributes)).toBe('Freier Text');
    expect(fieldName(newField(Kind.KindAttribute, [21]), attributes)).toBe('Kochtyp');
    expect(fieldName(newField(Kind.KindAttribute, [999]), attributes)).toBe('');
  });
});

describe('resolveImage', () => {
  const left = { ...NO_IMAGE, position: ImagePosition.ImageLeft };

  it('returns the cover, free space or no image', () => {
    expect(resolveImage(NO_IMAGE, '/images/a.jpg')).toBeNull();
    expect(resolveImage(left, '/images/a.jpg')).toBe('/images/a.jpg');
    expect(resolveImage(left, '')).toBeNull();
    expect(resolveImage({ ...left, hideIfMissing: false }, '')).toBe('');
  });
});

describe('resolveSmallImages', () => {
  const imgs = [
    { id: 1, url: '/cover.jpg', isCover: true },
    { id: 2, url: '/a.jpg', isCover: false },
    { id: 3, url: '/b.jpg', isCover: false },
    { id: 4, url: '/c.jpg', isCover: false },
    { id: 5, url: '/d.jpg', isCover: false },
  ];
  const cfg = { ...NO_IMAGE, position: ImagePosition.ImageLeft, smallCount: 3 };

  it('returns empty when cover or small images are off', () => {
    expect(resolveSmallImages(NO_IMAGE, imgs, null)).toEqual([]);
    expect(resolveSmallImages({ ...cfg, smallCount: 0 }, imgs, null)).toEqual([]);
  });

  it('takes the first non-cover images automatically up to smallCount', () => {
    expect(resolveSmallImages(cfg, imgs, null)).toEqual(['/a.jpg', '/b.jpg', '/c.jpg']);
  });

  it('uses explicit selection order, skips deleted images and excludes the cover', () => {
    expect(resolveSmallImages(cfg, imgs, [5, 1, 99, 2])).toEqual(['/d.jpg', '/a.jpg']);
    expect(resolveSmallImages(cfg, imgs, [])).toEqual([]);
    expect(resolveSmallImages({ ...cfg, smallCount: 2 }, imgs, [5, 3, 2])).toEqual([
      '/d.jpg',
      '/b.jpg',
    ]);
  });
});

describe('resolveLines', () => {
  const texts = (fields: LabelField[], entryId: number) =>
    resolveLines(fields, testEntry(entryId), attributes).map((l) => l.text);
  const show = (f: LabelField): LabelField => ({ ...f, hideIfMissing: false });

  const farbe = newField(Kind.KindAttribute, [10, 20]);
  const kochtyp = newField(Kind.KindAttribute, [21]);
  const name = newField(Kind.KindName);

  it('uses the column of the entry type', () => {
    expect(texts([name, farbe], 1)).toEqual(['Ochsenherz', 'Farbe: Rot']);
    expect(texts([name, farbe], 2)).toEqual(['Goldene Königin', 'Farbe: Gelb']);
    expect(texts([name, farbe], 3)).toEqual(['Afra', 'Farbe: Rot']);
  });

  it('hides a column the type does not have, so later lines move up', () => {
    expect(texts([kochtyp, name], 1)).toEqual(['Ochsenherz']);
  });

  it('hides an empty value of an existing column', () => {
    // "Linda" (4) is a Kartoffel without any values.
    expect(texts([farbe, name], 4)).toEqual(['Linda']);
  });

  it('keeps the line with a dash when hiding is off', () => {
    expect(texts([show(kochtyp), name], 1)).toEqual(['Kochtyp: –', 'Ochsenherz']);
    expect(texts([show(farbe), name], 4)).toEqual(['Farbe: –', 'Linda']);
    expect(texts([show(newField(Kind.KindNumber))], 1)).toEqual(['–']);
  });

  it('formats values like the detail view', () => {
    const veredelt = newField(Kind.KindAttribute, [11]);
    expect(texts([veredelt], 1)).toEqual(['Veredelt: Ja']);
    expect(texts([{ ...veredelt, showLabel: false }], 2)).toEqual(['Nein']);
  });

  it('writes out the availability without a field name', () => {
    const available = newField(Kind.KindAvailable);
    expect(texts([available], 1)).toEqual(['Verfügbar']);
    expect(texts([available], 4)).toEqual(['Nicht verfügbar']);
    expect(texts([{ ...available, showLabel: true }], 4)).toEqual(['Verfügbar: Nein']);
  });

  it('prints fixed text, number and type', () => {
    const fields = [
      newField(Kind.KindText, [], 'Ernte 2026'),
      newField(Kind.KindNumber),
      newField(Kind.KindPlantType),
    ];
    expect(texts(fields, 4)).toEqual(['Ernte 2026', 'K-04', 'Kartoffel']);
  });

  it('resolves every field of the sample data', () => {
    const lines = resolveLines([name, farbe, kochtyp], sampleData(kartoffel), attributes);
    expect(lines.map((l) => l.text)).toEqual([
      'Beispiel-Eintrag',
      'Farbe: Rot',
      'Kochtyp: festkochend',
    ]);
  });
});
