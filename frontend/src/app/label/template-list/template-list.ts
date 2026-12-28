import { Component, OnInit, computed, inject, signal, viewChild } from '@angular/core';
import { RouterLink } from '@angular/router';
import { SchemaService } from '../../schema/schema.service';
import { ConfirmDialog } from '../../shared/confirm-dialog/confirm-dialog';
import { delayedLoading } from '../../shared/delayed-loading';
import { errorMessage } from '../../shared/errors';
import { ToastService } from '../../shared/toast/toast.service';
import { typesInScope } from '../label-fields';
import { LabelService, Template } from '../label.service';

/** "Etiketten": all label templates with their actions. */
@Component({
  selector: 'app-template-list',
  imports: [RouterLink, ConfirmDialog],
  templateUrl: './template-list.html',
  host: {
    class: 'flex min-h-0 flex-1 flex-col overflow-hidden',
  },
})
export class TemplateList implements OnInit {
  private readonly labels = inject(LabelService);
  private readonly schema = inject(SchemaService);
  private readonly toast = inject(ToastService);

  protected readonly loading = signal(true);
  protected readonly showLoading = delayedLoading(this.loading);
  protected readonly error = signal('');

  /** Templates with the texts shown in the list. */
  protected readonly rows = computed(() => {
    const types = this.schema.types();
    const names = (ids: readonly number[]) =>
      types
        .filter((t) => ids.includes(t.id))
        .map((t) => t.name)
        .join(', ');
    return this.labels.templates().map((t) => ({
      template: t,
      format: this.labels.formats().find((f) => f.id === t.sheetFormatId)?.name ?? '',
      scope: t.appliesToAll
        ? 'Alle Arten'
        : typesInScope(t, types).length
          ? names(t.plantTypeIds)
          : 'Keiner Art zugeordnet',
      defaultFor: names(t.defaultForTypeIds),
    }));
  });

  private readonly confirmDialog = viewChild.required(ConfirmDialog);
  protected readonly toDelete = signal<Template | null>(null);

  async ngOnInit(): Promise<void> {
    await this.run(async () => {
      await Promise.all([this.labels.load(), this.schema.load()]);
    });
    this.loading.set(false);
  }

  protected duplicate(t: Template): Promise<void> {
    return this.run(async () => {
      await this.labels.duplicateTemplate(t.id);
      this.toast.show(`Vorlage „${t.name}“ dupliziert`);
    });
  }

  protected askDelete(t: Template): void {
    this.toDelete.set(t);
    this.confirmDialog().show();
  }

  protected async delete(): Promise<void> {
    const t = this.toDelete();
    if (t) {
      await this.run(async () => {
        await this.labels.deleteTemplate(t.id);
        this.toast.show(`Vorlage „${t.name}“ gelöscht`);
      });
    }
  }

  /** Runs an action and shows its error instead of failing silently. */
  private async run(action: () => Promise<void>): Promise<void> {
    this.error.set('');
    try {
      await action();
    } catch (err) {
      this.error.set(errorMessage(err));
    }
  }
}
