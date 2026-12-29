import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { Router } from '@angular/router';
import type { Analysis, Preview, Result, TemplateFormat } from '../import.service';
import { ImportService } from '../import.service';
import { buildMapping, ColumnChoice, Role, suggestChoices } from '../import-mapping';
import {
  FIELD_TYPE_LABELS as ATTRIBUTE_TYPE_LABELS,
  FieldType,
  SchemaService,
} from '../../schema/schema.service';
import { errorMessage } from '../../shared/errors';
import { ToastService } from '../../shared/toast/toast.service';

const ROLE_LABELS: Record<Role, string> = {
  attribute: 'Eigenschaft',
  available: 'Verfügbar',
  ignore: 'Ignorieren',
};

const ROLE_ORDER: Role[] = ['attribute', 'available', 'ignore'];

const FIELD_TYPE_LABELS: Record<string, string> = {
  text: 'Text',
  number: 'Zahl',
  date: 'Datum',
  boolean: 'Ja/Nein',
};

const FIELD_TYPES = ['text', 'number', 'date', 'boolean'];

/** Page that imports entries and attributes from an Excel or CSV file with a preview. */
@Component({
  selector: 'app-import-page',
  templateUrl: './import-page.html',
})
export class ImportPage implements OnInit {
  private readonly service = inject(ImportService);
  private readonly schema = inject(SchemaService);
  private readonly router = inject(Router);
  private readonly toast = inject(ToastService);

  readonly phase = signal<'pick' | 'map' | 'preview' | 'done'>('pick');
  readonly busy = signal(false);
  readonly error = signal<string | null>(null);

  readonly filePath = signal<string | null>(null);
  readonly analysis = signal<Analysis | null>(null);
  readonly choices = signal<ColumnChoice[]>([]);
  readonly preview = signal<Preview | null>(null);
  readonly result = signal<Result | null>(null);

  readonly columns = computed(() => this.analysis()?.columns ?? []);
  readonly roleLabels = ROLE_LABELS;
  readonly roleOrder = ROLE_ORDER;
  readonly fieldTypeLabels = FIELD_TYPE_LABELS;
  readonly fieldTypes = FIELD_TYPES;

  readonly types = this.schema.types;
  /** Type whose attributes become columns of the template; null = only the fixed columns. */
  private readonly templateTypeId = signal<number | null>(null);
  readonly templateType = computed(
    () => this.types().find((t) => t.id === this.templateTypeId()) ?? null,
  );
  /** The columns the template gets from the type, e.g. "Farbe (Auswahl), Ertrag (Zahl)". */
  readonly templateColumns = computed(() =>
    (this.templateType()?.attributes ?? [])
      .map((a) =>
        a.fieldType === FieldType.$zero
          ? a.name
          : `${a.name} (${ATTRIBUTE_TYPE_LABELS[a.fieldType]})`,
      )
      .join(', '),
  );

  async ngOnInit(): Promise<void> {
    await this.run(() => this.schema.load());
  }

  /** Takes the value of the select field; "" means only the fixed columns. */
  chooseTemplateType(value: string): void {
    this.templateTypeId.set(value === '' ? null : Number(value));
  }

  /** Asks for a location and saves an empty import file there. */
  async saveTemplate(format: TemplateFormat): Promise<void> {
    await this.run(async () => {
      if (await this.service.saveTemplate(format, this.templateType())) {
        this.toast.show('Vorlage gespeichert', this.templateType()?.name);
      }
    });
  }

  /** Opens the native dialog and starts the analysis right away. */
  async pickFile(): Promise<void> {
    await this.run(async () => {
      const path = await this.service.pickFile();
      if (!path) return;
      const analysis = await this.service.analyze(path);
      this.filePath.set(path);
      this.analysis.set(analysis);
      this.choices.set(suggestChoices(analysis.columns));
      this.preview.set(null);
      this.result.set(null);
      this.phase.set('map');
    });
  }

  async runPreview(): Promise<void> {
    const path = this.filePath();
    if (!path) return;
    await this.run(async () => {
      this.preview.set(await this.service.preview(path, buildMapping(this.choices())));
      this.phase.set('preview');
    });
  }

  async apply(): Promise<void> {
    const path = this.filePath();
    if (!path) return;
    await this.run(async () => {
      this.result.set(await this.service.apply(path, buildMapping(this.choices())));
      this.phase.set('done');
    });
  }

  backToMap(): void {
    this.preview.set(null);
    this.phase.set('map');
  }

  done(): void {
    void this.router.navigate(['/eintraege']);
  }

  reset(): void {
    this.filePath.set(null);
    this.analysis.set(null);
    this.choices.set([]);
    this.preview.set(null);
    this.result.set(null);
    this.error.set(null);
    this.phase.set('pick');
  }

  setRole(index: number, role: Role): void {
    this.choices.update((all) => all.map((c, i) => (i === index ? { ...c, role } : c)));
  }

  setFieldType(index: number, fieldType: string): void {
    this.choices.update((all) => all.map((c, i) => (i === index ? { ...c, fieldType } : c)));
  }

  /** Runs an action with the busy state set and shows its error, if any. */
  private async run(action: () => Promise<void>): Promise<void> {
    this.busy.set(true);
    this.error.set(null);
    try {
      await action();
    } catch (err) {
      this.error.set(errorMessage(err));
    } finally {
      this.busy.set(false);
    }
  }
}
