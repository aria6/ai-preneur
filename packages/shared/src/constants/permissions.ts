/**
 * Permission catalog — the single source of truth for what a role can grant.
 *
 * Permissions are defined in code (features are code), synced into the
 * `permissions` table by the seed script, and assigned to roles at runtime.
 * To add a feature permission: add it here, re-run `pnpm db:seed`, then guard
 * the API route with `requirePermission(...)` and the page with `<RequirePermission>`.
 */
export const PERMISSIONS = {
  DASHBOARD_VIEW: 'dashboard.view',
  USERS_VIEW: 'users.view',
  USERS_CREATE: 'users.create',
  USERS_UPDATE: 'users.update',
  USERS_DELETE: 'users.delete',
  ROLES_VIEW: 'roles.view',
  ROLES_MANAGE: 'roles.manage',
  SOCIAL_PUBLISHER_VIEW: 'social.publisher.view',
  SOCIAL_PUBLISHER_MANAGE: 'social.publisher.manage',
  SOCIAL_SETTINGS_MANAGE: 'social.settings.manage',
  SOCIAL_PERFORMANCE_VIEW: 'social.performance.view',
  SOCIAL_ANALYSIS_VIEW: 'social.analysis.view',
  SOCIAL_ANALYSIS_COLLECT: 'social.analysis.collect',
  BANK_IDEA_VIEW: 'bank_idea.view',
  BANK_IDEA_MANAGE: 'bank_idea.manage',
  BANK_IDEA_RESEARCH: 'bank_idea.research',
  PM_HQ_VIEW: 'pm_hq.view',
  PM_HQ_MANAGE: 'pm_hq.manage',
  SYSTEM_STORAGE_MANAGE: 'system.storage.manage',
} as const;

export type Permission = (typeof PERMISSIONS)[keyof typeof PERMISSIONS];

export interface PermissionDefinition {
  key: Permission;
  /** UI grouping, e.g. "Pengguna". */
  category: string;
  label: string;
  description: string;
}

export const PERMISSION_DEFINITIONS: readonly PermissionDefinition[] = [
  {
    key: PERMISSIONS.DASHBOARD_VIEW,
    category: 'Dashboard',
    label: 'Lihat dashboard',
    description: 'Mengakses halaman dashboard.',
  },
  {
    key: PERMISSIONS.USERS_VIEW,
    category: 'Pengguna',
    label: 'Lihat pengguna',
    description: 'Melihat daftar dan detail pengguna.',
  },
  {
    key: PERMISSIONS.USERS_CREATE,
    category: 'Pengguna',
    label: 'Tambah pengguna',
    description: 'Membuat akun pengguna baru.',
  },
  {
    key: PERMISSIONS.USERS_UPDATE,
    category: 'Pengguna',
    label: 'Ubah pengguna',
    description: 'Mengubah nama, role, status, dan mereset password pengguna.',
  },
  {
    key: PERMISSIONS.USERS_DELETE,
    category: 'Pengguna',
    label: 'Hapus pengguna',
    description: 'Menghapus akun pengguna secara permanen.',
  },
  {
    key: PERMISSIONS.ROLES_VIEW,
    category: 'Role & Akses',
    label: 'Lihat role',
    description: 'Melihat daftar role beserta hak aksesnya.',
  },
  {
    key: PERMISSIONS.ROLES_MANAGE,
    category: 'Role & Akses',
    label: 'Kelola role',
    description: 'Membuat, mengubah, dan menghapus role serta hak aksesnya.',
  },
  {
    key: PERMISSIONS.SOCIAL_PUBLISHER_VIEW,
    category: 'Social Media AIgency',
    label: 'Lihat Publisher AIgent',
    description: 'Melihat batch publikasi, antrean konten, dan status unggahan.',
  },
  {
    key: PERMISSIONS.SOCIAL_PUBLISHER_MANAGE,
    category: 'Social Media AIgency',
    label: 'Kelola Publisher AIgent',
    description:
      'Membuat batch, mengatur antrean dan jadwal, menghubungkan akun, dan mengonfirmasi jadwal.',
  },
  {
    key: PERMISSIONS.SOCIAL_SETTINGS_MANAGE,
    category: 'Social Media AIgency',
    label: 'Kelola pengaturan Social Media AIgency',
    description: 'Mengubah batas waktu kunci edit dan jeda minimal konfirmasi jadwal.',
  },
  {
    key: PERMISSIONS.SOCIAL_PERFORMANCE_VIEW,
    category: 'Social Media AIgency',
    label: 'Lihat Performance AIgent',
    description:
      'Melihat data performa akun dan postingan media sosial yang terhubung ke tiap ide.',
  },
  {
    key: PERMISSIONS.SOCIAL_ANALYSIS_VIEW,
    category: 'Social Media AIgency',
    label: 'Lihat Analysis Engine',
    description:
      'Melihat komentar dan DM yang sudah dikumpulkan Data Collection AIgent beserta riwayat pengambilannya.',
  },
  {
    key: PERMISSIONS.SOCIAL_ANALYSIS_COLLECT,
    category: 'Social Media AIgency',
    label: 'Ambil data Analysis Engine',
    description: 'Menjalankan "Ambil data" dan "Perbarui data" (komentar dan DM) untuk tiap ide.',
  },
  {
    key: PERMISSIONS.BANK_IDEA_VIEW,
    category: 'Bank Idea',
    label: 'Lihat Bank Idea',
    description: 'Melihat daftar ide, hasil riset, skor, dan riwayatnya.',
  },
  {
    key: PERMISSIONS.BANK_IDEA_MANAGE,
    category: 'Bank Idea',
    label: 'Kelola Bank Idea',
    description: 'Menambah, mengubah, mengarsipkan, dan menghapus permanen ide.',
  },
  {
    key: PERMISSIONS.BANK_IDEA_RESEARCH,
    category: 'Bank Idea',
    label: 'Riset ide dengan AI',
    description:
      'Merapikan ide mentah dan menjalankan riset AI (memakai kuota Claude yang terhubung di server).',
  },
  {
    key: PERMISSIONS.PM_HQ_VIEW,
    category: 'Project Manager HQ',
    label: 'Lihat Project Manager HQ',
    description: 'Melihat project, charter, rencana delegasi, task, laporan, dan Inbox Keputusan.',
  },
  {
    key: PERMISSIONS.PM_HQ_MANAGE,
    category: 'Project Manager HQ',
    label: 'Kelola Project Manager HQ',
    description:
      'Membuat project, menyetujui/merevisi charter, rencana delegasi, hasil task, dan laporan akhir (menjalankan AI dengan kuota Claude di server).',
  },
  {
    key: PERMISSIONS.SYSTEM_STORAGE_MANAGE,
    category: 'Sistem',
    label: 'Kelola penyimpanan aset',
    description:
      'Melihat pemakaian disk oleh video campaign, mengatur berapa lama video disimpan setelah tayang, dan menghapus berkas lama.',
  },
];

export const ALL_PERMISSIONS: readonly Permission[] = PERMISSION_DEFINITIONS.map((p) => p.key);

const PERMISSION_SET: ReadonlySet<string> = new Set(ALL_PERMISSIONS);

export function isPermission(value: string): value is Permission {
  return PERMISSION_SET.has(value);
}
