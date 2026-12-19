import { useEffect, useId, useRef, useState } from 'react';

import { cn } from '../../lib/cn';
import { Icon, type IconName } from './Icon';

export interface ActionMenuItem {
  label: string;
  icon: IconName;
  onSelect: () => void;
  danger?: boolean;
  disabled?: boolean;
  /** Shown as a tooltip when the item is disabled. */
  disabledReason?: string;
}

/** "⋮" button that opens a small menu of less-used or risky actions. */
export function ActionMenu({
  items,
  label = 'Aksi lainnya',
}: {
  items: ActionMenuItem[];
  label?: string;
}) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const menuId = useId();

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (event: PointerEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) setOpen(false);
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpen(false);
    };
    document.addEventListener('pointerdown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [open]);

  if (items.length === 0) return null;

  return (
    <div ref={rootRef} className="relative">
      <button
        type="button"
        aria-label={label}
        title={label}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={menuId}
        onClick={() => setOpen((value) => !value)}
        className={cn(
          'inline-flex size-10 cursor-pointer items-center justify-center rounded-full text-slate-600 transition-colors hover:bg-slate-200/70 hover:text-slate-900 focus-visible:outline-2 focus-visible:outline-slate-400',
          open && 'bg-slate-200/70 text-slate-900',
        )}
      >
        <Icon name="dotsVertical" className="size-5" strokeWidth={3} />
      </button>
      <div
        id={menuId}
        role="menu"
        hidden={!open}
        className="absolute top-full right-0 z-40 mt-2 w-52 rounded-xl border border-slate-200 bg-white p-1 shadow-lg"
      >
        {items.map((item, index) => {
          const separated = item.danger && index > 0 && !items[index - 1]!.danger;
          return (
            <div key={item.label}>
              {separated && <div className="my-1 border-t border-slate-100" />}
              <button
                role="menuitem"
                type="button"
                disabled={item.disabled}
                title={item.disabled ? item.disabledReason : undefined}
                onClick={() => {
                  setOpen(false);
                  item.onSelect();
                }}
                className={cn(
                  'flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-sm disabled:cursor-not-allowed disabled:opacity-50',
                  item.danger
                    ? 'text-red-600 enabled:hover:bg-red-50'
                    : 'text-slate-700 enabled:hover:bg-slate-100',
                )}
              >
                <Icon name={item.icon} className="size-4" /> {item.label}
              </button>
            </div>
          );
        })}
      </div>
    </div>
  );
}
