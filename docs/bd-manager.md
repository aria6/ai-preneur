# BD Manager AIgent: Cek Proyeksi (Business Development AIgency)

Menjawab satu pertanyaan owner: **apakah bisnis ini layak saya jalankan?** Satu Cek Proyeksi =
satu ide, disusun AI sekali jalan dan di-review owner **sekali di akhir**. Tidak lewat PM HQ.

- Menu: **Business Development AIgency** → **BD Manager AIgent** (`/bd/manager`, detail
  `/bd/manager/:id`) dan **Kriteria Proyeksi** (`/bd/settings`)
- Pintu masuk: tombol **Cek Proyeksi** di detail ide Bank Idea (ide + riset Bank Idea jadi bahan,
  tidak diriset ulang), atau **Cek Proyeksi baru** di BD Manager (judul + cerita ide + catatan)
- Backend: `apps/api/src/modules/business-development/` · API `/api/bd` · kontrak
  `packages/shared/src/schemas/bd.ts` · tabel `bd_cases`, `bd_settings` (migrasi `0034_business_development`)
- Permission: `bd.manager.view`, `bd.manager.manage`
- Worker sendiri memakai slot AI bersama (Claude CLI yang sama dengan Bank Idea; satu job AI
  se-platform). **Nonaktifkan AI** dan **batas waktu draf** diatur di halaman Pengaturan (`bd_settings`),
  bukan `.env`.

## Alur

1. Case dibuat → `queued`. Worker mengambilnya (`running`) dan menjalankan **dua panggilan AI**:
   1. **Draf** (web search, ~10 pencarian): model bisnis (termasuk kegiatan utama, sumber daya
      utama, hubungan dengan pembeli — tampilan **Canvas** 9 kotak BMC), kebutuhan modal versi Minimal & Menengah,
      sistem harga & margin, asumsi penjualan 24 bulan (3 skenario). Disimpan dulu, lalu
   2. **Kesimpulan** (tanpa tool): Lanjut / Layak bersyarat / Stop, alasan, risiko (level, dampak,
      mitigasi), dan langkah validasi berurutan dengan ukuran lolos. Ketidakpastian riset meja
      dijawab lewat langkah validasi, bukan daftar keterbatasan.
2. Status `review`. Owner membaca semua bagian (tab), dan bisa:
   - **Ubah / Ubah angka** (model, modal, harga, proyeksi) → semua total dihitung ulang seketika;
     kesimpulan ditandai usang → **Perbarui kesimpulan** (hanya panggilan kesimpulan, cepat)
   - tombol **Lihat dengan modal Minimal / Menengah** mengganti semua angka di halaman (angka kunci,
     modal, proyeksi, kriteria) — hanya tampilan, tidak menyimpan apa pun
   - **Minta revisi** (catatan) → draf + kesimpulan disusun ulang
   - **Setujui** → `completed`. Mengubah angka setelah disetujui mengembalikan ke `review`.
3. Gagal → `failed` + "Coba lagi" (kesimpulan yang gagal tidak mengulang draf).

## Angka: dihitung kode, bukan AI

`business-development/bd.calc.ts` (deterministik): total modal per versi, HPP & margin per
tingkat harga, harga/HPP rata-rata per unit (tertimbang porsi penjualan), lalu tabel 24 bulan per
skenario — unit = `start × (1+growth)^(bulan−1)` dibatasi `maxUnits`; laba = unit × (harga − HPP) −
biaya tetap; kas kumulatif = laba sejauh ini − (peralatan + peluncuran) − uang di stok. Semua dihitung untuk **kedua versi modal** (`calcByVersion`); batas penjualan per bulan bisa
beda per versi (`maxUnits` Minimal, `maxUnitsMenengah` Menengah). Kesimpulan membahas kedua versi dan
memberi `recommendedVersion` (dipakai sebagai tampilan awal dan angka di daftar). Hasil: bulan mulai untung bulanan,
**balik modal** (kas ≥ 0; uang yang masih di stok belum dianggap kembali), **modal kerja** = kebutuhan kas terdalam (stok + rugi awal) + 1 bulan biaya tetap,
total modal, laba bulan terakhir.

**Modal stok** (`pricing.stock`, null = jasa/digital tanpa stok): barang untuk bulan berikutnya sudah
dibayar di akhir bulan berjalan. Uang di stok = biaya HPP yang ditandai `prepaid` × (maks(minimum
produksi, unit × lama uang kembali) − bagian yang dibayar lunas pre-order). Ini kebutuhan kas, bukan
biaya tambahan: laba tetap dihitung dari HPP. Case lama tanpa isian ini menghasilkan angka yang sama.

**Batas aman HPP** (`calc.maxHpp`): HPP rata-rata tertinggi yang masih meloloskan kedua target balik
modal; kenaikan HPP dianggap berasal dari bahan/produksi, jadi ikut menaikkan uang stok.

## Kriteria Proyeksi per Cek Proyeksi

Tiap case menyimpan kriterianya sendiri (`bd_cases.criteria`): saat dibuat
(dari Bank Idea atau manual) owner memilih **Pakai default** (disalin dari Pengaturan) atau **Atur
sendiri**; di halaman detail ada **Ubah kriteria** (dihitung ulang seketika, kesimpulan ditandai usang).
Mengubah Pengaturan hanya memengaruhi Cek Proyeksi baru.

## Pengaturan

Satu baris `bd_settings`: nonaktifkan AI (jeda pekerja), batas waktu draf (default 15 menit, 5–60), dan Kriteria Proyeksi **default** — balik modal maks skenario normal (default 12 bulan) dan pesimis (24
bulan), modal maksimal (opsional), target laba bulanan di bulan ke-24 (opsional). Dicek kode,
diberikan ke AI kesimpulan, ditampilkan Lolos/Tidak lolos.

## Riwayat

Versi pertama menjalankan BD sebagai departemen PM HQ dengan 5 review bertahap. Terlalu
panjang untuk pertanyaan "lihat proyeksinya saja" (charter, delegasi, riset HQ dobel, 5 gerbang),
jadi diganti Cek Proyeksi mandiri. Migrasi selama pengembangan dilebur jadi satu
(`0034_business_development`) sebelum merge. PM HQ tidak lagi punya departemen
Business Development.

Belum: meneruskan hasil "Lanjut" ke PM HQ sebagai bahan project, Validation/Partnership AIgent.
