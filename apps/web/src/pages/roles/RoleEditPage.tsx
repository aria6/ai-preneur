import {
  createRoleRequestSchema,
  updateRoleRequestSchema,
  withRequiredPermissions,
  type Permission,
  type RoleDto,
} from '@ai-preneur/shared';
import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { Link, useNavigate, useParams } from 'react-router';

import { Button } from '../../components/ui/Button';
import { TextAreaField, TextField } from '../../components/ui/fields';
import { Alert, Badge, Card, PageHeader } from '../../components/ui/feedback';
import { Icon } from '../../components/ui/Icon';
import { Spinner } from '../../components/ui/Spinner';
import { useAuth } from '../../hooks/use-auth';
import { canActOnRole } from '../../lib/access';
import { cn } from '../../lib/cn';
import { apiFieldErrors, errorMessage, zodFieldErrors, type FieldErrors } from '../../lib/errors';
import * as rolesService from '../../services/roles.service';
import {
  dependentsOf,
  menusFor,
  PERMISSION_BY_KEY,
  PERMISSION_COUNT,
  PERMISSION_GROUPS,
  type PermissionGroup,
} from './permission-groups';

interface InitialForm {
  name: string;
  description: string;
  permissions: Permission[];
}

/**
 * Add / edit a role on its own page. Routes: /roles/new, /roles/:id/edit.
 */
export function RoleEditPage() {
  const { id } = useParams<{ id: string }>();
  const sourceId = id;

  const [role, setRole] = useState<RoleDto | null>(null);
  const [initial, setInitial] = useState<InitialForm | null>(sourceId ? null : EMPTY_FORM);
  const [loadError, setLoadError] = useState<string | null>(null);

  useEffect(() => {
    if (!sourceId) return;
    const controller = new AbortController();
    rolesService
      .getRole(sourceId, controller.signal)
      .then((loaded) => {
        setRole(loaded);
        setInitial({
          name: loaded.name,
          description: loaded.description ?? '',
          permissions: loaded.permissions,
        });
      })
      .catch((error: unknown) => {
        if (!controller.signal.aborted) setLoadError(errorMessage(error));
      });
    return () => controller.abort();
  }, [sourceId]);

  if (loadError) return <Alert>{loadError}</Alert>;
  if (!initial) {
    return (
      <div className="flex justify-center py-16 text-slate-400">
        <Spinner className="size-7" />
      </div>
    );
  }
  return <RoleForm key={sourceId ?? 'new'} role={role} initial={initial} />;
}

const EMPTY_FORM: InitialForm = { name: '', description: '', permissions: [] };

