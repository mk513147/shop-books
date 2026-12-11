import { ArrowDown, ArrowUp, Plus, X } from 'lucide-react';
import { useState } from 'react';
import { errorMessage } from '@/components/states';
import { Button } from '@/components/ui/button';
import { Dialog, DialogActions } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Select } from '@/components/ui/select';
import { useToast } from '@/components/ui/toast';
import type { Category, ProductSpecField } from '@/types/api';
import { useUpdateCategory } from './categories-api';
import { BUILT_IN_KEYS, BUILT_IN_SPECS, isBuiltInKey, SPEC_TEMPLATES, specKeyFor } from './spec-templates';

/** One row being edited. `key` is kept for saved fields (so stored values stay attached). */
interface Row {
  id: number;
  key: string | null;
  label: string;
  type: 'text' | 'number';
  unit: string;
  options: string;
  varies: boolean;
}

let nextRow = 0;
const toRow = (f: ProductSpecField): Row => ({
  id: ++nextRow,
  key: f.key,
  label: f.label,
  type: f.type,
  unit: f.unit ?? '',
  options: f.options.join(', '),
  varies: f.varies,
});

/** Rows -> the list the server stores; an error message instead when something is wrong. */
function toSpecs(rows: Row[]): ProductSpecField[] | string {
  const specs: ProductSpecField[] = [];
  for (const [i, r] of rows.entries()) {
    const label = r.label.trim().replace(/\s+/g, ' ');
    if (!label) return `Specification ${i + 1} needs a name.`;
    if (label.length > 40) return `“${label}”: at most 40 characters.`;
    const unit = r.unit.trim();
    if (unit.length > 12) return `“${label}”: the unit can have at most 12 characters.`;
    const options = [...new Set(r.options.split(',').map((o) => o.trim().replace(/\s+/g, ' ')).filter(Boolean))];
    if (options.length > 30) return `“${label}”: at most 30 suggestions.`;
    if (options.some((o) => o.length > 40)) return `“${label}”: each suggestion can have at most 40 characters.`;
    specs.push({ key: r.key ?? specKeyFor(label), label, type: r.type, unit: unit || null, options, varies: r.varies });
  }
  const keys = specs.map((s) => s.key);
  const repeated = keys.find((k, i) => keys.indexOf(k) !== i);
  if (repeated) return `Two specifications have the same name (“${specs.find((s) => s.key === repeated)!.label}”). Rename one of them.`;
  return specs;
}

/**
 * Edits which specifications products of a category have (the product form asks only for these).
 * Start from a template or build the list by hand; "differs between models" pre-ticks a field when
 * several models of a product are added at once.
 */
export function ProductSpecsDialog({ category, open, onClose }: { category: Category; open: boolean; onClose: () => void }) {
  return (
    <Dialog open={open} title={`Specifications: ${category.name}`} size="lg" onClose={onClose} description="What the product form asks for on products of this category.">
      {open && <ProductSpecsEditor category={category} onClose={onClose} />}
    </Dialog>
  );
}

