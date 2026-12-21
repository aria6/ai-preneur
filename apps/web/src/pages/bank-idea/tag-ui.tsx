import {
  BANK_IDEA_MAX_TAGS_PER_IDEA,
  BANK_IDEA_TAG_MAX_LENGTH,
  bankIdeaTagName,
  type BankIdeaTagDto,
} from '@ai-preneur/shared';
import { useEffect, useId, useMemo, useRef, useState, type KeyboardEvent } from 'react';
import { useNavigate, useSearchParams } from 'react-router';

import { ActionMenu } from '../../components/ui/ActionMenu';
import { Button } from '../../components/ui/Button';
import { Alert, Card } from '../../components/ui/feedback';
import { Icon } from '../../components/ui/Icon';
import { Modal } from '../../components/ui/Modal';
import { cn } from '../../lib/cn';
import { errorMessage } from '../../lib/errors';
import * as bankIdeaService from '../../services/bank-idea.service';

// ---- Chip --------------------------------------------------------------------------------

/** A tag as a small pill; clickable when `onClick` is set (e.g. "filter by this tag"). */
export function TagChip({
  name,
  onClick,
  onRemove,
  active = false,
}: {
  name: string;
  onClick?: () => void;
  onRemove?: () => void;
  active?: boolean;
}) {
  const base = cn(
    'inline-flex h-6 max-w-full items-center gap-1 rounded-md border px-2 text-xs',
    active
      ? 'border-primary-300 bg-primary-50 text-primary-800'
      : 'border-slate-200 bg-slate-50 text-slate-600',
  );
  // "#" and the name in one span so the gap only separates the label from the × button.
  const label = (
    <span className="truncate">
      <span className="text-slate-400">#</span>
      {name}
    </span>
  );
  if (onRemove) {
    return (
      <span className={base}>
        {label}
        <button
          type="button"
          onClick={onRemove}
          aria-label={`Hapus tag ${name}`}
          className="-mr-1 inline-flex size-4 items-center justify-center rounded text-slate-400 hover:bg-slate-200 hover:text-slate-700"
        >
          <Icon name="close" className="size-3" />
        </button>
      </span>
    );
  }
  if (onClick) {
    return (
      <button
        type="button"
        onClick={onClick}
        title={`Lihat ide bertag ${name}`}
        className={cn(base, 'relative z-10 hover:border-primary-300 hover:text-primary-700')}
      >
        {label}
      </button>
    );
  }
  return <span className={base}>{label}</span>;
}

// ---- Input (autocomplete) ----------------------------------------------------------------

/**
 * Picks an idea's tags: type to see existing tags, Enter or comma adds the highlighted
 * one or creates a new tag, Backspace in an empty box removes the last one.
 */
