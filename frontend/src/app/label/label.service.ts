import { Injectable, inject, signal } from '@angular/core';
import {
  Align,
  ImagePosition,
  Kind,
  Service as LabelApi,
} from '../../../bindings/gemuese-db/internal/label';
import type {
  FieldInput as ApiFieldInput,
  ImageSettings,
  SheetFormat,
  SheetFormatInput,
  Template as ApiTemplate,
  TemplateInput as ApiTemplateInput,
} from '../../../bindings/gemuese-db/internal/label';
import { LabelPrintState } from './label-print-state';

export { Align, ImagePosition, Kind };
export type { ImageSettings, SheetFormat, SheetFormatInput };

// Go may send null for empty lists. These types describe the normalized data
// the components work with, where every list is an array.

/** One line of a label. */
export interface LabelField extends ApiFieldInput {
  attributeIds: number[];
}

export interface Template extends ApiTemplate {
  plantTypeIds: number[];
  defaultForTypeIds: number[];
  fields: (LabelField & { id: number })[];
}

export interface TemplateInput extends ApiTemplateInput {
  plantTypeIds: number[];
  fields: LabelField[];
}

function normalize(t: ApiTemplate): Template {
  return {
    ...t,
    plantTypeIds: t.plantTypeIds ?? [],
    defaultForTypeIds: t.defaultForTypeIds ?? [],
    fields: (t.fields ?? []).map((f) => ({ ...f, attributeIds: f.attributeIds ?? [] })),
  };
}

/**
 * Access to label templates and sheet formats. Keeps both in signals, so all
 * pages stay in sync after changes.
 */
@Injectable({ providedIn: 'root' })
export class LabelService {
  private readonly printState = inject(LabelPrintState);
  private readonly templateState = signal<Template[]>([]);
  private readonly formatState = signal<SheetFormat[]>([]);

  /** Templates and formats sorted by name; call load() once to fill them. */
  readonly templates = this.templateState.asReadonly();
  readonly formats = this.formatState.asReadonly();

  async load(): Promise<void> {
    const [templates, formats] = await Promise.all([
      LabelApi.ListTemplates(),
      LabelApi.ListSheetFormats(),
    ]);
    this.templateState.set((templates ?? []).map(normalize));
    this.formatState.set(formats ?? []);
  }

  async createTemplate(input: TemplateInput): Promise<Template> {
    const t = await LabelApi.CreateTemplate(input);
    await this.load();
    return normalize(t);
  }

  async updateTemplate(id: number, input: TemplateInput): Promise<Template> {
    const t = await LabelApi.UpdateTemplate(id, input);
    await this.load();
    return normalize(t);
  }

  async duplicateTemplate(id: number): Promise<Template> {
    const t = await LabelApi.DuplicateTemplate(id);
    await this.load();
    return normalize(t);
  }

  async deleteTemplate(id: number): Promise<void> {
    await LabelApi.DeleteTemplate(id);
    // Before loading, so the id is forgotten even if loading fails.
    this.printState.forgetTemplate(id);
    await this.load();
  }

  /** Sets the template preselected for a type; null removes the default. */
  async setDefaultTemplate(plantTypeId: number, templateId: number | null): Promise<void> {
    await LabelApi.SetDefaultTemplate(plantTypeId, templateId);
    await this.load();
  }

  async createFormat(input: SheetFormatInput): Promise<SheetFormat> {
    const f = await LabelApi.CreateSheetFormat(input);
    await this.load();
    return f;
  }

  async updateFormat(id: number, input: SheetFormatInput): Promise<SheetFormat> {
    const f = await LabelApi.UpdateSheetFormat(id, input);
    await this.load();
    return f;
  }

  async deleteFormat(id: number): Promise<void> {
    await LabelApi.DeleteSheetFormat(id);
    await this.load();
  }
}
