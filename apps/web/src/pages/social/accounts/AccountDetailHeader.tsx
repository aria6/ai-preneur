import type { SocialAccountItemDto } from '@ai-preneur/shared';
import type { ReactNode } from 'react';
import { Link } from 'react-router';

import { Badge } from '../../../components/ui/feedback';
import { Icon } from '../../../components/ui/Icon';

/** Header of a per-account page (Performance AIgent, Data Collection AIgent). */
export function AccountDetailHeader({
  backTo,
  backLabel,
  account,
  actions,
}: {
  backTo: string;
  backLabel: string;
  account: SocialAccountItemDto;
  /** Buttons at the right of the title (e.g. the settings gear). */
  actions?: ReactNode;
}) {
  return (
    <div className="mb-5 border-b border-slate-200 pb-3">
      <Link
        to={backTo}
        className="inline-flex items-center gap-1 text-xs text-slate-500 hover:text-slate-900"
      >
        <Icon name="chevronLeft" className="size-3.5" /> {backLabel}
      </Link>
      <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1">
        <h1 className="text-xl font-semibold tracking-tight text-slate-900 sm:text-2xl">
          @{account.username ?? account.externalAccountId}
        </h1>
        <Badge color="violet">Instagram</Badge>
        {account.usage.ideas.map((idea) => (
          <span
            key={idea.id}
            className="rounded-full bg-slate-100 px-2 py-0.5 text-xs font-medium text-slate-600"
          >
            Ide #{idea.ideaNumber} {idea.title}
          </span>
        ))}
        {actions && <div className="ml-auto flex items-center gap-2">{actions}</div>}
      </div>
    </div>
  );
}
