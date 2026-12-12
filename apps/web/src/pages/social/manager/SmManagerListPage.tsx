import { type SmMandateItemDto } from '@ai-preneur/shared';
import { useEffect, useState } from 'react';
import { Link } from 'react-router';

import { Alert, Badge, EmptyState, PageHeader } from '../../../components/ui/feedback';
import { Spinner } from '../../../components/ui/Spinner';
import { errorMessage } from '../../../lib/errors';
import { formatDateTime } from '../../../lib/format';
import * as smService from '../../../services/pm-social.service';
import { CampaignStatusBadge, formatDay } from './sm-ui';

const POLL_MS = 15_000;

function MandateRow({ item }: { item: SmMandateItemDto }) {
  const { mandate, project, campaign } = item;
  return (
    <Link
      to={`/social/manager/${project.id}`}
      className="group block rounded-xl border border-slate-200 bg-white p-4 shadow-xs transition-colors hover:border-primary-300 focus-visible:outline-2 focus-visible:outline-primary-500"
    >
      <div className="flex flex-wrap items-center gap-2">
        <h2 className="truncate font-semibold text-slate-900 group-hover:text-primary-700">
          {project.title}
        </h2>
        <CampaignStatusBadge status={campaign?.status ?? null} />
        {item.openDecisions > 0 && <Badge color="amber">Butuh keputusan</Badge>}
      </div>
      <p className="mt-1 line-clamp-2 text-sm text-slate-600">{mandate.summary || mandate.scope}</p>
      <p className="mt-2 flex flex-wrap items-center gap-x-2 text-xs text-slate-500">
        {[
          campaign?.accountUsername && `@${campaign.accountUsername}`,
          campaign && campaign.status !== 'cancelled' && `Mulai ${formatDay(campaign.startDate)}`,
          `Mandat masuk ${formatDateTime(mandate.createdAt)}`,
        ]
          .filter(Boolean)
          .map((text, index) => (
            <span key={index} className="flex items-center gap-2">
              {index > 0 && <span aria-hidden>·</span>}
              {text}
            </span>
          ))}
      </p>
    </Link>
  );
}

/** Social Media Manager AIgent: the mandates PM HQ sent to the social media department. */
export function SmManagerListPage() {
  const [items, setItems] = useState<SmMandateItemDto[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const drafting = items?.some((item) => item.campaign?.status === 'strategy_drafting') ?? false;

  useEffect(() => {
    const controller = new AbortController();
    const load = () =>
      smService
        .listMandates(controller.signal)
        .then((list) => {
          setItems(list);
          setError(null);
        })
        .catch((reason: unknown) => {
          if (!controller.signal.aborted) setError(errorMessage(reason));
        });
    void load();
    const timer = drafting ? setInterval(() => void load(), POLL_MS) : undefined;
    return () => {
      controller.abort();
      if (timer) clearInterval(timer);
    };
  }, [drafting]);

  return (
    <>
      <PageHeader
        title="Social Media Manager AIgent"
        description="Mandat dari Project Manager HQ dijalankan sebagai campaign: anda menyetujui strategi dan kalender konten di awal, lalu konten diproduksi sesuai kalender."
      />
      {error && <Alert className="mb-4">{error}</Alert>}
      {!items && !error && (
        <div className="flex justify-center py-16 text-slate-400">
          <Spinner className="size-7" />
        </div>
      )}
      {items && items.length === 0 && (
        <EmptyState
          icon="megaphone"
          title="Belum ada mandat"
          description="Mandat muncul di sini setelah anda menyetujui Rencana Delegasi project PM HQ yang memakai Social Media AIgency."
        />
      )}
      {items && items.length > 0 && (
        <div className="space-y-3">
          {items.map((item) => (
            <MandateRow key={item.mandate.id} item={item} />
          ))}
        </div>
      )}
    </>
  );
}
