import {
  SM_ILLUSTRATION_STATUS_LABELS,
  type SmIllustrationDto,
  type SmIllustrationListResponse,
} from '@ai-preneur/shared';
import { useEffect, useState } from 'react';

import { Button } from '../../components/ui/Button';
import { Alert, Badge, Card, EmptyState, PageHeader } from '../../components/ui/feedback';
import { TextAreaField, TextField } from '../../components/ui/fields';
import { ConfirmDialog, Modal } from '../../components/ui/Modal';
import { Spinner } from '../../components/ui/Spinner';
import { errorMessage } from '../../lib/errors';
import * as illustrationService from '../../services/illustrations.service';

/**
 * Sistem → Pustaka Ilustrasi: pictures of the Animasi 2D videos — the built-in ones
 * (read-only) and those drawn by the AI Illustrator (used right away; the owner redraws,
 * renames or removes them here).
 */

const POLL_MS = 5_000;
const svgSrc = (svg: string) => `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
const STATUS_COLORS = { ready: 'green', queued: 'gray', drawing: 'violet', failed: 'red' } as const;
const FILTERS = [
  { key: 'all', label: 'Semua' },
  { key: 'builtin', label: 'Bawaan' },
  { key: 'ai', label: 'Dari AI' },
] as const;
type Filter = (typeof FILTERS)[number]['key'];

function Preview({
  svg,
  name,
  working = false,
}: {
  svg: string | null;
  name: string;
  working?: boolean;
}) {
  return (
    <div className="relative mb-2 flex aspect-square items-center justify-center rounded-lg bg-gradient-to-br from-indigo-950 to-violet-800">
      {svg ? (
        <img src={svgSrc(svg)} alt={name} className="size-4/5" />
      ) : (
        <span className="px-3 text-center text-xs text-white/70">Belum ada gambar</span>
      )}
      {working && (
        <span className="absolute inset-0 flex items-center justify-center rounded-lg bg-black/40">
          <Spinner className="size-6 text-white" />
        </span>
      )}
    </div>
  );
}

function BuiltInCard({ names, svg }: { names: string[]; svg: string | null }) {
  return (
    <Card className="flex flex-col p-3">
      <Preview svg={svg} name={names[0] ?? ''} />
      <div className="mb-1 flex items-start justify-between gap-2">
        <span className="font-medium break-words text-slate-900">{names[0]}</span>
        <Badge color="gray">Bawaan</Badge>
      </div>
      {names.length > 1 && (
        <p className="line-clamp-2 text-xs text-slate-500">{names.slice(1).join(', ')}</p>
      )}
    </Card>
  );
}

function IllustrationCard({
  item,
  busy,
  onRedraw,
  onEdit,
  onDelete,
}: {
  item: SmIllustrationDto;
  busy: boolean;
  onRedraw: () => void;
  onEdit: () => void;
  onDelete: () => void;
}) {
  const working = item.status === 'queued' || item.status === 'drawing';
  return (
    <Card className="flex flex-col p-3">
      <Preview svg={item.svg} name={item.name} working={working} />
      <div className="mb-1 flex items-start justify-between gap-2">
        <span className="font-medium break-words text-slate-900">{item.name}</span>
        {item.status !== 'ready' && (
          <Badge color={STATUS_COLORS[item.status]}>
            {SM_ILLUSTRATION_STATUS_LABELS[item.status]}
          </Badge>
        )}
      </div>
      {item.keywords.length > 0 && (
        <p className="mb-1 line-clamp-2 text-xs text-slate-500">{item.keywords.join(', ')}</p>
      )}
      {item.errorMessage && item.status !== 'ready' && (
        <p className="mb-1 line-clamp-3 text-xs text-red-600">{item.errorMessage}</p>
      )}
      <div className="mt-auto flex flex-wrap gap-1 pt-2">
        <Button variant="secondary" size="sm" loading={busy} disabled={working} onClick={onRedraw}>
          Gambar ulang
        </Button>
        <Button variant="ghost" size="sm" disabled={busy} onClick={onEdit}>
          Ubah
        </Button>
        <Button variant="dangerGhost" size="sm" disabled={busy} onClick={onDelete}>
          Hapus
        </Button>
      </div>
    </Card>
  );
}

export function IllustrationsPage() {
  const [data, setData] = useState<SmIllustrationListResponse | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState<Filter>('all');
  const [redraw, setRedraw] = useState<{ item: SmIllustrationDto; note: string } | null>(null);
  const [edit, setEdit] = useState<{
    item: SmIllustrationDto;
    name: string;
    keywords: string;
  } | null>(null);
  const [remove, setRemove] = useState<SmIllustrationDto | null>(null);

  const working = data?.items.some((item) => item.status === 'queued' || item.status === 'drawing');

  useEffect(() => {
    const controller = new AbortController();
    const load = () =>
      illustrationService
        .listIllustrations(controller.signal)
        .then(setData)
        .catch((error: unknown) => {
          if (!controller.signal.aborted) setLoadError(errorMessage(error));
        });
    void load();
    const timer = working ? setInterval(() => void load(), POLL_MS) : null;
    return () => {
      controller.abort();
      if (timer) clearInterval(timer);
    };
  }, [working]);

  const run = async (key: string, action: () => Promise<SmIllustrationListResponse>) => {
    setActionError(null);
    setBusy(key);
    try {
      setData(await action());
      return true;
    } catch (error) {
      setActionError(errorMessage(error));
      return false;
    } finally {
      setBusy(null);
    }
  };

  const header = (
    <PageHeader
      title="Pustaka Ilustrasi"
      description="Gambar untuk video Animasi 2D. Gambar yang belum ada digambar otomatis oleh AI Ilustrator saat naskah ditulis dan langsung dipakai; di sini anda bisa menggambar ulang, mengubah nama, atau menghapusnya."
    />
  );
  if (loadError && !data)
    return (
      <>
        {header}
        <Alert>{loadError}</Alert>
      </>
    );
  if (!data)
    return (
      <>
        {header}
        <div className="flex justify-center py-16 text-slate-400">
          <Spinner className="size-7" />
        </div>
      </>
    );

  const query = search.trim().toLowerCase();
  const matches = (names: string[]) => !query || names.some((name) => name.includes(query));
  const items =
    filter === 'builtin' ? [] : data.items.filter((item) => matches([item.name, ...item.keywords]));
  const builtIn = filter === 'ai' ? [] : data.builtIn.filter((item) => matches(item.names));

  return (
    <>
      {header}
      {actionError && <Alert className="mb-4">{actionError}</Alert>}
      <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="mb-2 text-sm text-slate-600">
            {data.builtIn.length} gambar bawaan · {data.items.length} gambar dari AI Ilustrator
          </p>
          <div className="inline-flex rounded-lg border border-slate-200 p-0.5" role="tablist">
            {FILTERS.map((option) => (
              <button
                key={option.key}
                type="button"
                role="tab"
                aria-selected={option.key === filter}
                onClick={() => setFilter(option.key)}
                className={`rounded-md px-3 py-1 text-sm ${
                  option.key === filter
                    ? 'bg-primary-600 text-white'
                    : 'text-slate-600 hover:bg-slate-50'
                }`}
              >
                {option.label}
              </button>
            ))}
          </div>
        </div>
        <div className="w-full sm:w-64">
          <TextField
            label="Cari gambar"
            value={search}
            placeholder="mis. aerator"
            onChange={(event) => setSearch(event.target.value)}
          />
        </div>
      </div>
      {items.length === 0 && builtIn.length === 0 ? (
        <EmptyState
          icon="lightbulb"
          title={
            query || filter !== 'ai'
              ? 'Tidak ada gambar yang cocok'
              : 'Belum ada gambar dari AI Ilustrator'
          }
          description="Gambar baru muncul di sini saat Creator menulis naskah Animasi 2D yang butuh benda yang belum ada."
        />
      ) : (
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
          {items.map((item) => (
            <IllustrationCard
              key={item.id}
              item={item}
              busy={busy === item.id}
              onRedraw={() => setRedraw({ item, note: '' })}
              onEdit={() => setEdit({ item, name: item.name, keywords: item.keywords.join(', ') })}
              onDelete={() => setRemove(item)}
            />
          ))}
          {builtIn.map((item) => (
            <BuiltInCard key={item.key} names={item.names} svg={item.svg} />
          ))}
        </div>
      )}

      <Modal
        open={redraw !== null}
        onClose={() => setRedraw(null)}
        title={`Gambar ulang “${redraw?.item.name ?? ''}”`}
        description="AI Ilustrator menggambar lagi saat AI sedang luang (biasanya beberapa menit). Gambar lama tetap dipakai sampai yang baru jadi."
        busy={busy !== null}
        footer={
          <>
            <Button variant="ghost" onClick={() => setRedraw(null)}>
              Batal
            </Button>
            <Button
              loading={busy !== null}
              onClick={() => {
                if (!redraw) return;
                void run(redraw.item.id, () =>
                  illustrationService.redrawIllustration(redraw.item.id, redraw.note),
                ).then((ok) => ok && setRedraw(null));
              }}
            >
              Gambar ulang
            </Button>
          </>
        }
      >
        <TextAreaField
          label="Catatan untuk Ilustrator (opsional)"
          rows={3}
          maxLength={500}
          placeholder="mis. bentuknya tong biru dengan selang, jangan kotak"
          value={redraw?.note ?? ''}
          onChange={(event) => redraw && setRedraw({ ...redraw, note: event.target.value })}
        />
      </Modal>

      <Modal
        open={edit !== null}
        onClose={() => setEdit(null)}
        title="Ubah nama gambar"
        description="Naskah memakai gambar ini bila menyebut nama utama atau salah satu nama lainnya."
        busy={busy !== null}
        footer={
          <>
            <Button variant="ghost" onClick={() => setEdit(null)}>
              Batal
            </Button>
            <Button
              loading={busy !== null}
              disabled={!edit?.name.trim()}
              onClick={() => {
                if (!edit) return;
                const keywords = edit.keywords
                  .split(',')
                  .map((word) => word.trim())
                  .filter(Boolean);
                void run(edit.item.id, () =>
                  illustrationService.updateIllustration(edit.item.id, {
                    name: edit.name,
                    keywords,
                  }),
                ).then((ok) => ok && setEdit(null));
              }}
            >
              Simpan
            </Button>
          </>
        }
      >
        <div className="space-y-3">
          <TextField
            label="Nama utama"
            maxLength={40}
            value={edit?.name ?? ''}
            onChange={(event) => edit && setEdit({ ...edit, name: event.target.value })}
          />
          <TextAreaField
            label="Nama lain (pisahkan dengan koma)"
            rows={2}
            value={edit?.keywords ?? ''}
            onChange={(event) => edit && setEdit({ ...edit, keywords: event.target.value })}
          />
        </div>
      </Modal>

      <ConfirmDialog
        open={remove !== null}
        title="Hapus gambar?"
        message={`“${remove?.name ?? ''}” dihapus dari pustaka. Video yang sudah jadi tidak berubah; naskah berikutnya yang butuh benda ini akan menggambarnya lagi.`}
        loading={busy !== null}
        onConfirm={() => {
          if (!remove) return;
          void run(remove.id, () => illustrationService.deleteIllustration(remove.id)).then(
            (ok) => ok && setRemove(null),
          );
        }}
        onClose={() => setRemove(null)}
      />
    </>
  );
}