export function TagInput({
  value,
  onChange,
  suggestions,
  label = 'Tag',
  ariaLabel,
  hint = 'Ketik lalu Enter. Tag baru dibuat otomatis.',
  disabled = false,
}: {
  value: string[];
  onChange: (next: string[]) => void;
  suggestions: BankIdeaTagDto[];
  /** Empty string hides the visible label (then pass `ariaLabel`). */
  label?: string;
  ariaLabel?: string;
  hint?: string;
  disabled?: boolean;
}) {
  const inputId = useId();
  const listId = useId();
  const [text, setText] = useState('');
  const [open, setOpen] = useState(false);
  const [highlight, setHighlight] = useState(0);
  const typed = bankIdeaTagName(text);
  const full = value.length >= BANK_IDEA_MAX_TAGS_PER_IDEA;

  const options = useMemo(() => {
    const matches = suggestions
      .filter((tag) => !value.includes(tag.name) && (!typed || tag.name.includes(typed)))
      .slice(0, 8)
      .map((tag) => ({ name: tag.name, count: tag.ideaCount as number | null }));
    const exists = suggestions.some((tag) => tag.name === typed) || value.includes(typed);
    if (typed && !exists)
      matches.unshift({ name: typed.slice(0, BANK_IDEA_TAG_MAX_LENGTH), count: null });
    return matches;
  }, [suggestions, value, typed]);

  const add = (name: string) => {
    if (!name || value.includes(name) || full) return;
    onChange([...value, name]);
    setText('');
    setHighlight(0);
  };

  const onKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'Enter' || event.key === ',') {
      event.preventDefault();
      const option = open ? options[highlight] : undefined;
      add(option?.name ?? typed.slice(0, BANK_IDEA_TAG_MAX_LENGTH));
    } else if (event.key === 'Backspace' && text === '' && value.length > 0) {
      onChange(value.slice(0, -1));
    } else if (event.key === 'ArrowDown') {
      event.preventDefault();
      setOpen(true);
      setHighlight((index) => Math.min(index + 1, options.length - 1));
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      setHighlight((index) => Math.max(index - 1, 0));
    } else if (event.key === 'Escape' && open) {
      event.stopPropagation();
      setOpen(false);
    }
  };

  const showList = open && !disabled && !full && options.length > 0;

  return (
    <div>
      {label && (
        <label htmlFor={inputId} className="mb-1 block text-sm font-medium text-slate-700">
          {label}
        </label>
      )}
      <div className="relative">
        <div
          className={cn(
            'flex min-h-10 flex-wrap items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-2 py-1.5 focus-within:border-primary-500 focus-within:ring-2 focus-within:ring-primary-500/20',
            disabled && 'bg-slate-50',
          )}
        >
          {value.map((name) => (
            <TagChip
              key={name}
              name={name}
              onRemove={disabled ? undefined : () => onChange(value.filter((n) => n !== name))}
            />
          ))}
          <input
            id={inputId}
            role="combobox"
            aria-label={label ? undefined : ariaLabel}
            aria-expanded={showList}
            aria-controls={listId}
            aria-autocomplete="list"
            value={text}
            disabled={disabled || full}
            placeholder={full ? 'Batas tag tercapai' : value.length ? '' : 'contoh: pertanian'}
            maxLength={BANK_IDEA_TAG_MAX_LENGTH + 10}
            onChange={(event) => {
              setText(event.target.value);
              setOpen(true);
              setHighlight(0);
            }}
            onFocus={() => setOpen(true)}
            onBlur={() => setOpen(false)}
            onKeyDown={onKeyDown}
            className="h-7 min-w-28 flex-1 border-0 bg-transparent px-1 text-sm placeholder:text-slate-400 focus:outline-none"
          />
        </div>
        {showList && (
          <ul
            id={listId}
            role="listbox"
            className="absolute top-full right-0 left-0 z-40 mt-1 max-h-60 overflow-y-auto rounded-lg border border-slate-200 bg-white p-1 shadow-lg"
          >
            {options.map((option, index) => (
              <li
                key={option.name}
                role="option"
                aria-selected={index === highlight}
                // mousedown (not click) so the input does not blur and close the list first.
                onMouseDown={(event) => {
                  event.preventDefault();
                  add(option.name);
                }}
                onMouseEnter={() => setHighlight(index)}
                className={cn(
                  'flex cursor-pointer items-center justify-between gap-2 rounded-md px-2 py-1.5 text-sm',
                  index === highlight ? 'bg-primary-50 text-primary-800' : 'text-slate-700',
                )}
              >
                <span className="truncate">
                  {option.count === null ? (
                    <>
                      Buat tag <strong>#{option.name}</strong>
                    </>
                  ) : (
                    <>#{option.name}</>
                  )}
                </span>
                {option.count !== null && (
                  <span className="text-xs text-slate-400 tabular-nums">{option.count} ide</span>
                )}
              </li>
            ))}
          </ul>
        )}
      </div>
      {hint && <p className="mt-1 text-xs text-slate-500">{hint}</p>}
    </div>
  );
}

// ---- List filter (kept in the URL) -------------------------------------------------------

