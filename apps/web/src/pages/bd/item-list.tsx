import { useRef, useState, type ReactNode } from 'react';

import { Button } from '../../components/ui/Button';
import { TextField } from '../../components/ui/fields';
import { Icon } from '../../components/ui/Icon';

/**
 * Editable list in the style of PM HQ's charter "Ukuran sukses": each item is a compact
 * card (title + one line) with Ubah/Tutup and Hapus; the fields open below. A new item
 * opens at once.
 */
export function ItemList<T>({
  label,
  items,
  onChange,
  create,
  title,
  subtitle,
  fields,
  addLabel,
  itemName,
  min = 0,
  max,
}: {
  label: string;
  items: readonly T[];
  onChange: (next: T[]) => void;
  create: () => T;
  title: (item: T) => string;
  subtitle?: (item: T) => string | null;
  fields: (item: T, set: (patch: Partial<T>) => void) => ReactNode;
  addLabel: string;
  /** Used in the delete button's label ("Hapus <name>"). */
  itemName: string;
  min?: number;
  max: number;
}) {
  // Stable keys for the cards (items have no id of their own).
  const nextId = useRef(items.length);
  const [ids, setIds] = useState(() => items.map((_, index) => index));
  const [open, setOpen] = useState<Set<number>>(() => new Set());

  const toggle = (id: number) =>
    setOpen((current) => {
      const next = new Set(current);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  return (
    <div className="space-y-2">
      <p className="text-sm font-medium text-slate-700">{label}</p>
      {items.map((item, index) => {
        const id = ids[index] ?? index;
        const isOpen = open.has(id);
        const name = title(item).trim();
        const line = subtitle?.(item);
        return (
          <div key={id} className="rounded-lg border border-slate-200">
            <div className="flex items-center justify-between gap-2 px-3 py-2">
              <span className="min-w-0 text-sm">
                <span className="block truncate font-medium text-slate-900">
                  {name || '(belum diisi)'}
                </span>
                {line && <span className="block truncate text-xs text-slate-500">{line}</span>}
              </span>
              <span className="flex shrink-0 gap-1">
                <Button variant="ghost" size="sm" aria-expanded={isOpen} onClick={() => toggle(id)}>
                  <Icon name={isOpen ? 'chevronUp' : 'edit'} className="size-4" />{' '}
                  {isOpen ? 'Tutup' : 'Ubah'}
                </Button>
                <Button
                  variant="dangerGhost"
                  size="sm"
                  aria-label={`Hapus ${name || itemName}`}
                  disabled={items.length <= min}
                  onClick={() => {
                    onChange(items.filter((_, i) => i !== index));
                    setIds((current) => current.filter((_, i) => i !== index));
                  }}
                >
                  <Icon name="trash" className="size-4" />
                </Button>
              </span>
            </div>
            {isOpen && (
              <div className="space-y-2 border-t border-slate-100 p-3">
                {fields(item, (patch) =>
                  onChange(items.map((x, i) => (i === index ? { ...x, ...patch } : x))),
                )}
              </div>
            )}
          </div>
        );
      })}
      {items.length < max && (
        <Button
          variant="secondary"
          size="sm"
          onClick={() => {
            const id = nextId.current;
            nextId.current += 1;
            onChange([...items, create()]);
            setIds((current) => [...current, id]);
            setOpen((current) => new Set(current).add(id));
          }}
        >
          <Icon name="plus" className="size-4" /> {addLabel}
        </Button>
      )}
    </div>
  );
}

/** ItemList for plain text points (channels, risks, assumptions …). */
export function TextItemList({
  label,
  items,
  onChange,
  addLabel,
  itemName,
  max,
}: {
  label: string;
  items: readonly string[];
  onChange: (next: string[]) => void;
  addLabel: string;
  itemName: string;
  max: number;
}) {
  const boxed = items.map((text) => ({ text }));
  return (
    <ItemList
      label={label}
      items={boxed}
      onChange={(next) => onChange(next.map((item) => item.text))}
      create={() => ({ text: '' })}
      title={(item) => item.text}
      fields={(item, set) => (
        <TextField
          label={itemName.charAt(0).toUpperCase() + itemName.slice(1)}
          value={item.text}
          onChange={(e) => set({ text: e.target.value })}
        />
      )}
      addLabel={addLabel}
      itemName={itemName}
      max={max}
    />
  );
}