function RoleForm({ role, initial }: { role: RoleDto | null; initial: InitialForm }) {
  const navigate = useNavigate();
  const { user: me } = useAuth();
  const [name, setName] = useState(initial.name);
  const [description, setDescription] = useState(initial.description);
  const [selected, setSelected] = useState<Set<Permission>>(() => new Set(initial.permissions));
  const [query, setQuery] = useState('');
  const [errors, setErrors] = useState<FieldErrors>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const blocked = role
    ? role.isSystem
      ? 'Role sistem memiliki semua hak akses dan tidak dapat diubah.'
      : me?.role.id === role.id
        ? 'Anda tidak dapat mengubah role Anda sendiri.'
        : me && !canActOnRole(me, role)
          ? 'Role ini memiliki hak akses melebihi milik Anda, sehingga tidak dapat diubah.'
          : null
    : null;

  /** You can only grant what you have (system roles have everything). */
  const canGrant = (permission: Permission) =>
    Boolean(me?.role.isSystem || me?.permissions.includes(permission));

  const setMany = (keys: readonly Permission[], on: boolean) =>
    setSelected((previous) => {
      const next = new Set(previous);
      if (on) for (const key of withRequiredPermissions(keys.filter(canGrant))) next.add(key);
      else for (const key of keys) next.delete(key);
      return next;
    });

  const groups = useMemo(() => filterGroups(query), [query]);

  const initialKey = initial.permissions.toSorted().join();
  const dirty =
    name !== initial.name ||
    description !== initial.description ||
    [...selected].toSorted().join() !== initialKey;
  const sensitiveCount = [...selected].filter((k) => PERMISSION_BY_KEY.get(k)?.sensitive).length;
  const aiCount = [...selected].filter((k) => PERMISSION_BY_KEY.get(k)?.usesAi).length;

  const onSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setFormError(null);
    const payload = { name, description, permissions: withRequiredPermissions(selected) };

    setSaving(true);
    try {
      let saved: RoleDto;
      if (role) {
        const parsed = updateRoleRequestSchema.safeParse(payload);
        if (!parsed.success) {
          setErrors(zodFieldErrors(parsed.error));
          return;
        }
        saved = await rolesService.updateRole(role.id, parsed.data);
      } else {
        const parsed = createRoleRequestSchema.safeParse(payload);
        if (!parsed.success) {
          setErrors(zodFieldErrors(parsed.error));
          return;
        }
        saved = await rolesService.createRole(parsed.data);
      }
      void navigate('/roles', {
        state: {
          notice: role ? `Role ${saved.name} diperbarui.` : `Role ${saved.name} ditambahkan.`,
        },
      });
    } catch (error) {
      setErrors(apiFieldErrors(error));
      setFormError(errorMessage(error));
    } finally {
      setSaving(false);
    }
  };

  const title = role ? `Ubah role: ${role.name}` : 'Tambah role';

  return (
    <form onSubmit={onSubmit} noValidate>
      <Link
        to="/roles"
        className="mb-3 inline-flex items-center gap-1 text-sm text-slate-500 hover:text-slate-800"
      >
        <Icon name="chevronLeft" className="size-4" /> Role &amp; Akses
      </Link>
      <PageHeader
        title={title}
        description={
          role
            ? `Dipakai oleh ${role.userCount} pengguna. Perubahan langsung berlaku setelah disimpan.`
            : 'Tentukan fitur apa saja yang dapat diakses oleh pengguna dengan role ini.'
        }
      />

      {blocked && <Alert className="mb-4">{blocked}</Alert>}
      {formError && <Alert className="mb-4">{formError}</Alert>}

      <fieldset disabled={Boolean(blocked) || saving} className="space-y-6">
        <Card className="grid gap-4 p-5 sm:grid-cols-2">
          <TextField
            label="Nama role"
            autoFocus={!role}
            value={name}
            onChange={(event) => setName(event.target.value)}
            error={errors.name}
            maxLength={100}
          />
          <TextAreaField
            label="Deskripsi (opsional)"
            rows={3}
            value={description}
            onChange={(event) => setDescription(event.target.value)}
            error={errors.description}
            maxLength={500}
          />
        </Card>

        <div className="space-y-3">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <h2 className="text-base font-semibold text-slate-900">
                Hak akses{' '}
                <span className="ml-1 text-sm font-normal text-slate-500">
                  {selected.size} dari {PERMISSION_COUNT} akses aktif
                </span>
              </h2>
              <p className="mt-0.5 text-xs text-slate-500">
                Akses “Lihat” otomatis ikut aktif saat akses lain di bagian yang sama dicentang.
              </p>
            </div>
            <div className="relative w-full sm:w-64 sm:shrink-0">
              <Icon
                name="search"
                className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-slate-400"
              />
              <input
                type="search"
                aria-label="Cari hak akses"
                placeholder="Cari hak akses atau menu…"
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                maxLength={100}
                className="block h-10 w-full rounded-lg border border-slate-300 bg-white pr-3 pl-9 text-sm shadow-xs placeholder:text-slate-400 focus:border-primary-500 focus:outline-2 focus:outline-primary-100"
              />
            </div>
          </div>
          {errors.permissions && <p className="text-xs text-red-600">{errors.permissions}</p>}
          {groups.length === 0 ? (
            <p className="rounded-xl border border-dashed border-slate-300 bg-white px-6 py-8 text-center text-sm text-slate-500">
              Tidak ada hak akses yang cocok dengan “{query}”.
            </p>
          ) : (
            groups.map((group) => (
              <PermissionGroupCard
                key={group.category}
                group={group}
                forceOpen={query.trim() !== ''}
                selected={selected}
                canGrant={canGrant}
                onSet={setMany}
              />
            ))
          )}
        </div>
      </fieldset>

      <div className="sticky bottom-0 -mx-4 mt-6 -mb-6 border-t border-slate-200 bg-white/95 px-4 py-3 backdrop-blur sm:-mx-6 sm:px-6 lg:-mx-8 lg:-mb-8 lg:px-8">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="text-sm text-slate-500">
            {dirty ? 'Ada perubahan yang belum disimpan' : 'Belum ada perubahan'}
            {sensitiveCount > 0 && ` · ${sensitiveCount} akses sensitif`}
            {aiCount > 0 && ` · ${aiCount} akses pakai kuota AI`}
          </p>
          <div className="flex gap-2">
            <Button variant="secondary" onClick={() => void navigate('/roles')} disabled={saving}>
              Batal
            </Button>
            <Button type="submit" loading={saving} disabled={Boolean(blocked)}>
              {role ? 'Simpan perubahan' : 'Tambah role'}
            </Button>
          </div>
        </div>
      </div>
    </form>
  );
}