function ProductSpecsEditor({ category, onClose }: { category: Category; onClose: () => void }) {
  const [rows, setRows] = useState<Row[]>(() => (category.productSpecs ?? []).map(toRow));
  const [problem, setProblem] = useState<string | null>(null);
  const update = useUpdateCategory();
  const toast = useToast();
  const usedKeys = new Set(rows.map((r) => r.key));

  const change = (id: number, patch: Partial<Row>) => setRows((list) => list.map((r) => (r.id === id ? { ...r, ...patch } : r)));
  const move = (index: number, by: -1 | 1) =>
    setRows((list) => {
      const next = [...list];
      const [row] = next.splice(index, 1);
      next.splice(index + by, 0, row!);
      return next;
    });

  async function save() {
    const specs = toSpecs(rows);
    if (typeof specs === 'string') {
      setProblem(specs);
      return;
    }
    setProblem(null);
    try {
      await update.mutateAsync({ id: category.id, productSpecs: specs });
      toast({ title: 'Specifications saved', description: category.name, tone: 'success' });
      onClose();
    } catch (err) {
      setProblem(errorMessage(err));
    }
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end gap-2">
        <label className="min-w-56 flex-1 space-y-1.5 text-sm font-medium">
          <span>Start from a template</span>
          <Select
            aria-label="Start from a template"
            value=""
            onChange={(e) => {
              const template = SPEC_TEMPLATES.find((t) => t.id === e.target.value);
              if (template) setRows(template.specs.map(toRow));
            }}
          >
            <option value="">Choose a template (replaces the list below)…</option>
            {SPEC_TEMPLATES.map((t) => (
              <option key={t.id} value={t.id}>
                {t.name}
              </option>
            ))}
          </Select>
        </label>
      </div>

      {rows.length === 0 ? (
        <p className="callout callout-info text-sm">No list yet: the product form shows the general fields (size, pages, GSM, binding and free details).</p>
      ) : (
        <ol className="space-y-3" aria-label="Specifications">
          {rows.map((r, i) => (
            <li key={r.id} className="space-y-2 rounded-lg border p-3" data-testid="spec-row">
              <div className="grid gap-2 sm:grid-cols-[2fr_1fr_1fr_auto]">
                <Input
                  aria-label={`Specification ${i + 1} name`}
                  placeholder="Name, e.g. Flavour"
                  value={r.label}
                  maxLength={40}
                  onChange={(e) => change(r.id, { label: e.target.value })}
                />
                <Select
                  aria-label={`Specification ${i + 1} type`}
                  value={r.type}
                  disabled={r.key !== null && isBuiltInKey(r.key)}
                  onChange={(e) => change(r.id, { type: e.target.value as Row['type'] })}
                >
                  <option value="text">Text</option>
                  <option value="number">Number</option>
                </Select>
                <Input aria-label={`Specification ${i + 1} unit`} placeholder="Unit (ml, g, mm)" value={r.unit} maxLength={12} onChange={(e) => change(r.id, { unit: e.target.value })} />
                <div className="flex gap-1">
                  <Button variant="ghost" size="sm" aria-label={`Move ${r.label || 'specification'} up`} disabled={i === 0} onClick={() => move(i, -1)}>
                    <ArrowUp aria-hidden="true" />
                  </Button>
                  <Button variant="ghost" size="sm" aria-label={`Move ${r.label || 'specification'} down`} disabled={i === rows.length - 1} onClick={() => move(i, 1)}>
                    <ArrowDown aria-hidden="true" />
                  </Button>
                  <Button variant="ghost" size="sm" aria-label={`Remove ${r.label || 'specification'}`} onClick={() => setRows((list) => list.filter((x) => x.id !== r.id))}>
                    <X aria-hidden="true" />
                  </Button>
                </div>
              </div>
              <Input
                aria-label={`Specification ${i + 1} suggestions`}
                placeholder="Suggestions, separated by commas (optional), e.g. Vanilla, Chocolate"
                value={r.options}
                onChange={(e) => change(r.id, { options: e.target.value })}
              />
              <label className="inline-flex items-center gap-2 text-sm">
                <input type="checkbox" className="size-4 accent-[var(--color-primary)]" checked={r.varies} onChange={(e) => change(r.id, { varies: e.target.checked })} />
                Usually differs between models (e.g. pages, flavour, colour)
              </label>
            </li>
          ))}
        </ol>
      )}

      {rows.length < 12 && (
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" size="sm" onClick={() => setRows((list) => [...list, { id: ++nextRow, key: null, label: '', type: 'text', unit: '', options: '', varies: false }])}>
            <Plus aria-hidden="true" /> Add a specification
          </Button>
          {BUILT_IN_KEYS.filter((k) => !usedKeys.has(k)).map((k) => (
            <Button key={k} variant="ghost" size="sm" onClick={() => setRows((list) => [...list, toRow(BUILT_IN_SPECS[k])])}>
              <Plus aria-hidden="true" /> {BUILT_IN_SPECS[k].label}
            </Button>
          ))}
        </div>
      )}

      {problem && (
        <p role="alert" className="callout callout-danger">
          {problem}
        </p>
      )}

      <DialogActions>
        <Button variant="outline" onClick={onClose} disabled={update.isPending}>
          Cancel
        </Button>
        <Button onClick={() => void save()} loading={update.isPending}>
          {update.isPending ? 'Saving…' : 'Save specifications'}
        </Button>
      </DialogActions>
    </div>
  );
}

/** "Size · Pages · GSM" for a category row. */
export function specListSummary(specs: ProductSpecField[] | undefined): string {
  return (specs ?? []).map((s) => s.label).join(' · ');
}
