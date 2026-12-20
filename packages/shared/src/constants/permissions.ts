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
  SOCIAL_MANAGER_VIEW: 'social.manager.view',
  SOCIAL_MANAGER_MANAGE: 'social.manager.manage',
  SOCIAL_PUBLISHER_VIEW: 'social.publisher.view',
  SOCIAL_PUBLISHER_MANAGE: 'social.publisher.manage',
  SOCIAL_SETTINGS_MANAGE: 'social.settings.manage',
  SOCIAL_PERFORMANCE_VIEW: 'social.performance.view',
  SOCIAL_ANALYSIS_VIEW: 'social.analysis.view',
  SOCIAL_ANALYSIS_COLLECT: 'social.analysis.collect',
  SOCIAL_ADMIN_VIEW: 'social.admin.view',
  SOCIAL_ADMIN_MANAGE: 'social.admin.manage',
  BANK_IDEA_VIEW: 'bank_idea.view',
  BANK_IDEA_MANAGE: 'bank_idea.manage',
  BANK_IDEA_RESEARCH: 'bank_idea.research',
  PM_HQ_VIEW: 'pm_hq.view',
  PM_HQ_MANAGE: 'pm_hq.manage',
  BD_MANAGER_VIEW: 'bd.manager.view',
  BD_MANAGER_MANAGE: 'bd.manager.manage',
  SYSTEM_STORAGE_MANAGE: 'system.storage.manage',
  SYSTEM_BACKUP_MANAGE: 'system.backup.manage',
} as const;

export type Permission = (typeof PERMISSIONS)[keyof typeof PERMISSIONS];

export interface PermissionDefinition {
  key: Permission;
  /** UI grouping, e.g. "Sistem". Categories follow the sidebar order. */
  category: string;
  /** Optional sub-heading inside a category, e.g. "Pengguna" under "Sistem". */
  section?: string;
  label: string;
  description: string;
  /**
   * Permission that must be held together with this one (usually the matching "view").
   * Granting this one grants it too; the role editor keeps it checked.
   */
  requires?: Permission;
  /** Risky: deletes data, changes access or global settings. Highlighted in the role editor. */
  sensitive?: boolean;
  /** Runs AI with the server's Claude quota. */
  usesAi?: boolean;
}

