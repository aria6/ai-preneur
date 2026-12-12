import { PERMISSIONS, type RoleDto } from '@ai-preneur/shared';
import { useCallback, useEffect, useState } from 'react';
import { useLocation, useNavigate } from 'react-router';

import { Button } from '../../components/ui/Button';
import { Alert, Badge, Card, EmptyState, PageHeader } from '../../components/ui/feedback';
import { Icon } from '../../components/ui/Icon';
import { ConfirmDialog } from '../../components/ui/Modal';
import { Spinner } from '../../components/ui/Spinner';
import { useAuth } from '../../hooks/use-auth';
import { canActOnRole } from '../../lib/access';
import { errorMessage } from '../../lib/errors';
import * as rolesService from '../../services/roles.service';

export function RolesPage() {
  const { user: me, can } = useAuth();
  const canManage = can(PERMISSIONS.ROLES_MANAGE);
  const navigate = useNavigate();
  const location = useLocation();

  const [roles, setRoles] = useState<RoleDto[] | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [query, setQuery] = useState('');
  const [notice, setNotice] = useState<string | null>(
    () => (location.state as { notice?: string } | null)?.notice ?? null,
  );
  const [reloadKey, setReloadKey] = useState(0);
  const reload = useCallback(() => setReloadKey((k) => k + 1), []);

  const [deleteTarget, setDeleteTarget] = useState<RoleDto | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    rolesService
      .listRoles(controller.signal)
      .then((loaded) => {
        setRoles(loaded);
        setLoadError(null);
      })
      .catch((error: unknown) => {
        if (!controller.signal.aborted) setLoadError(errorMessage(error));
      });
    return () => controller.abort();
  }, [reloadKey]);

  /** Matches the API rules: not system roles, not your own role, not more powerful roles. */
  const editable = (role: RoleDto) =>
    canManage && me !== null && !role.isSystem && role.id !== me.role.id && canActOnRole(me, role);

  const search = query.trim().toLowerCase();
  const visibleRoles = (roles ?? []).filter(
    (role) =>
      !search ||
      role.name.toLowerCase().includes(search) ||
      (role.description ?? '').toLowerCase().includes(search),
  );

  const confirmDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    setDeleteError(null);
    try {
      await rolesService.deleteRole(deleteTarget.id);
      setNotice(`Role ${deleteTarget.name} dihapus.`);
      setDeleteTarget(null);
      reload();
    } catch (error) {
      setDeleteError(errorMessage(error));
    } finally {
      setDeleting(false);
    }
  };

  return (
    <>
      <PageHeader
        title="Role & Akses"
        description="Setiap pengguna memiliki satu role. Hak akses role menentukan fitur yang bisa digunakan."
        actions={
          <>
            <div className="relative w-full sm:w-64">
              <Icon
                name="search"
                className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-slate-400"
              />
              <input
                type="search"
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                placeholder="Cari nama role…"
                aria-label="Cari role"
                maxLength={100}
                className="block h-10 w-full rounded-lg border border-slate-300 bg-white pr-3 pl-9 text-sm shadow-xs placeholder:text-slate-400 focus:border-primary-500 focus:outline-2 focus:outline-primary-100"
              />
            </div>
            {canManage && (
              <Button onClick={() => void navigate('/roles/new')}>
                <Icon name="plus" className="size-4" /> Tambah role
              </Button>
            )}
          </>
        }
      />

      {notice && (
        <Alert variant="success" className="mb-4">
          {notice}
        </Alert>
      )}

      {loadError ? (
        <Alert>{loadError}</Alert>
      ) : roles === null ? (
        <div className="flex justify-center py-16 text-slate-400">
          <Spinner className="size-7" />
        </div>
      ) : visibleRoles.length === 0 ? (
        <EmptyState
          icon="roles"
          title={search ? 'Tidak ada hasil' : 'Belum ada role'}
          description={search ? `Tidak ada role yang cocok dengan “${query.trim()}”.` : undefined}
        />
      ) : (
        <Card className="overflow-hidden">
          <div className="overflow-x-auto">
            <table className="min-w-full divide-y divide-slate-200 text-sm">
              <thead className="bg-slate-50 text-left text-xs font-semibold tracking-wide text-slate-500 uppercase">
                <tr>
                  <th scope="col" className="px-4 py-3">
                    Role
                  </th>
                  <th scope="col" className="px-4 py-3 text-right">
                    Pengguna
                  </th>
                  <th scope="col" className="px-4 py-3 text-right">
                    <span className="sr-only">Aksi</span>
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {visibleRoles.map((role) => (
                  <tr key={role.id} className="hover:bg-slate-50">
                    <td className="px-4 py-3">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-medium text-slate-900">{role.name}</span>
                        {role.isSystem && <Badge color="violet">Sistem</Badge>}
                        {me?.role.id === role.id && (
                          <span className="text-xs font-normal text-slate-400">(Role Anda)</span>
                        )}
                      </div>
                      {role.description && (
                        <p className="text-xs text-slate-500">{role.description}</p>
                      )}
                    </td>
                    <td className="px-4 py-3 text-right text-slate-700 tabular-nums">
                      {role.userCount}
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex justify-end gap-1">
                        {editable(role) && (
                          <>
                            <Button
                              variant="ghost"
                              size="icon"
                              title="Ubah"
                              aria-label={`Ubah role ${role.name}`}
                              onClick={() => void navigate(`/roles/${role.id}/edit`)}
                            >
                              <Icon name="edit" className="size-4" />
                            </Button>
                            <Button
                              variant="dangerGhost"
                              size="icon"
                              title="Hapus"
                              aria-label={`Hapus role ${role.name}`}
                              onClick={() => {
                                setDeleteError(null);
                                setDeleteTarget(role);
                              }}
                            >
                              <Icon name="trash" className="size-4" />
                            </Button>
                          </>
                        )}
                        {role.isSystem && (
                          <span
                            title="Role sistem tidak dapat diubah atau dihapus"
                            aria-label="Terkunci"
                            className="inline-flex size-8 items-center justify-center text-slate-400"
                          >
                            <Icon name="lock" className="size-4" />
                          </span>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="border-t border-slate-200 px-4 py-3 text-sm text-slate-500">
            {visibleRoles.length} dari {roles.length} role
          </div>
        </Card>
      )}

      <ConfirmDialog
        open={deleteTarget !== null}
        title="Hapus role?"
        message={
          deleteTarget && deleteTarget.userCount > 0 ? (
            <>
              Role <strong>{deleteTarget.name}</strong> masih dipakai oleh {deleteTarget.userCount}{' '}
              pengguna. Pindahkan mereka ke role lain sebelum menghapus.
            </>
          ) : (
            <>
              Role <strong>{deleteTarget?.name}</strong> akan dihapus permanen.
            </>
          )
        }
        loading={deleting}
        error={deleteError}
        onConfirm={confirmDelete}
        onClose={() => setDeleteTarget(null)}
      />
    </>
  );
}
