import {
  BANK_IDEA_LABEL_TEXT,
  createPmProjectRequestSchema,
  PM_TEXT_MAX_LENGTH,
  PM_TITLE_MAX_LENGTH,
  type BankIdeaDto,
} from '@ai-preneur/shared';
import { useEffect, useState, type FormEvent } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router';

import { Button } from '../../components/ui/Button';
import { Alert, Card, PageHeader } from '../../components/ui/feedback';
import { TextAreaField, TextField } from '../../components/ui/fields';
import { Icon } from '../../components/ui/Icon';
import { Spinner } from '../../components/ui/Spinner';
import { notifyPmHqChanged } from '../../hooks/use-pm-inbox-count';
import { apiFieldErrors, errorMessage, zodFieldErrors, type FieldErrors } from '../../lib/errors';
import * as bankIdeaService from '../../services/bank-idea.service';
import * as pmService from '../../services/pm-hq.service';
import { CommandDraft } from './command-draft';

export function PmProjectCreatePage() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const bankIdeaId = searchParams.get('bankIdeaId');

  const [idea, setIdea] = useState<BankIdeaDto | null>(null);
  const [ideaError, setIdeaError] = useState<string | null>(null);
  const [form, setForm] = useState({
    command: '',
    title: '',
    goal: '',
    objective: '',
    duration: '',
  });
  const [errors, setErrors] = useState<FieldErrors>({});
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!bankIdeaId) return;
    const controller = new AbortController();
    bankIdeaService
      .getIdea(bankIdeaId, controller.signal)
      .then(({ idea: loaded }) => {
        setIdea(loaded);
        setForm((current) => (current.title ? current : { ...current, title: loaded.title }));
      })
      .catch((error: unknown) => {
        if (!controller.signal.aborted) setIdeaError(errorMessage(error));
      });
    return () => controller.abort();
  }, [bankIdeaId]);

  const set = (patch: Partial<typeof form>) => setForm((current) => ({ ...current, ...patch }));

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    const parsed = createPmProjectRequestSchema.safeParse({
      command: form.command,
      title: form.title,
      goal: form.goal,
      objective: form.objective,
      durationDays: form.duration.trim() ? Number(form.duration) : null,
      bankIdeaId: bankIdeaId ?? null,
    });
    if (!parsed.success) {
      setErrors(zodFieldErrors(parsed.error));
      return;
    }
    setErrors({});
    setSubmitError(null);
    setSaving(true);
    try {
      const project = await pmService.createProject(parsed.data);
      notifyPmHqChanged();
      navigate(`/pm-hq/projects/${project.id}`, { replace: true });
    } catch (error) {
      setErrors(apiFieldErrors(error));
      setSubmitError(errorMessage(error));
      setSaving(false);
    }
  };

  return (
    <>
      <Link
        to={bankIdeaId ? `/bank-idea/${bankIdeaId}` : '/pm-hq/projects'}
        className="mb-3 inline-flex items-center gap-1 text-sm text-slate-500 hover:text-slate-800"
      >
        <Icon name="chevronLeft" className="size-4" /> {bankIdeaId ? 'Kembali ke ide' : 'Projects'}
      </Link>
      <PageHeader
        title={bankIdeaId ? 'Tindak lanjuti ide' : 'Project baru'}
        description="Tulis perintah lalu generate sasaran & objektif, atau isi sasaran langsung. HQ menyusun charter dulu, lalu anda konfirmasi sebelum dilanjutkan."
      />

      <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_320px]">
        <Card className="p-5">
          <form onSubmit={(event) => void submit(event)} className="space-y-4" noValidate>
            <CommandDraft
              command={form.command}
              onCommandChange={(command) => set({ command })}
              bankIdeaId={bankIdeaId}
              disabled={saving}
              onResult={(result) =>
                set({
                  title: result.title,
                  goal: result.goal,
                  objective: result.objective,
                  duration: result.durationDays ? String(result.durationDays) : '',
                })
              }
            />
            <div className="border-t border-slate-100 pt-4">
              <p className="text-sm font-semibold text-slate-900">Isian project</p>
              <p className="text-xs text-slate-500">
                Hasil generate muncul di sini — atau isi langsung tanpa generate.
              </p>
            </div>
            <TextField
              label="Judul project"
              value={form.title}
              maxLength={PM_TITLE_MAX_LENGTH}
              error={errors.title}
              onChange={(e) => set({ title: e.target.value })}
            />
            <TextAreaField
              label="Sasaran"
              value={form.goal}
              rows={4}
              maxLength={PM_TEXT_MAX_LENGTH}
              error={errors.goal}
              placeholder="Contoh: Cek exposure topik akuaponik di Instagram, apakah layak dimonetisasi."
              onChange={(e) => set({ goal: e.target.value })}
            />
            <TextAreaField
              label="Objektif (opsional)"
              value={form.objective}
              rows={3}
              maxLength={PM_TEXT_MAX_LENGTH}
              error={errors.objective}
              placeholder="Contoh: Tahu segmen mana yang paling tertarik dan produk apa yang paling dicari."
              onChange={(e) => set({ objective: e.target.value })}
            />
            <TextField
              label="Durasi (hari, opsional)"
              type="number"
              min={1}
              max={365}
              value={form.duration}
              error={errors.durationDays}
              hint="Kosongkan jika ingin PM HQ yang mengusulkan."
              onChange={(e) => set({ duration: e.target.value })}
            />
            {submitError && <Alert>{submitError}</Alert>}
            <div className="flex justify-end gap-2">
              <Button variant="secondary" onClick={() => navigate(-1)} disabled={saving}>
                Batal
              </Button>
              <Button type="submit" loading={saving} disabled={Boolean(bankIdeaId) && !idea}>
                <Icon name="sparkles" className="size-4" /> Buat & susun charter
              </Button>
            </div>
          </form>
        </Card>

        {bankIdeaId && (
          <aside>
            <Card className="p-5">
              <h2 className="text-xs font-medium tracking-wide text-slate-500 uppercase">
                Ide dari Bank Idea
              </h2>
              {ideaError && <Alert className="mt-2">{ideaError}</Alert>}
              {!idea && !ideaError && <Spinner className="mt-3 size-5 text-slate-400" />}
              {idea && (
                <>
                  <p className="mt-1 font-semibold text-slate-900">{idea.title}</p>
                  <p className="mt-1 text-sm text-slate-600">{idea.summary}</p>
                  {idea.latestScore !== null && idea.latestLabel && (
                    <p className="mt-2 text-xs text-slate-500">
                      Skor {idea.latestScore} · {BANK_IDEA_LABEL_TEXT[idea.latestLabel]}
                    </p>
                  )}
                  <p className="mt-3 text-xs text-slate-500">
                    Data ide ini ikut dikirim ke HQ, dan ide akan ditandai “Dieksekusi”.
                  </p>
                </>
              )}
            </Card>
          </aside>
        )}
      </div>
    </>
  );
}