export const PERMISSION_DEFINITIONS: readonly PermissionDefinition[] = [
  // Order = sidebar order; the role editor groups by category, then section.
  {
    key: PERMISSIONS.DASHBOARD_VIEW,
    category: 'Dashboard',
    label: 'Lihat dashboard',
    description: 'Mengakses halaman dashboard.',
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
    requires: PERMISSIONS.BANK_IDEA_VIEW,
    sensitive: true,
  },
  {
    key: PERMISSIONS.BANK_IDEA_RESEARCH,
    category: 'Bank Idea',
    label: 'Riset ide dengan AI',
    description:
      'Merapikan ide mentah dan menjalankan riset AI (memakai kuota Claude yang terhubung di server).',
    requires: PERMISSIONS.BANK_IDEA_VIEW,
    usesAi: true,
  },
  {
    key: PERMISSIONS.PM_HQ_VIEW,
    category: 'Project Manager HQ',
    label: 'Lihat Project Manager HQ',
    description: 'Melihat project, charter, rencana delegasi, tugas, laporan, dan Inbox Keputusan.',
  },
  {
    key: PERMISSIONS.PM_HQ_MANAGE,
    category: 'Project Manager HQ',
    label: 'Kelola Project Manager HQ',
    description:
      'Membuat project, menyetujui/merevisi charter, rencana delegasi, hasil tugas, dan laporan akhir (menjalankan AI dengan kuota Claude di server).',
    requires: PERMISSIONS.PM_HQ_VIEW,
    usesAi: true,
  },
  {
    key: PERMISSIONS.SOCIAL_MANAGER_VIEW,
    category: 'Social Media AIgency',
    section: 'Social Media Manager',
    label: 'Lihat Social Media Manager AIgent',
    description: 'Melihat campaign, strategi, kalender konten, video, dan hasil review.',
  },
  {
    key: PERMISSIONS.SOCIAL_MANAGER_MANAGE,
    category: 'Social Media AIgency',
    section: 'Social Media Manager',
    label: 'Kelola Social Media Manager AIgent',
    description:
      'Menyetujui strategi dan kalender, mereview konten, membuat video, dan menghubungkan akun campaign (menjalankan AI dengan kuota Claude di server).',
    requires: PERMISSIONS.SOCIAL_MANAGER_VIEW,
    usesAi: true,
  },
  {
    key: PERMISSIONS.SOCIAL_PUBLISHER_VIEW,
    category: 'Social Media AIgency',
    section: 'Publisher & Akun',
    label: 'Lihat Publisher AIgent',
    description: 'Melihat batch publikasi, antrean konten, dan status unggahan.',
  },
  {
    key: PERMISSIONS.SOCIAL_PUBLISHER_MANAGE,
    category: 'Social Media AIgency',
    section: 'Publisher & Akun',
    label: 'Kelola Publisher AIgent',
    description:
      'Membuat batch, mengatur antrean dan jadwal, menghubungkan akun, dan mengonfirmasi jadwal.',
    requires: PERMISSIONS.SOCIAL_PUBLISHER_VIEW,
  },
  {
    key: PERMISSIONS.SOCIAL_PERFORMANCE_VIEW,
    category: 'Social Media AIgency',
    section: 'Performance',
    label: 'Lihat Performance AIgent',
    description: 'Melihat data performa akun dan postingan media sosial yang terhubung.',
  },
  {
    key: PERMISSIONS.SOCIAL_ANALYSIS_VIEW,
    category: 'Social Media AIgency',
    section: 'Analysis Engine',
    label: 'Lihat Analysis Engine',
    description:
      'Melihat komentar dan DM yang sudah dikumpulkan Data Collection AIgent beserta riwayat pengambilannya.',
  },
  {
    key: PERMISSIONS.SOCIAL_ANALYSIS_COLLECT,
    category: 'Social Media AIgency',
    section: 'Analysis Engine',
    label: 'Ambil data Analysis Engine',
    description: 'Menjalankan "Ambil data" dan "Perbarui data" (komentar dan DM).',
    requires: PERMISSIONS.SOCIAL_ANALYSIS_VIEW,
  },
  {
    key: PERMISSIONS.SOCIAL_ADMIN_VIEW,
    category: 'Social Media AIgency',
    section: 'Admin Sosmed',
    label: 'Lihat Admin Sosmed AIgent',
    description: 'Melihat kotak masuk komentar dan DM, draf balasan AI, dan Catatan Akun.',
  },
  {
    key: PERMISSIONS.SOCIAL_ADMIN_MANAGE,
    category: 'Social Media AIgency',
    section: 'Admin Sosmed',
    label: 'Kelola Admin Sosmed AIgent',
    description:
      'Menyalakan Admin Sosmed per akun, mengubah Catatan Akun, dan menyetujui balasan yang dikirim atas nama akun (menjalankan AI dengan kuota Claude di server).',
    requires: PERMISSIONS.SOCIAL_ADMIN_VIEW,
    sensitive: true,
    usesAi: true,
  },
  {
    key: PERMISSIONS.SOCIAL_SETTINGS_MANAGE,
    category: 'Social Media AIgency',
    section: 'Peralatan',
    label: 'Kelola pengaturan Social Media AIgency',
    description:
      'Mengubah batas waktu kunci edit, jeda minimal konfirmasi jadwal, serta interval tarikan dan jeda kirim Admin Sosmed.',
    sensitive: true,
  },
  {
    key: PERMISSIONS.SYSTEM_STORAGE_MANAGE,
    category: 'Social Media AIgency',
    section: 'Peralatan',
    label: 'Kelola penyimpanan aset',
    description:
      'Melihat pemakaian disk oleh video campaign, mengatur berapa lama video disimpan setelah tayang, menghapus berkas lama, dan mengelola Pustaka Ilustrasi (gambar ulang, ubah nama, hapus).',
    sensitive: true,
  },
  {
    key: PERMISSIONS.BD_MANAGER_VIEW,
    category: 'Business Development AIgency',
    section: 'BD Manager',
    label: 'Lihat BD Manager AIgent',
    description:
      'Melihat business case: model bisnis, kebutuhan modal, harga, proyeksi, dan kesimpulan.',
  },
  {
    key: PERMISSIONS.BD_MANAGER_MANAGE,
    category: 'Business Development AIgency',
    section: 'BD Manager',
    label: 'Kelola BD Manager AIgent',
    description:
      'Menyetujui/merevisi tiap tahap business case, mengubah asumsi angka, dan mengatur Kriteria Proyeksi (menjalankan AI dengan kuota Claude di server).',
    requires: PERMISSIONS.BD_MANAGER_VIEW,
    usesAi: true,
  },
  {
    key: PERMISSIONS.USERS_VIEW,
    category: 'Sistem',
    section: 'Pengguna',
    label: 'Lihat pengguna',
    description: 'Melihat daftar dan detail pengguna.',
  },
  {
    key: PERMISSIONS.USERS_CREATE,
    category: 'Sistem',
    section: 'Pengguna',
    label: 'Tambah pengguna',
    description: 'Membuat akun pengguna baru.',
    requires: PERMISSIONS.USERS_VIEW,
  },
  {
    key: PERMISSIONS.USERS_UPDATE,
    category: 'Sistem',
    section: 'Pengguna',
    label: 'Ubah pengguna',
    description:
      'Mengubah nama, role, status, dan mereset password pengguna. Role yang bisa diberikan tidak melebihi role sendiri.',
    requires: PERMISSIONS.USERS_VIEW,
    sensitive: true,
  },
  {
    key: PERMISSIONS.USERS_DELETE,
    category: 'Sistem',
    section: 'Pengguna',
    label: 'Hapus pengguna',
    description: 'Menghapus akun pengguna secara permanen.',
    requires: PERMISSIONS.USERS_VIEW,
    sensitive: true,
  },
  {
    key: PERMISSIONS.ROLES_VIEW,
    category: 'Sistem',
    section: 'Role & Akses',
    label: 'Lihat role',
    description: 'Melihat daftar role beserta hak aksesnya.',
  },
  {
    key: PERMISSIONS.ROLES_MANAGE,
    category: 'Sistem',
    section: 'Role & Akses',
    label: 'Kelola role',
    description: 'Membuat, mengubah, dan menghapus role serta hak aksesnya.',
    requires: PERMISSIONS.ROLES_VIEW,
    sensitive: true,
  },
  {
    key: PERMISSIONS.SYSTEM_BACKUP_MANAGE,
    category: 'Sistem',
    section: 'Backup Database',
    label: 'Backup & download database',
    description:
      'Membuat backup seluruh database production dan mengunduhnya. Berkas backup berisi SEMUA data (termasuk token akun sosial media dan hash password), jadi berikan hanya ke pemilik.',
    sensitive: true,
  },
];

export const ALL_PERMISSIONS: readonly Permission[] = PERMISSION_DEFINITIONS.map((p) => p.key);

const PERMISSION_SET: ReadonlySet<string> = new Set(ALL_PERMISSIONS);

export function isPermission(value: string): value is Permission {
  return PERMISSION_SET.has(value);
}

const REQUIRES: ReadonlyMap<Permission, Permission> = new Map(
  PERMISSION_DEFINITIONS.flatMap((p) => (p.requires ? [[p.key, p.requires] as const] : [])),
);

/** Adds every permission the given ones depend on (e.g. "manage" pulls in "view"). */
export function withRequiredPermissions(permissions: Iterable<Permission>): Permission[] {
  const result = new Set<Permission>();
  for (const permission of permissions) {
    let current: Permission | undefined = permission;
    while (current && !result.has(current)) {
      result.add(current);
      current = REQUIRES.get(current);
    }
  }
  return ALL_PERMISSIONS.filter((p) => result.has(p));
}
