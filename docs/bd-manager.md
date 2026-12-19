# BD Manager AIgent (Business Development AIgency)

Departemen Business Development dari Project Manager HQ. Menjawab satu pertanyaan owner: **apakah
proyeksi bisnis ini cukup bagus untuk saya jalankan?** Satu mandat business development = satu
**Business Case**, disusun AI dalam 5 tahap yang di-review owner satu per satu.

- Menu: **Business Development AIgency** → **BD Manager AIgent** (`/bd/manager`, detail
  `/bd/manager/:projectId`) dan **Kriteria Proyeksi** (`/bd/settings`)
- Backend: `apps/api/src/modules/project-manager/bd/` · AI: `ai/bd-prompts.ts` · API: `/api/pm-hq/bd`
- Kontrak: `packages/shared/src/schemas/pm-bd.ts` · Tabel: `pm_bd_cases`, `pm_bd_settings` (migrasi `0034`)
- Permission: `bd.manager.view`, `bd.manager.manage` (migrasi memberikannya ke role yang punya
  `pm_hq.view` / `pm_hq.manage`)

## Alur

1. Owner memberi perintah di PM HQ (mis. "Menarik idenya, coba bawa ke BD buat dianalisa proyeksi
   bisnisnya"). Rencana Delegasi HQ mengenal kemampuan BD (`DEPARTMENT_CAPABILITIES` di
   `ai/prompts.ts`), jadi HQ tidak membuat task riset harga/HPP/proyeksi sendiri.
2. Setelah delegasi disetujui, **business case mulai otomatis** (`startReadyBdCase`, dipanggil dari
   `advanceProject`) begitu tugas yang menjadi syarat task departemen selesai/dibatalkan dan instruksi
   mandat sudah sinkron. Mandat → `in_progress`, job `bd_stage` diantrekan.
3. Tiap tahap: AI menyusun (job `bd_stage`, worker PM HQ, web search kecuali kesimpulan) → keputusan
   `bd_stage_review` di Inbox → owner **Setujui**, **Ubah lalu setujui**, atau **Minta revisi**.
   Disetujui → tahap berikutnya diantrekan.
   1. **Model Bisnis** — value proposition, siapa yang membayar, produk/paket + unit jual, saluran,
      sumber pendapatan, mitra, risiko awal, asumsi.
   2. **Kebutuhan Modal** — item per kelompok (`capex` sekali beli, `monthly` biaya tetap, `launch`
      peluncuran) dengan jumlah & harga versi **Minimal** dan **Ideal**, sumber harga (riset + URL /
      perkiraan AI / input anda), `owned` = sudah dimiliki (tidak dihitung).
   3. **Sistem Harga & Margin** — model & dasar harga + alasan, per produk: rincian HPP, harga
      hemat/standar/premium, tingkat yang dipakai, porsi penjualan, harga kompetitor.
   4. **Proyeksi** — per skenario (pesimis/normal/optimis): terjual bulan pertama, kenaikan % per
      bulan, batas per bulan, alasan; patokan yang dipakai.
   5. **Kesimpulan & Risiko** — Lanjut/Ubah dulu/Stop, alasan, risiko (level, dampak ke proyeksi,
      mitigasi), perubahan (bila "Ubah"), langkah validasi.
4. Kesimpulan disetujui → laporan Markdown (`caseMarkdown`) menjadi hasil task departemen (`done`),
   mandat `completed`, `advanceProject` (task HQ yang menunggu ikut jalan).

## Angka: dihitung kode, bukan AI

`bd/bd.calc.ts` (deterministik): total modal per versi, HPP & margin per tingkat, harga/HPP
rata-rata per unit (tertimbang porsi penjualan), lalu tabel 24 bulan per skenario —
unit = `start × (1+growth)^(bulan−1)` dibatasi `maxUnits`; laba = unit × (harga − HPP) − biaya tetap;
kas kumulatif dimulai dari −(capex + peluncuran). Hasil: bulan mulai untung bulanan, **balik modal**
(kas ≥ 0), **modal kerja** = kerugian operasional terdalam + 1 bulan biaya tetap, total modal, laba
bulan terakhir. Versi modal yang dipakai proyeksi (`capital_version`, default Minimal) bisa diganti.

Setelah tahap disetujui, owner tetap bisa **Ubah angka** (modal, harga, proyeksi) — semua total
langsung dihitung ulang. Bila kesimpulan sudah ada, case ditandai `conclusion_stale` dan muncul tombol
**Perbarui kesimpulan** (AI menulis ulang dengan angka terbaru → review lagi → hasil task mendapat versi baru).

## Kriteria Proyeksi

Satu baris `pm_bd_settings`: balik modal maks skenario normal (default 12 bulan) dan pesimis
(24 bulan), modal maksimal (opsional), target laba bulanan di bulan ke-24 (opsional). Dicek kode
(`criteriaChecks`), diberikan ke AI kesimpulan, dan ditampilkan sebagai Lolos/Tidak lolos.

## Status

`pm_bd_cases.status`: `drafting` (AI) → `review` (owner) → … → `completed`; `cancelled` saat project
dibatalkan (`cancelBdCase`). Kolom tahap yang sedang di-review berisi draf; angka di daftar memakai
tahap yang sudah disetujui saja. Job gagal → "Coba lagi" di halaman detail.

Belum: menu agen terpisah, Validation/Partnership AIgent, mode klien, export PDF.
