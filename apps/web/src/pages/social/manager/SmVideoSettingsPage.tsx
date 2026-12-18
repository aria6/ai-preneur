/**
 * "Pengaturan video" of a Social Media Manager campaign, on its own page (reached from the
 * summary card on the campaign detail page): narration voice, theme/motif/music and sample
 * videos, with a side menu that jumps to each part.
 */
import { PERMISSIONS } from '@ai-preneur/shared';
import { Link, useParams } from 'react-router';

import { Alert } from '../../../components/ui/feedback';
import { Icon } from '../../../components/ui/Icon';
import { Spinner } from '../../../components/ui/Spinner';
import { useAuth } from '../../../hooks/use-auth';
import { useSmMandate } from './use-sm-mandate';
import { VIDEO_SECTIONS, VideoSettings, videoSummary } from './video-panel';

/** Campaign states in which the video settings can be seen and changed. */
const EDITABLE = ['strategy_review', 'waiting_account', 'running'];

export function SmVideoSettingsPage() {
  const { projectId = '' } = useParams();
  const { can } = useAuth();
  const { detail, loadError, actionError, busy, act } = useSmMandate(projectId);

  const back = (
    <Link
      to={`/social/manager/${projectId}`}
      className="mb-3 inline-flex items-center gap-1 text-sm text-slate-500 hover:text-slate-800"
    >
      <Icon name="chevronLeft" className="size-4" />{' '}
      {detail?.project.title ?? 'Kembali ke campaign'}
    </Link>
  );

  if (loadError && !detail) {
    return (
      <>
        {back}
        <Alert>{loadError}</Alert>
      </>
    );
  }
  if (!detail) {
    return (
      <div className="flex justify-center py-16 text-slate-400">
        <Spinner className="size-7" />
      </div>
    );
  }

  const campaign = detail.campaign;
  if (!campaign || !EDITABLE.includes(campaign.status)) {
    return (
      <>
        {back}
        <Alert variant="info">
          Pengaturan video tersedia setelah strategi campaign tersusun dan selama campaign berjalan.
        </Alert>
      </>
    );
  }

  const summary = videoSummary({ campaign, samples: detail.samples, themes: detail.themes });
  const hints: Record<(typeof VIDEO_SECTIONS)[number]['id'], string> = {
    suara: summary.voice,
    tema: `${summary.themeName} · musik ${summary.music.toLowerCase()}`,
    contoh: summary.samples,
  };

  return (
    <>
      {back}
      <div className="mb-5">
        <h1 className="text-xl font-semibold text-slate-900">Pengaturan video</h1>
        <p className="mt-1 max-w-3xl text-sm text-slate-600">
          Suara, tema, dan musik latar dipakai untuk semua video campaign ini. Gaya visual dipilih
          AI per konten dan bisa anda ubah saat meninjau.
        </p>
      </div>

      {actionError && <Alert className="mb-4">{actionError}</Alert>}
      <div className="gap-6 lg:grid lg:grid-cols-[minmax(0,1fr)_14rem] lg:items-start">
        <nav
          aria-label="Bagian pengaturan video"
          className="mb-4 flex gap-1 overflow-x-auto lg:sticky lg:top-6 lg:order-2 lg:mb-0 lg:flex-col"
        >
          {VIDEO_SECTIONS.map((section) => (
            <a
              key={section.id}
              href={`#${section.id}`}
              className="shrink-0 rounded-lg px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-100 hover:text-slate-900"
            >
              {section.label}
              <span className="block truncate text-xs font-normal text-slate-500">
                {hints[section.id]}
              </span>
            </a>
          ))}
        </nav>
        <VideoSettings
          projectId={projectId}
          campaign={campaign}
          samples={detail.samples}
          themes={detail.themes}
          themeJob={detail.themeJob}
          canManage={can(PERMISSIONS.SOCIAL_MANAGER_MANAGE) && detail.project.status === 'running'}
          busy={busy}
          act={act}
        />
      </div>
    </>
  );
}
