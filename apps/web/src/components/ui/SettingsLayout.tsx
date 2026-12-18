/**
 * Settings pages split into parts shown one at a time (Pengaturan Admin Sosmed, Pengaturan
 * video): the open part is kept in the URL (?bagian=…) and picked in a side menu on the right
 * (a scrollable row on top on small screens), each item with a short hint of its current value.
 */
import type { ReactNode } from 'react';
import { useSearchParams } from 'react-router';

import { cn } from '../../lib/cn';

type Section<T extends string> = { readonly id: T; readonly label: string };
/** At least one part, so there is always one to open. */
type Sections<T extends string> = readonly [Section<T>, ...Section<T>[]];

/** The open part (from `?bagian=`, else the first) and a function to open another. */
export function useSettingsSection<T extends string>(sections: Sections<T>) {
  const [params, setParams] = useSearchParams();
  const requested = params.get('bagian');
  const active = sections.find((section) => section.id === requested)?.id ?? sections[0].id;
  const open = (section: T) => {
    setParams(
      (current) => {
        current.set('bagian', section);
        return current;
      },
      { replace: true },
    );
    window.scrollTo({ top: 0 });
  };
  return [active, open] as const;
}

export function SettingsLayout<T extends string>({
  label,
  sections,
  active,
  hints,
  onOpen,
  children,
}: {
  /** Accessible name of the side menu. */
  label: string;
  sections: Sections<T>;
  active: T;
  hints: Record<T, string>;
  onOpen: (section: T) => void;
  children: ReactNode;
}) {
  return (
    <div className="gap-6 lg:grid lg:grid-cols-[minmax(0,1fr)_14rem] lg:items-start">
      <nav
        aria-label={label}
        className="mb-4 flex gap-1 overflow-x-auto lg:sticky lg:top-6 lg:order-2 lg:mb-0 lg:flex-col"
      >
        {sections.map((section) => (
          <button
            key={section.id}
            type="button"
            onClick={() => onOpen(section.id)}
            aria-current={active === section.id ? 'page' : undefined}
            className={cn(
              'shrink-0 rounded-lg border-l-2 px-3 py-2 text-left text-sm font-medium',
              active === section.id
                ? 'border-primary-600 bg-primary-50 text-primary-800'
                : 'border-transparent text-slate-700 hover:bg-slate-100 hover:text-slate-900',
            )}
          >
            {section.label}
            <span className="block truncate text-xs font-normal text-slate-500">
              {hints[section.id]}
            </span>
          </button>
        ))}
      </nav>
      <div>{children}</div>
    </div>
  );
}
