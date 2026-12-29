import { Injectable } from '@angular/core';
import { Dialogs } from '@wailsio/runtime';
import { Service as ImportApi } from '../../../bindings/gemuese-db/internal/importer';
import type {
  Analysis as RawAnalysis,
  AttributeColumn,
  Column,
  Issue,
  Mapping,
  NewAttribute,
  NewType,
  Preview as RawPreview,
  Result as RawResult,
  RowPlan,
} from '../../../bindings/gemuese-db/internal/importer';

export type { AttributeColumn, Column, Issue, Mapping, NewAttribute, NewType, RowPlan };

/** Analysis with non-null lists. */
export interface Analysis {
  columns: Column[];
  rowCount: number;
}

/** File formats of the import template. */
export type TemplateFormat = 'xlsx' | 'csv';

/** Type whose attributes become columns of the import template. */
export interface TemplateType {
  id: number;
  name: string;
}

/** File name for the template, without characters that are not allowed in file names. */
export function templateFilename(format: TemplateFormat, type: TemplateType | null): string {
  const name = type?.name.replace(/[\\/:*?"<>|\s]+/g, '-').toLowerCase();
  return `import-vorlage${name ? '-' + name : ''}.${format}`;
}

/** Preview with non-null lists. */
export interface Preview {
  newTypes: NewType[];
  newAttributes: NewAttribute[];
  rows: RowPlan[];
  newEntries: number;
  updatedEntries: number;
  issues: Issue[];
}

/** Result with a non-null error list. */
export interface Result {
  newTypes: number;
  newAttributes: number;
  newEntries: number;
  updatedEntries: number;
  skipped: number;
  backupPath: string;
  errors: Issue[];
}

/** Access to the importer. Components use this instead of the generated bindings. */
@Injectable({ providedIn: 'root' })
export class ImportService {
  /** Opens the native dialog to choose an import file. Returns "" when cancelled. */
  async pickFile(): Promise<string> {
    const result = await Dialogs.OpenFile({
      Title: 'Excel- oder CSV-Datei auswählen',
      CanChooseFiles: true,
      AllowsMultipleSelection: false,
      Filters: [{ DisplayName: 'Excel und CSV', Pattern: '*.xlsx;*.csv' }],
    });
    return (Array.isArray(result) ? result[0] : result) || '';
  }

  /**
   * Asks for a location and saves an empty template. With a type it also gets a
   * column for each attribute of the type. Returns false when cancelled.
   */
  async saveTemplate(format: TemplateFormat, type: TemplateType | null): Promise<boolean> {
    const path = await Dialogs.SaveFile({
      Title: 'Importvorlage speichern',
      Filename: templateFilename(format, type),
      Filters: [{ DisplayName: format === 'xlsx' ? 'Excel' : 'CSV', Pattern: `*.${format}` }],
    });
    if (!path) return false;
    await ImportApi.SaveTemplate(path, format, type?.id ?? 0);
    return true;
  }

  // Go may send null for empty lists; they are normalized to [] for the templates.

  analyze(path: string): Promise<Analysis> {
    return ImportApi.Analyze(path).then((a: RawAnalysis) => ({
      columns: a.columns ?? [],
      rowCount: a.rowCount,
    }));
  }

  preview(path: string, mapping: Mapping): Promise<Preview> {
    return ImportApi.Preview(path, mapping).then((p: RawPreview) => ({
      newTypes: p.newTypes ?? [],
      newAttributes: p.newAttributes ?? [],
      rows: p.rows ?? [],
      newEntries: p.newEntries,
      updatedEntries: p.updatedEntries,
      issues: p.issues ?? [],
    }));
  }

  apply(path: string, mapping: Mapping): Promise<Result> {
    return ImportApi.Apply(path, mapping).then((r: RawResult) => ({
      newTypes: r.newTypes,
      newAttributes: r.newAttributes,
      newEntries: r.newEntries,
      updatedEntries: r.updatedEntries,
      skipped: r.skipped,
      backupPath: r.backupPath,
      errors: r.errors ?? [],
    }));
  }
}
