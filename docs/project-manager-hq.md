# Project Manager HQ

Menindaklanjuti ide (dari Bank Idea) atau goal apa pun sampai ada **output yang jelas**. AI menyusun
setiap langkah, owner mengonfirmasi setiap langkah.

- Menu: **Project Manager HQ** → `/pm-hq/projects`, `/pm-hq/projects/baru`, `/pm-hq/projects/:id`,
  **Inbox Keputusan** `/pm-hq/inbox` (badge jumlah di sidebar)
- Backend: `apps/api/src/modules/project-manager/` · API: `/api/pm-hq`
- Tabel: `pm_projects`, `pm_documents`, `pm_mandates`, `pm_tasks`, `pm_decisions`, `pm_ai_jobs`
  (`packages/database/src/schema/project-manager.schema.ts`)
- Kontrak: `packages/shared/src/schemas/project-manager.ts` · Permission: `pm_hq.view`, `pm_hq.manage`

## Alur

1. **Input owner**: **Perintah** bebas (opsional) → tombol **Generate goal & objektif** mengisi judul,
   goal, objektif, durasi (+ catatan AI) yang bisa diedit; atau isi goal langsung. Perintah asli disimpan
   (`pm_projects.command`) dan ikut dibaca AI di semua langkah. Bisa dari tombol **Tindak lanjuti ke PM HQ**
   di detail ide Bank Idea (data ide disalin sebagai snapshot, ide ditandai “Dieksekusi”) atau langsung dari
   menu PM HQ (tanpa ide).
2. **Charter** (AI, boleh web search singkat): hipotesis (hanya untuk goal validasi), lingkup, bentuk output,
   durasi, ukuran sukses (angka hanya jika goal terukur), asumsi. → ✅ owner: Setujui / Edit lalu setujui /
   Minta revisi AI.
3. **Rencana delegasi** (AI, tanpa tool): departemen yang disarankan + alasan, pembagian task (HQ / manual
   owner / departemen, dengan ketergantungan T1→T2), draf mandat per departemen. → ✅ owner (satu layar).
   Saat disetujui: mandat dikirim (`pm_mandates`), task dibuat, task HQ yang siap langsung antre.
4. **Eksekusi**
   - Task **HQ**: riset/analisis AI dengan web search → laporan Markdown + sumber → ✅ owner: Terima / Minta
     revisi (versi lama tetap di `pm_tasks.results`). Task yang bergantung baru jalan setelah semua
     prasyaratnya selesai/dibatalkan.
   - Task **manual**: owner menandai selesai + catatan (catatan ikut dibaca AI).
   - Task **departemen**: “Menunggu departemen”. Mandat Social Media dijalankan oleh **Social Media
     Manager AIgent** (lihat di bawah); departemen lain belum tersedia.
5. **Laporan akhir** (AI, tanpa tool) dipicu owner saat kerja dirasa cukup (tidak bisa selama ada task yang
   dikerjakan AI atau menunggu review): jawaban atas goal, verdict Go/Pivot/Kill (hanya goal validasi),
   penilaian ukuran sukses, temuan, langkah berikutnya. → ✅ owner: Setujui (project selesai) / Minta revisi /
   Kembali ke eksekusi.

Status project: `charter_drafting → charter_review → delegation_drafting → delegation_review → running →
report_drafting → report_review → completed`, plus `cancelled`. Arsip & hapus permanen hanya untuk project
yang selesai/dibatalkan. Langkah AI yang gagal bisa “Coba lagi”.

## Social Media Manager AIgent (Fase 2)

Departemen media sosial PM HQ. Menu: **Social Media AIgency → Social Media Manager AIgent**
(`/social/manager`, detail `/social/manager/:projectId` — satu mandat sosmed per project).
Backend: `apps/api/src/modules/project-manager/social/` · API: `/api/pm-hq/social` · Kontrak:
`packages/shared/src/schemas/pm-social.ts` · Tabel: `pm_sm_campaigns`, `pm_sm_contents`.

1. **Mulai campaign** (owner): bahasa konten (Indonesia/Inggris), hari pertama (paling cepat besok,
   saran ±1 minggu), dan **akun Instagram opsional** (dari Akun Sosial Media; bisa ditambah langsung di
   situ). Akun yang dipilih direservasi (`sm_account_holds`): satu akun hanya untuk satu campaign/jadwal
   Publisher aktif. Mandat → `in_progress`.
   Campaign baru bisa dimulai setelah **tugas project yang menjadi syarat** task departemen (dependsOn di
   luar mandat) selesai/dibatalkan; halaman Manager menampilkan daftar tunggunya.
2. **Riset + Strategi & Kalender** (AI, job `sm_strategy`, web search, membaca ±12 postingan terbaru akun
   langsung dari Instagram bila akun sudah dipilih; hasil tugas syarat — catatan owner & hasil riset HQ —
   diberikan sebagai `<masukan>` yang menjadi pegangan utama): arah, target penonton, temuan riset, pilar, ritme, ukuran sukses, dan kalender
   lengkap (topik setiap konten: hari, jam WIB, pilar, gaya video `poin`/`daftar`/`kutipan`, brief untuk
   Creator). Disimpan sebagai `pm_documents` kind `sm_strategy` → Inbox (`sm_strategy_review`).
