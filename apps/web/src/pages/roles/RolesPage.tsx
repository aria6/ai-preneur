import { PERMISSIONS, type RoleDto } from '@ai-preneur/shared';
import { useCallback, useEffect, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router';

import { Button } from '../../components/ui/Button';
import { Alert, Badge, Card, EmptyState, PageHeader } from '../../components/ui/feedback';
import { Icon } from '../../components/ui/Icon';
import { ConfirmDialog } from '../../components/ui/Modal';
import { Spinner } from '../../components/ui/Spinner';
import { useAuth } from '../../hooks/use-auth';
import { canActOnRole } from '../../lib/access';
import { errorMessage } from '../../lib/errors';
import * as rolesService from '../../services/roles.service';
import { PERMISSION_COUNT, PERMISSION_GROUPS } from './permission-groups';

/** "Bank Idea 2/3"-style chips: one per category the role touches. */
function categorySummary(role: RoleDto): { category: string; text: string }[] {
  return PERMISSION_GROUPS.flatMap((group) => {
    const on = group.keys.filter((k) => role.permissions.includes(k)).length;
    return on > 0
      ? [{ category: group.category, text: `${group.category} ${on}/${group.keys.length}` }]
      : [];
  });
}

export function RolesPage() {
  const { user: me, can } = useAuth();
  const canManage = can(PERMISSIONS.ROLES_MANAGE);
  const navigate = useNavigate();
  const location = useLocation();

  const [roles, setRoles] = useState<RoleDto[] | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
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
          canManage && (
            <Button onClick={() => void navigate('/roles/new')}>
              <Icon name="plus" className="size-4" /> Tambah role
            </Button>
          )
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
      ) : roles.length === 0 ? (
        <EmptyState icon="roles" title="Belum ada role" />
      ) : (
        <Card className="overflow-x-auto">
          <table className="w-full min-w-[720px] text-sm">
            <thead>
              <tr className="border-b border-slate-100 text-left text-xs font-semibold tracking-wide text-slate-500 uppercase">
                <th className="px-5 py-3">Role</th>
                <th className="px-5 py-3">Pengguna</th>
                <th className="px-5 py-3">Hak akses</th>
                <th className="px-5 py-3 text-right">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {roles.map((role) => {
                const summary = categorySummary(role);
                return (
                  <tr key={role.id} className="align-top">
                    <td className="px-5 py-4">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-semibold text-slate-900">{role.name}</span>
                        {role.isSystem && <Badge color="violet">Sistem</Badge>}
                        {me?.role.id === role.id && <Badge>Role Anda</Badge>}
                      </div>
                      {role.description && (
                        <p className="mt-1 max-w-md text-xs text-slate-500">{role.description}</p>
                      )}
                    </td>
                    <td className="px-5 py-4 text-slate-700">{role.userCount}</td>
                    <td className="px-5 py-4">
                      {role.isSystem ? (
                        <span className="font-medium text-slate-900">
                          Semua ({PERMISSION_COUNT} dari {PERMISSION_COUNT})
                        </span>
                      ) : (
                        <>
                          <span className="font-medium text-slate-900">
                            {role.permissions.length} dari {PERMISSION_COUNT}
                          </span>
                          {summary.length > 0 && (
                            <div className="mt-1.5 flex flex-wrap gap-1.5">
                              {summary.map((item) => (
                                <Badge key={item.category}>{item.text}</Badge>
                              ))}
                            </div>
                          )}
                        </>
                      )}
                    </td>
                    <td className="px-5 py-4">
                      <div className="flex justify-end gap-1 whitespace-nowrap">
                        {editable(role) && (
                          <Link
                            to={`/roles/${role.id}/edit`}
                            className="inline-flex h-8 items-center gap-1.5 rounded-lg px-3 text-sm font-medium text-primary-700 hover:bg-primary-50"
                          >
                            <Icon name="edit" className="size-4" /> Ubah
                          </Link>
                        )}
                        {canManage && !role.isSystem && (
                          <Link
                            to={`/roles/new?dari=${role.id}`}
                            className="inline-flex h-8 items-center rounded-lg px-3 text-sm text-slate-600 hover:bg-slate-100"
                          >
                            Duplikat
                          </Link>
                        )}
                        {editable(role) && (
                          <Button
                            variant="dangerGhost"
                            size="sm"
                            onClick={() => {
                              setDeleteError(null);
                              setDeleteTarget(role);
                            }}
                          >
                            <Icon name="trash" className="size-4" /> Hapus
                          </Button>
                        )}
                        {!canManage || role.isSystem ? (
                          <span className="py-1.5 text-xs text-slate-400">
                            {role.isSystem ? 'Terkunci' : ''}
                          </span>
                        ) : null}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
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
