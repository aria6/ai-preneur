# BD Manager AIgent: Cek Proyeksi (Business Development AIgency)

Menjawab satu pertanyaan owner: **apakah bisnis ini layak saya coba, dan lewat cara apa?** Satu Cek
Proyeksi = satu ide, disusun AI sekali jalan dan di-review owner **sekali di akhir**. Tidak lewat PM HQ.

Cara berpikirnya seperti business developer: tidak meramal penjualan bulanan, tapi merinci **satu
putaran** nyata (sekali produksi, satu panen, satu bulan operasi), membandingkan beberapa cara
menjalankannya, mengecek harga pasar, lalu membatasi rugi (discovery-driven planning + affordable loss).

- Menu: **Business Development AIgency** → **BD Manager AIgent** (`/bd/manager`, detail
  `/bd/manager/:id`) dan **Pengaturan** (`/bd/settings`)
- Pintu masuk: tombol **Cek Proyeksi** di detail ide Bank Idea, atau **Cek Proyeksi baru** di BD
  Manager. Keduanya punya isian **Cara jalan menurut anda** (`owner_way`) yang selalu ikut dibandingkan.
- Backend: `apps/api/src/modules/business-development/` · API `/api/bd` · kontrak
  `packages/shared/src/schemas/bd.ts` · tabel `bd_cases`, `bd_settings`
- Permission: `bd.manager.view`, `bd.manager.manage`
- Worker sendiri memakai slot AI bersama (Claude CLI yang sama dengan Bank Idea; satu job AI
  se-platform). Jeda AI dan batas waktu draf diatur di halaman Pengaturan (`bd_settings`), bukan `.env`.

## Isi satu Cek Proyeksi

| Bagian                       | Isi                                                                                                                                |
| ---------------------------- | ---------------------------------------------------------------------------------------------------------------------------------- |
| `plan` Cara Jalan & Biaya    | 2–3 cara (`ways`): langkah, hasil satu putaran, biaya `cycle` (tiap putaran), `once` (sekali di awal), `optional` (tidak dihitung) |
| `market` Harga & Cara Jual   | cara jual (`sales`): harga + potongan; harga pesaing                                                                               |
| `model` Model Bisnis         | value proposition, pembeli, dst. (Daftar / Canvas)                                                                                 |
| `conclusion` Keputusan & Tes | saran AI, tes termurah berurutan, kapan berhenti, risiko                                                                           |

Tiap harga bertanda **Ada sumber** (tautan), **Perkiraan AI**, atau **Input anda**. "Ada sumber" tanpa
tautan otomatis jadi perkiraan. Perkiraan yang ≥ 15% dari uang keluar tampil sebagai "Perlu ditanya dulu".

## Alur

1. Case dibuat → `queued`. Worker menjalankan dua panggilan AI: **draf** (web search: `plan`, `market`,
   `model`; disimpan dulu), lalu **kesimpulan** (tanpa tool, dari angka yang sudah dihitung).
2. Status `review`: owner bisa **Ubah angka** (dihitung ulang seketika, kesimpulan ditandai usang →
   **Perbarui kesimpulan**), **Ubah batas**, **Minta revisi**, atau **Setujui**. Pilihan cara jalan dan
   cara jual di halaman hanya mengganti tampilan.
3. Gagal → `failed` + "Coba lagi" (kesimpulan yang gagal tidak mengulang draf).

## Angka: dihitung kode, bukan AI (`bd.calc.ts`)

Untuk tiap gabungan cara jalan × cara jual:

- uang keluar putaran pertama = biaya putaran + biaya awal (= rugi maksimal); biaya per unit = biaya
  putaran ÷ hasil
- untung per unit = harga × (1 − potongan) − biaya tetap per unit − biaya per unit; harga minimum
- modal kembali (berapa % harus laku), hasil kalau laku 100% / 80% / 50%
- hitung mundur: unit per bulan untuk mencapai target untung

**Hasil** (dihitung, bukan ditulis AI): **Jangan** bila rugi di tiap unit atau ada penghalang yang tidak
bisa diselesaikan; **Coba** bila semua batas lolos; selain itu **Ubah caranya**. Gabungan yang disarankan
AI dipakai selama tidak ada gabungan lain dengan hasil lebih baik.

## Batas anda (`criteria`)

Modal putaran kembali saat laku ≤ 70%, biaya awal kembali ≤ 12 bulan (dihitung kalau tiap putaran laku
80%), uang yang siap hilang (opsional), target untung per bulan (opsional, hanya untuk hitung mundur).
Ditambah dua pemeriksaan tetap: untung per unit > 0 dan harga jual tidak di atas pesaing termahal.
Default di Pengaturan disalin saat case dibuat; tiap case bisa punya batas sendiri.

## Case format lama

Sebelum format ini, Cek Proyeksi berisi proyeksi 24 bulan dengan modal Minimal/Menengah. Case lama tetap
bisa dibuka (kesimpulan lamanya tampil) dan ditandai "Format lama"; **Hitung ulang** menyusunnya di format
baru. Kolom lama (`capital`, `pricing`, `projection`, `payback_*`) dibiarkan di database, tidak dibaca lagi.

## Riwayat

Versi pertama menjalankan BD sebagai departemen PM HQ dengan 5 review bertahap. Terlalu
panjang untuk pertanyaan "lihat proyeksinya saja" (charter, delegasi, riset HQ dobel, 5 gerbang),
jadi diganti Cek Proyeksi mandiri. Migrasi selama pengembangan dilebur jadi satu
(`0034_business_development`) sebelum merge. PM HQ tidak lagi punya departemen
Business Development.

Belum: meneruskan hasil "Lanjut" ke PM HQ sebagai bahan project, Validation/Partnership AIgent.