function filterGroups(query: string): PermissionGroup[] {
  const q = query.trim().toLowerCase();
  if (!q) return [...PERMISSION_GROUPS];
  return PERMISSION_GROUPS.flatMap((group) => {
    const sections = group.sections
      .map((section) => ({
        ...section,
        items: section.items.filter((d) =>
          [group.category, section.title, d.label, d.description, ...menusFor(d.key)]
            .join(' ')
            .toLowerCase()
            .includes(q),
        ),
      }))
      .filter((section) => section.items.length > 0);
    return sections.length > 0 ? [{ ...group, sections }] : [];
  });
}

function PermissionGroupCard({
  group,
  forceOpen,
  selected,
  canGrant,
  onSet,
}: {
  group: PermissionGroup;
  /** Search results are always shown expanded. */
  forceOpen: boolean;
  selected: ReadonlySet<Permission>;
  canGrant: (permission: Permission) => boolean;
  onSet: (keys: readonly Permission[], on: boolean) => void;
}) {
  // Counts and "Pilih semua" always cover the whole category, even while searching.
  const full = PERMISSION_GROUPS.find((g) => g.category === group.category) ?? group;
  const onCount = full.keys.filter((k) => selected.has(k)).length;
  const all = onCount === full.keys.length;
  const sensitiveOn = full.keys.some((k) => selected.has(k) && PERMISSION_BY_KEY.get(k)?.sensitive);
  const [expanded, setExpanded] = useState(false);
  const open = expanded || forceOpen;
  const panelId = `perm-${group.category.replace(/\W+/g, '-').toLowerCase()}`;

  return (
    <Card className="overflow-hidden">
      <div
        className={cn(
          'flex flex-wrap items-center gap-x-4 gap-y-2 px-5 py-3',
          open && 'border-b border-slate-100',
        )}
      >
        <button
          type="button"
          onClick={() => setExpanded((value) => !value)}
          aria-expanded={open}
          aria-controls={panelId}
          className="flex min-w-0 flex-1 flex-wrap items-center gap-2 py-1 text-left"
        >
          <Icon
            name={open ? 'chevronUp' : 'chevronDown'}
            className="size-4 shrink-0 text-slate-400"
          />
          <h3 className="font-semibold text-slate-900">{group.category}</h3>
          <Badge>
            {onCount === 0 ? 'Tidak ada akses' : `${onCount} dari ${full.keys.length} akses`}
          </Badge>
          {sensitiveOn && <Badge color="red">Ada akses sensitif</Badge>}
        </button>
        {full.keys.length > 1 && (
          <Button variant="secondary" size="sm" onClick={() => onSet(full.keys, !all)}>
            {all ? 'Kosongkan' : 'Pilih semua'}
          </Button>
        )}
      </div>
      <div id={panelId} hidden={!open}>
        {group.sections.map((section) => (
          <div key={section.title || group.category} className="px-5 pb-1">
            {section.title && (
              <p className="pt-3 text-xs font-semibold tracking-wide text-slate-500 uppercase">
                {section.title}
              </p>
            )}
            <ul className="divide-y divide-slate-100">
              {section.items.map((definition) => {
                const grantable = canGrant(definition.key);
                const dependents = dependentsOf(definition.key, selected);
                const locked = dependents.length > 0;
                const menus = menusFor(definition.key);
                return (
                  <li key={definition.key}>
                    <label
                      className={cn(
                        'flex items-start gap-3 py-3',
                        grantable && !locked ? 'cursor-pointer' : 'cursor-not-allowed',
                        !grantable && 'opacity-50',
                      )}
                      title={
                        grantable
                          ? undefined
                          : 'Anda tidak memiliki hak akses ini, sehingga tidak dapat memberikannya.'
                      }
                    >
                      <input
                        type="checkbox"
                        className="mt-0.5 size-4 shrink-0 rounded border-slate-300 accent-primary-600"
                        checked={selected.has(definition.key)}
                        disabled={!grantable || locked}
                        onChange={(event) => onSet([definition.key], event.target.checked)}
                      />
                      <span className="min-w-0 space-y-0.5">
                        <span className="flex flex-wrap items-center gap-2">
                          <span className="text-sm font-medium text-slate-900">
                            {definition.label}
                          </span>
                          {definition.sensitive && <Badge color="red">Sensitif</Badge>}
                          {definition.usesAi && <Badge color="amber">Pakai kuota AI</Badge>}
                        </span>
                        <span className="block text-xs text-slate-500">
                          {definition.description}
                        </span>
                        {menus.length > 0 && (
                          <span className="block text-xs text-slate-600">
                            Membuka menu: {menus.join(', ')}
                          </span>
                        )}
                        {locked && (
                          <span className="block text-xs text-primary-700">
                            Wajib aktif karena {dependents.map((d) => `“${d.label}”`).join(', ')}{' '}
                            dicentang.
                          </span>
                        )}
                      </span>
                    </label>
                  </li>
                );
              })}
            </ul>
          </div>
        ))}
      </div>
    </Card>
  );
}