3. ✅ **Approval awal** owner: Setujui / Ubah lalu setujui (hanya teks owner, jadwal, pilar, gaya video;
   konten yang diubah/ditambah ditandai `owner_edited` — topik owner jadi pegangan utama Creator) / Minta
   revisi. Saat disetujui: `pm_sm_contents` dibuat (jadwal dihitung dari hari pertama, WIB); konten yang
   jadwalnya < 1 jam lagi ditolak. Campaign → `running`, atau **`waiting_account`** bila akun belum
   dipilih: produksi menunggu; saat akun dipasang owner bisa memilih hari pertama baru dan seluruh
   kalender ikut bergeser. Akun juga bisa dipilih/diganti kapan saja selama campaign aktif.
4. Batalkan campaign (atau batalkan/hapus project) → akun dilepas, mandat kembali `awaiting_department`.

Berikutnya (fase 2A): template video + render worker + TTS, produksi mingguan oleh Creator, review sebelum
tayang (pengingat H-3, batas 30 menit), Publisher, evaluasi mingguan, laporan ke HQ, Sistem → Penyimpanan
Aset. Fase 2B: Admin Sosmed.

Project dari Bank Idea: semua prompt AI PM HQ (charter, delegasi, task, laporan, strategi Manager) menerima
`<bank_idea>` — isi ide + hasil riset Bank Idea terakhir (kesimpulan, target market, kompetitor, alasan per
kriteria) lewat `BankIdeaLookup.brief`, supaya owner tidak diminta menjelaskan ulang. Pembagian riset: Bank
Idea = kelayakan ide; HQ = riset bisnis di luar departemen + kesimpulan; departemen Social Media = semua
riset konten (termasuk patokan angka akun). Akun Instagram bukan syarat campaign (task "buat akun" paralel).

Rencana Delegasi HQ mengetahui kemampuan Social Media Manager (`DEPARTMENT_CAPABILITIES` di
`ai/prompts.ts`): HQ tidak membuat task hq/owner yang menduplikasinya (riset topik, persetujuan topik,
tangkapan layar insight) dan hanya menyiapkan masukan yang dibutuhkan departemen sebagai task sebelumnya.
Perbarui daftar itu setiap kali kemampuan departemen bertambah.

## Bahasa: untuk owner vs untuk AI

Sistem boleh saling berkomunikasi dengan bahasa teknis, tapi semua yang dibaca owner ditulis seperti rekan
kerja menjelaskan (aturan `HUMAN_STYLE` di `ai/prompts.ts`: tanpa istilah abstrak, istilah dijelaskan, angka
diberi konteks). Karena itu setiap task punya dua jenis teks:

- Untuk owner: `summary` (apa yang dikerjakan), `why` (kenapa perlu), `outcome` (hasilnya nanti),
  `ownerSteps` (langkah konkret, khusus task manual).
- Untuk AI pelaksana: `description` — instruksi teknis, tampil hanya lewat “Lihat instruksi untuk AI”.

Mandat juga: `summary` untuk owner, `scope` untuk AI departemen.

Owner hanya mengedit teks untuk owner (form edit ringkas: task/mandat tertutup, klik “Ubah”). Setelah
disetujui, item yang diubah/ditambah ditandai `instruction_stale` dan job AI `sync` menulis ulang
instruksinya (versi owner = sumber kebenaran, detail teknis lama yang tidak bertentangan dipertahankan).
Task HQ yang ditandai menunggu sampai sinkron selesai; gagal → “Coba lagi”. Rencana lama (tanpa teks owner) tetap
menampilkan instruksinya apa adanya.

## Inbox Keputusan

Setiap hasil AI yang butuh konfirmasi membuat satu baris `pm_decisions` (`charter_review`,
`delegation_review`, `task_review`, `report_review`). Baris ditutup saat owner menyetujui, meminta revisi,
atau project dibatalkan/selesai. Link dari Inbox membuka modal yang tepat di detail project (`?buka=`).

## AI & worker

- Mesin: Claude Code CLI yang sama dengan Bank Idea (`BANK_IDEA_CLAUDE_BIN`, `BANK_IDEA_CLAUDE_MODEL`),
  runner di `apps/api/src/core/ai/`. Folder kerja kosong `$TMPDIR/ai-preneur-pm-hq`.
- **Satu slot AI untuk seluruh platform** (`core/ai/ai-slot.ts`): worker Bank Idea dan PM HQ tidak pernah
  menjalankan AI bersamaan (kuota Claude yang sama). Worker yang mendapati slot terpakai mencoba lagi di
  poll berikutnya.
- **Generate dari perintah** (`pm.drafts.ts`): antrean di memori (`POST/GET/DELETE /api/pm-hq/drafts`),
  tanpa tool, ±10–30 dtk. Saat slot AI terpakai, form menampilkan “Antre — AI sedang dipakai untuk …”.
  Draf dapat prioritas: worker latar tidak mengambil slot selama ada draf menunggu. Restart server = generate
  ulang.
- `pm.worker.ts`: polling PostgreSQL, 1 job berjalan, heartbeat 30 dtk, job tanpa heartbeat >3 mnt di-antre
  ulang (gagal setelah 2×), shutdown rapi → job kembali ke antrean. Output JSON divalidasi; jika rusak ada
  1× perbaikan murah tanpa tool.
- Env: `PM_HQ_WORKER_ENABLED` (default true), `PM_HQ_WORKER_INTERVAL_SECONDS` (10),
  `PM_HQ_TASK_TIMEOUT_MINUTES` (15).

## Setup

`pnpm db:migrate` (migrasi `0013`–`0018`) lalu `pnpm db:seed` (sinkron 2 permission baru; Super Admin otomatis
mendapatkannya).