export type TagMatch = 'any' | 'all';

/** `?tags=a,b&match=all` — selected tag names and how they combine (default: any). */
export function useTagFilter(): {
  tags: string[];
  match: TagMatch;
  setTags: (next: string[]) => void;
  setMatch: (next: TagMatch) => void;
} {
  const [searchParams, setSearchParams] = useSearchParams();
  const tags = (searchParams.get('tags') ?? '').split(',').filter(Boolean);
  const match: TagMatch = searchParams.get('match') === 'all' ? 'all' : 'any';
  const update = (edit: (params: URLSearchParams) => void) =>
    setSearchParams(
      (current) => {
        const params = new URLSearchParams(current);
        edit(params);
        return params;
      },
      { replace: true },
    );
  return {
    tags,
    match,
    setTags: (next) =>
      update((params) => {
        if (next.length > 0) params.set('tags', next.join(','));
        else params.delete('tags');
      }),
    setMatch: (next) =>
      update((params) => {
        if (next === 'all') params.set('match', 'all');
        else params.delete('match');
      }),
  };
}

export function matchesTags(ideaTags: { name: string }[], tags: string[], match: TagMatch) {
  if (tags.length === 0) return true;
  const names = new Set(ideaTags.map((tag) => tag.name));
  return match === 'all' ? tags.every((tag) => names.has(tag)) : tags.some((tag) => names.has(tag));
}

/** "Tag" button that opens a checklist of tags (with idea counts) for the list filter. */
export function TagFilter({
  tags,
  counts,
  selected,
  match,
  onChange,
  onMatchChange,
  onManage,
}: {
  /** Every tag name to offer. */
  tags: string[];
  /** Ideas per tag in the current list (Aktif / Arsip). */
  counts: Map<string, number>;
  selected: string[];
  match: TagMatch;
  onChange: (next: string[]) => void;
  onMatchChange: (next: TagMatch) => void;
  /** Set when the user may rename, merge and delete tags. */
  onManage?: () => void;
}) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const rootRef = useRef<HTMLDivElement>(null);
  const panelId = useId();

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (event: PointerEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) setOpen(false);
    };
    const onKeyDown = (event: globalThis.KeyboardEvent) => {
      if (event.key === 'Escape') setOpen(false);
    };
    document.addEventListener('pointerdown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [open]);

  const q = bankIdeaTagName(query);
  // Selected tags first, then by number of ideas, then by name.
  const shown = tags
    .filter((name) => !q || name.includes(q))
    .toSorted(
      (a, b) =>
        Number(selected.includes(b)) - Number(selected.includes(a)) ||
        (counts.get(b) ?? 0) - (counts.get(a) ?? 0) ||
        a.localeCompare(b),
    );
  const toggle = (name: string) =>
    onChange(selected.includes(name) ? selected.filter((n) => n !== name) : [...selected, name]);

  return (
    <div ref={rootRef} className="relative">
      <button
        type="button"
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-controls={panelId}
        onClick={() => setOpen((value) => !value)}
        className={cn(
          'inline-flex h-9 items-center gap-1.5 rounded-lg border bg-white px-3 text-sm hover:border-slate-400',
          selected.length > 0
            ? 'border-primary-500 text-primary-700'
            : 'border-slate-300 text-slate-700',
        )}
      >
        <span className="text-slate-400">#</span>
        Tag
        {selected.length > 0 && (
          <span className="rounded-full bg-primary-600 px-1.5 text-xs font-medium text-white tabular-nums">
            {selected.length}
          </span>
        )}
        <Icon name="chevronDown" className="size-4 text-slate-400" />
      </button>
      <div
        id={panelId}
        role="dialog"
        aria-label="Saring dengan tag"
        hidden={!open}
        className="absolute top-full right-0 z-40 mt-2 w-72 rounded-xl border border-slate-200 bg-white shadow-lg"
      >
        <div className="space-y-2 border-b border-slate-100 p-3">
          <input
            type="search"
            aria-label="Cari tag"
            placeholder="Cari tag"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            className="h-8 w-full rounded-md border border-slate-300 px-2.5 text-sm placeholder:text-slate-400 focus:border-primary-500 focus:ring-2 focus:ring-primary-500/20 focus:outline-none"
          />
          {/* Only matters with two or more tags picked. */}
          {selected.length > 1 && (
            <div className="flex items-center justify-between gap-2 text-xs text-slate-500">
              <span>Ide harus punya</span>
              <div className="flex shrink-0 rounded-md border border-slate-300 p-0.5" role="group">
                {(['any', 'all'] as TagMatch[]).map((key) => (
                  <button
                    key={key}
                    type="button"
                    aria-pressed={match === key}
                    onClick={() => onMatchChange(key)}
                    title={
                      key === 'any'
                        ? 'Ide yang punya minimal satu tag terpilih'
                        : 'Ide yang punya semua tag terpilih'
                    }
                    className={cn(
                      'h-6 rounded px-2 whitespace-nowrap',
                      match === key
                        ? 'bg-primary-600 font-medium text-white'
                        : 'hover:bg-slate-100',
                    )}
                  >
                    {key === 'any' ? 'Salah satu' : 'Semua'}
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
        <ul className="max-h-64 overflow-y-auto p-1">
          {shown.length === 0 ? (
            <li className="px-2 py-4 text-center text-sm text-slate-400">
              {tags.length === 0 ? 'Belum ada tag.' : 'Tag tidak ditemukan.'}
            </li>
          ) : (
            shown.map((name) => (
              <li key={name}>
                <label className="flex cursor-pointer items-center gap-2 rounded-md px-2 py-1.5 text-sm text-slate-700 hover:bg-slate-50">
                  <input
                    type="checkbox"
                    checked={selected.includes(name)}
                    onChange={() => toggle(name)}
                    className="size-4 rounded border-slate-300 text-primary-600"
                  />
                  <span className="min-w-0 flex-1 truncate">#{name}</span>
                  <span className="text-xs text-slate-400 tabular-nums">
                    {counts.get(name) ?? 0}
                  </span>
                </label>
              </li>
            ))
          )}
        </ul>
        <div className="flex items-center justify-between gap-2 border-t border-slate-100 px-3 py-2">
          <button
            type="button"
            disabled={selected.length === 0}
            onClick={() => onChange([])}
            className="text-xs text-slate-500 hover:text-slate-800 disabled:opacity-40"
          >
            Hapus pilihan
          </button>
          {onManage && (
            <button
              type="button"
              onClick={() => {
                setOpen(false);
                onManage();
              }}
              className="inline-flex items-center gap-1 text-xs font-medium text-primary-700 hover:text-primary-800"
            >
              <Icon name="settings" className="size-3.5" /> Kelola tag
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

// ---- Manage (rename / merge / delete) ----------------------------------------------------

type RowMode = { tagId: string; kind: 'rename' | 'merge' | 'delete' } | null;

export function ManageTagsModal({
  open,
  onClose,
  tags,
  onChanged,
}: {
  open: boolean;
  onClose: () => void;
  tags: BankIdeaTagDto[];
  /** Called with the fresh tag list after a change (the idea list should reload too). */
  onChanged: (next: BankIdeaTagDto[]) => void;
}) {
  const [mode, setMode] = useState<RowMode>(null);
  const [name, setName] = useState('');
  const [target, setTarget] = useState('');
  const [query, setQuery] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const start = (next: RowMode, tag?: BankIdeaTagDto) => {
    setMode(next);
    setError(null);
    setName(tag?.name ?? '');
    setTarget('');
  };

  const run = (action: () => Promise<BankIdeaTagDto[]>) => {
    setBusy(true);
    setError(null);
    action()
      .then((next) => {
        onChanged(next);
        setMode(null);
      })
      .catch((err: unknown) => setError(errorMessage(err)))
      .finally(() => setBusy(false));
  };

  const q = bankIdeaTagName(query);
  // Most used first; the row being worked on stays visible while searching.
  const shown = tags
    .filter((tag) => !q || tag.name.includes(q) || tag.id === mode?.tagId)
    .toSorted((a, b) => b.ideaCount - a.ideaCount || a.name.localeCompare(b.name));

  return (
    <Modal
      open={open}
      onClose={() => {
        setMode(null);
        setError(null);
        setQuery('');
        onClose();
      }}
      busy={busy}
      size="lg"
      title="Kelola tag"
      description="Ganti nama, gabungkan tag yang mirip, atau hapus tag dari semua ide."
    >
      {tags.length === 0 ? (
        <p className="py-8 text-center text-sm text-slate-500">
          Belum ada tag. Tag dibuat saat Anda menambahkannya ke sebuah ide.
        </p>
      ) : (
        <>
          <div className="mb-3 flex items-center gap-3">
            <div className="relative flex-1">
              <Icon
                name="search"
                className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-slate-400"
              />
              <input
                type="search"
                aria-label="Cari tag"
                placeholder="Cari tag"
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                className="h-9 w-full rounded-lg border border-slate-300 pr-3 pl-8 text-sm placeholder:text-slate-400 focus:border-primary-500 focus:ring-2 focus:ring-primary-500/20 focus:outline-none"
              />
            </div>
            <span className="shrink-0 text-xs text-slate-500 tabular-nums">{tags.length} tag</span>
          </div>

          {error && <Alert className="mb-3">{error}</Alert>}

          <ul className="divide-y divide-slate-100 rounded-lg border border-slate-200">
            {shown.length === 0 && (
              <li className="px-3 py-6 text-center text-sm text-slate-400">Tag tidak ditemukan.</li>
            )}
            {shown.map((tag) => {
              const active = mode?.tagId === tag.id ? mode.kind : null;
              return (
                <li key={tag.id} className={cn('px-3 py-2', active && 'bg-slate-50')}>
                  {active === 'rename' ? (
                    <form
                      className="flex flex-col gap-2 sm:flex-row sm:items-center"
                      onSubmit={(event) => {
                        event.preventDefault();
                        if (bankIdeaTagName(name) === tag.name) start(null);
                        else run(() => bankIdeaService.renameTag(tag.id, name));
                      }}
                    >
                      <input
                        aria-label={`Nama baru untuk tag ${tag.name}`}
                        autoFocus
                        value={name}
                        maxLength={BANK_IDEA_TAG_MAX_LENGTH + 10}
                        onChange={(event) => setName(event.target.value)}
                        onKeyDown={(event) => {
                          if (event.key === 'Escape') {
                            event.stopPropagation();
                            start(null);
                          }
                        }}
                        className="h-8 flex-1 rounded-md border border-primary-500 bg-white px-2.5 text-sm ring-2 ring-primary-500/20 focus:outline-none"
                      />
                      <RowActions
                        busy={busy}
                        confirm="Simpan"
                        disabled={!bankIdeaTagName(name)}
                        onCancel={() => start(null)}
                      />
                    </form>
                  ) : (
                    <div className="flex items-center gap-3">
                      <span className="min-w-0 flex-1 truncate text-sm font-medium text-slate-800">
                        <span className="text-slate-400">#</span>
                        {tag.name}
                      </span>
                      <span className="w-14 shrink-0 text-right text-xs text-slate-500 tabular-nums">
                        {tag.ideaCount} ide
                      </span>
                      <ActionMenu
                        label={`Aksi untuk tag ${tag.name}`}
                        items={[
                          {
                            label: 'Ubah nama',
                            icon: 'edit',
                            onSelect: () => start({ tagId: tag.id, kind: 'rename' }, tag),
                            disabled: busy,
                          },
                          {
                            label: 'Gabungkan',
                            icon: 'folder',
                            onSelect: () => start({ tagId: tag.id, kind: 'merge' }),
                            disabled: busy || tags.length < 2,
                            disabledReason: 'Butuh minimal dua tag',
                          },
                          {
                            label: 'Hapus',
                            icon: 'trash',
                            danger: true,
                            onSelect: () => start({ tagId: tag.id, kind: 'delete' }),
                            disabled: busy,
                          },
                        ]}
                      />
                    </div>
                  )}

                  {active === 'merge' && (
                    <form
                      className="mt-2 space-y-2"
                      onSubmit={(event) => {
                        event.preventDefault();
                        if (target) run(() => bankIdeaService.mergeTag(tag.id, target));
                      }}
                    >
                      <p className="text-xs text-slate-500">
                        Semua ide bertag <strong>#{tag.name}</strong> dipindah ke tag tujuan, lalu{' '}
                        <strong>#{tag.name}</strong> dihapus.
                      </p>
                      <MergeTargetPicker
                        options={tags.filter((other) => other.id !== tag.id)}
                        value={target}
                        onChange={setTarget}
                      />
                      <div className="flex justify-end">
                        <RowActions
                          busy={busy}
                          confirm="Gabungkan"
                          disabled={!target}
                          onCancel={() => start(null)}
                        />
                      </div>
                    </form>
                  )}

                  {active === 'delete' && (
                    <div className="mt-2 flex flex-col gap-2 rounded-lg border border-red-200 bg-red-50 p-2.5 sm:flex-row sm:items-center">
                      <p className="flex-1 text-xs text-red-800">
                        Hapus <strong>#{tag.name}</strong>? Tag ini dilepas dari {tag.ideaCount}{' '}
                        ide. Idenya sendiri tidak terhapus.
                      </p>
                      <div className="flex justify-end gap-1">
                        <Button
                          variant="ghost"
                          size="sm"
                          disabled={busy}
                          onClick={() => start(null)}
                        >
                          Batal
                        </Button>
                        <Button
                          variant="danger"
                          size="sm"
                          loading={busy}
                          onClick={() => run(() => bankIdeaService.deleteTag(tag.id))}
                        >
                          Hapus tag
                        </Button>
                      </div>
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        </>
      )}
    </Modal>
  );
}

/** Destination tag for "Gabungkan": tag chips to pick one, with a search box when long. */
function MergeTargetPicker({
  options,
  value,
  onChange,
}: {
  options: BankIdeaTagDto[];
  value: string;
  onChange: (id: string) => void;
}) {
  const [query, setQuery] = useState('');
  const q = bankIdeaTagName(query);
  const shown = options.filter((tag) => !q || tag.name.includes(q) || tag.id === value);
  return (
    <div className="rounded-lg border border-slate-200 bg-white p-2.5">
      <p className="mb-2 text-xs font-medium text-slate-600">Gabungkan ke tag:</p>
      {options.length > 8 && (
        <input
          type="search"
          aria-label="Cari tag tujuan"
          placeholder="Cari tag"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          className="mb-2 h-8 w-full rounded-md border border-slate-300 bg-white px-2.5 text-sm placeholder:text-slate-400 focus:border-primary-500 focus:ring-2 focus:ring-primary-500/20 focus:outline-none"
        />
      )}
      <div
        role="radiogroup"
        aria-label="Tag tujuan"
        className="flex max-h-40 flex-wrap gap-1.5 overflow-y-auto"
      >
        {shown.length === 0 ? (
          <span className="text-xs text-slate-400">Tag tidak ditemukan.</span>
        ) : (
          shown.map((tag) => {
            const checked = tag.id === value;
            return (
              <button
                key={tag.id}
                type="button"
                role="radio"
                aria-checked={checked}
                onClick={() => onChange(tag.id)}
                className={cn(
                  'inline-flex h-7 items-center gap-1.5 rounded-md border px-2.5 text-xs',
                  checked
                    ? 'border-primary-600 bg-primary-600 text-white'
                    : 'border-slate-200 bg-white text-slate-700 hover:border-primary-300',
                )}
              >
                <span>#{tag.name}</span>
                <span
                  className={cn('tabular-nums', checked ? 'text-primary-100' : 'text-slate-400')}
                >
                  {tag.ideaCount}
                </span>
              </button>
            );
          })
        )}
      </div>
    </div>
  );
}

function RowActions({
  busy,
  confirm,
  disabled,
  onCancel,
}: {
  busy: boolean;
  confirm: string;
  disabled: boolean;
  onCancel: () => void;
}) {
  return (
    <div className="flex shrink-0 gap-1">
      <Button type="button" variant="ghost" size="sm" disabled={busy} onClick={onCancel}>
        Batal
      </Button>
      <Button type="submit" size="sm" loading={busy} disabled={disabled}>
        {confirm}
      </Button>
    </div>
  );
}

/** Loads every tag once (for suggestions and the filter); `reload` after changes. */
export function useBankIdeaTags(): {
  tags: BankIdeaTagDto[];
  setTags: (next: BankIdeaTagDto[]) => void;
  reload: () => void;
} {
  const [tags, setTags] = useState<BankIdeaTagDto[]>([]);
  const [key, setKey] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    bankIdeaService
      .listTags(controller.signal)
      .then(setTags)
      .catch(() => undefined);
    return () => controller.abort();
  }, [key]);
  return { tags, setTags, reload: () => setKey((value) => value + 1) };
}

// ---- Detail page card --------------------------------------------------------------------

/** Tags of one idea on its detail page: chips (click = open the list filtered by it) + Ubah. */
export function IdeaTagsCard({
  ideaId,
  tags,
  editable,
  onSaved,
}: {
  ideaId: string;
  tags: { id: string; name: string }[];
  /** False for users without manage access and for archived ideas. */
  editable: boolean;
  onSaved: () => void;
}) {
  const navigate = useNavigate();
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState<string[]>([]);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const suggestions = useBankIdeaTags();

  const save = () => {
    setSaving(true);
    setError(null);
    bankIdeaService
      .updateIdea(ideaId, { tags: draft })
      .then(() => {
        setEditing(false);
        suggestions.reload();
        onSaved();
      })
      .catch((err: unknown) => setError(errorMessage(err)))
      .finally(() => setSaving(false));
  };

  return (
    <Card className="p-5">
      <div className="mb-3 flex items-center justify-between gap-2">
        <h2 className="font-semibold text-slate-900">Tag</h2>
        {editable && !editing && (
          <Button
            variant="ghost"
            size="sm"
            aria-label="Ubah tag"
            title="Ubah tag"
            onClick={() => {
              setDraft(tags.map((tag) => tag.name));
              setError(null);
              setEditing(true);
            }}
          >
            <Icon name="edit" className="size-4" />
          </Button>
        )}
      </div>
      {editing ? (
        <div className="space-y-3">
          {error && <Alert>{error}</Alert>}
          <TagInput
            value={draft}
            onChange={setDraft}
            suggestions={suggestions.tags}
            label=""
            ariaLabel="Tag ide ini"
          />
          <div className="flex justify-end gap-2">
            <Button
              variant="secondary"
              size="sm"
              disabled={saving}
              onClick={() => setEditing(false)}
            >
              Batal
            </Button>
            <Button size="sm" loading={saving} onClick={save}>
              Simpan
            </Button>
          </div>
        </div>
      ) : tags.length === 0 ? (
        <p className="text-sm text-slate-400">
          Belum ada tag.{editable ? ' Tambahkan untuk mengelompokkan ide ini.' : ''}
        </p>
      ) : (
        <div className="flex flex-wrap gap-1.5">
          {tags.map((tag) => (
            <TagChip
              key={tag.id}
              name={tag.name}
              onClick={() => navigate(`/bank-idea?tags=${encodeURIComponent(tag.name)}`)}
            />
          ))}
        </div>
      )}
    </Card>
  );
}
