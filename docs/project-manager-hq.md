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
     Manager AIgent** (lihat di bawah); mandat Business Development oleh **BD Manager AIgent**
     (business case, mulai otomatis saat syaratnya selesai — lihat `docs/bd-manager.md`);
     departemen lain belum tersedia.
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
`packages/shared/src/schemas/pm-social.ts` · Tabel: `pm_sm_campaigns`, `pm_sm_contents`, `pm_sm_renders`.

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

5. **Pengaturan video** (kartu di halaman campaign, selama strategi ditinjau / menunggu akun / berjalan):
   suara narasi per campaign (Edge TTS, daftar disaring sesuai bahasa campaign + multibahasa, atau kode suara
   manual), kecepatan (−50..+50%) dan nada (−20..+20 Hz), tombol **Coba dengar**, **palet warna**
   (`ungu`/`laut`/`hutan`) dan **musik latar & efek suara** (on/off) per campaign, serta
   **contoh video** per gaya visual (`teks`/`animasi-2d`) × susunan (`poin`/`daftar`/`kutipan`) dengan
   naskah contoh tetap. Default suara: `id-ID-ArdiNeural` / `en-US-AndrewNeural`. Contoh baru
   menggantikan contoh lama dengan susunan + gaya visual yang sama (berkasnya ikut dihapus).

### Video: template, TTS, render worker

- Template Remotion (motion graphic, 1080×1920, 30 fps) di `packages/video` (`@ai-preneur/video`). Resep
  video (`smVideoRecipeSchema` di `packages/shared/src/schemas/sm-video.ts`): susunan (`template`),
  **gaya visual** (`visualStyle`: `teks` | `animasi-2d`, resep lama = `teks`), **mood musik** (`musicMood`:
  `santai`/`semangat`/`serius`, `null` = tanpa musik), hook, 1–6 poin (judul, teks layar, narasi, dan
  untuk `animasi-2d` adegan `visual`), CTA, caption, hashtag. Durasi tiap segmen = durasi narasinya (+jeda).
- **Animasi 2D** (`src/remotion/Animated.tsx`): per layar satu adegan — `ikon`, `banding`, `langkah`,
  `angka` (angka naik + cincin persen), `grafik`, `daftar-ikon`, `sebab-akibat`, `kutipan` — judul dari
  teks layar dan caption per kata di bawah — dikelompokkan per kalimat (maks 4 kata, tanda baca dari naskah) —
  (layout: label ≤ 200, judul 220–540, adegan 560–1390, caption
  1450+). Gambar muncul tepat saat katanya diucapkan (waktu per kata dari Edge TTS; TTS `silent` = perkiraan).
  **Gambar adegan template** (cadangan bila adegan Sutradara gagal / Sutradara mati, dan cover video yang hook-nya
  tidak diarahkan): hanya gambar bawaan `gambar-*` (`src/remotion/Illustration.tsx`, nama id/en di
  `assets/illustration-list.ts`). Creator menulis `icon` sebagai nama benda (Indonesia, 1–3 kata) dan diberi daftar
  nama gambar bawaan; gambar dipakai bila namanya cocok persis atau nama gambar bawaan muncul utuh di dalamnya
  ("kolam ikan lele" → lele) — tidak ada tebakan dari narasi. Tidak cocok → layar menampilkan kata kuncinya di
  lingkaran (`WordBadge`), tidak pernah gambar yang salah. (AI Ilustrator & Pustaka Ilustrasi sudah dihapus,
  migrasi `0031` menghapus tabel `pm_sm_illustrations`.)
- **Latar hidup** (`packages/video/src/remotion/Backdrop.tsx`): di belakang setiap video ada gradasi tema yang
  bergeser tiap layar, lingkaran lembut di sudut, dan **motif bergerak** dua kedalaman: `gelembung`, `daun`,
  `cahaya`, `titik`, `awan`, atau `polos`. Tema menyarankan motif (`colors.backdrop`); owner bisa memilih lain
  per campaign (`video_backdrop`, null = ikut tema). Tema bisa **terang** (`colors.light`: latar pastel, teks
  gelap; caption kotak putih) — bawaan `pagi`, `kebun`, `krem`; Desainer Tema membuat minimal 1 terang dan 1 gelap.
  Adegan yang butuh suasana tempat memakai `<Suasana jenis="bawah-air|langit|kebun|malam">` dari kit.
- **Sutradara Adegan** (`ai/sm-director.ts`, `social/sm.director.ts`): animasi-2d dibuat seperti video
  `list-of-video-ai` — tiap layar punya **rencana adegan** (`plan`, ditulis Creator dalam bahasa biasa: proses
  yang terjadi, terikat ke kata narasi) dan **kode adegan** (`scene`: React/Remotion, ditulis AI dari rencana).
  Naskah juga mengikuti alur open loop (hook 1–3 detik, jembatan antar poin, re-hook, CTA kirim/simpan).
  Gaya bicara narasi (`VOICE_RULES`, per bahasa): persona teman yang paham topik, bahasa lisan santai,
  panjang kalimat bervariasi, minimal satu contoh konkret per video, daftar frasa klise & kata baku yang
  dihindari, jeda lewat tanda baca, dan uji baca keras. Kecepatan suara bawaan campaign baru +6%.
  - Alur `sm_produce`: Creator menulis naskah → konten tetap `scripting` → run berikutnya mengarahkan **satu
    video**: AI menulis semua layar → **penjaga** (render CLI mode `check`, proses `nice 19`, TTS `silent`):
    cek statis (import hanya `react`/`remotion`/`@aip/kit`; dilarang jaringan, `window`/`document`, timer,
    `Math.random`, state/efek), typecheck strict terhadap kit, render uji 3 frame per layar (error dilempar,
    bukan disembunyikan) → yang gagal diperbaiki AI dari pesan error (maks 2 putaran) → masih gagal =
    `fallback` (adegan template + alasannya). Lalu render.
  - **Tata letak terkontrol**: benda utama ditata dengan `<Panggung susunan>` (slot tetap di y 560–1400:
    `1`, `2`, `3`, `atas-bawah`, `1+2`, `2+1`, `2x2`; `useSlot()` = ukuran slot) dan `<Gelembung>` untuk
    bicara/pikir. Komponen kit menandai bentuk utamanya `data-benda` (stiker: `data-tempel`). Saat cek, `Inspector`
    (`remotion/Directed.tsx`) mengukur benda bertanda di 3 frame (setelah layout selesai) dan menolak adegan bila
    dua benda menimpa > 15%, masuk area caption (y ≥ 1440), naik ke area label (y < 200), atau keluar layar.
  - **Sutradara tidak memakai gambar bawaan**: semua benda dari kit atau SVG buatan AI bergaya kit, supaya
    gaya satu video seragam dan gambarnya pas dengan maksud adegan. Contoh video animasi 2D (bahasa Indonesia) memakai contoh adegan
    kit (`directedSampleRecipe`, `sm-samples.ts`), sehingga tema dan motif latar terlihat seperti hasil asli.
  - **Komposisi & Penilai Adegan**: satu layar = satu gambar penjelas yang tersambung; bagian yang tersambung
    dibungkus `data-grup` (boleh bersentuhan). Inspector juga menolak panggung yang terlalu kosong (benda
    bertanda + grup < 30% area adegan, dinilai di frame akhir). Adegan yang lolos cek lalu dilihat **Penilai
    Adegan** (`ai/sm-reviewer.ts`, Claude CLI dengan tool Read hanya ke folder still): layar yang maksudnya tidak
    tertangkap tanpa suara diperbaiki sekali; bila perbaikannya tidak lolos cek, versi yang lolos tetap dipakai.
    Matikan dengan `VIDEO_DIRECTOR_REVIEW=false`.
  - **Revisi tidak dari nol** (`carryOverScenes`): layar yang narasi dan rencana adegannya tidak berubah memakai
    adegan lamanya; Creator diminta menyalin persis layar yang tidak terkait catatan revisi.
  - **Kit animasi** (`packages/video/src/remotion/kit`, diimpor `@aip/kit`): Fish, Tank, Plant, Bacterium,
    Molecule, Bubble, FlowArrow, Flok, Aerator, Filter, MiniSystem, ikon, Heading, Card, Tag, ItemList,
    CheckBadge/CrossBadge, benda sehari-hari yang bisa disambung & digerakkan (`Benda.tsx`: Pipa dengan aliran,
    Wadah bak/tong/ember/galon dengan tinggi air, Pompa, RakTanaman, Tanaman sayur/buah/bibit, Orang dengan pose,
    Koin, Uang, Rumah, Ponsel, Matahari, Grafik naik/turun), ajakan sosial (`Social.tsx`: `<Ajakan>` dengan
    Simpan/Bagikan/Suka/Komentar/Ikuti yang beranimasi), `useWords()` (frame kata diucapkan), `pop`/`prog`.
    Contoh adegan (`kit/examples`, ikut typecheck) dan referensi kit dimasukkan ke prompt. Tambah komponen
    untuk niche baru di sini.
  - Kode berjalan **hanya di browser render** (`remotion/Directed.tsx`: `new Function` dengan modul
    terbatas, error → adegan template). DTO konten tidak membawa kode; edit naskah mengembalikan kode
    tersimpan. Efek suara adegan (`sounds`: pop/bubble/ding/whoosh pada kata) dicampur ke suara latar;
    `hold` menahan layar 0–3 dtk setelah narasi untuk puncak adegan.
  - Owner: "Tulis ulang adegan" per layar (catatan opsional) atau ubah rencana adegan di form naskah →
    layar itu dibuat ulang lalu dirender; tulis ulang yang gagal mempertahankan adegan lama.
  - **Repo kode adegan** (`social/sm.video-repo.ts`, `VIDEO_REPO_DIR` = clone lokal `aria6/ai-preneur-videos`,
    `VIDEO_REPO_PUSH`): tiap video jadi folder `<proyek>-<campaign>/<ref>-<judul>/` berisi `naskah.json` dan
    `adegan/*.tsx`, di-commit (dan di-push) setiap kali ditulis — riwayatnya = git log. Push butuh deploy key.
- **Cover Reels** (`src/remotion/Cover.tsx`): gambar terpisah dari video — `coverTitle` resep (Creator,
  ≤ 40 karakter; kosong = teks hook) + gambar utama hook + palet + nama akun, semua di y 300–1600 (aman
  untuk crop 4:5 grid profil). Video animasi 2D dengan hook dari Sutradara Adegan: gambarnya adalah panggung
  adegan hook itu sendiri (y 540–1420, diambil ~12 frame sebelum layar hook selesai; mode `cover` memperkirakan
  waktu kata dari teks narasi), jadi cover sama gayanya dengan video (tanpa gambar bawaan). Owner bisa mengubah judul cover di "Ubah naskah": bila yang berubah hanya
  judul cover/caption/hashtag, video tidak dirender ulang — cover dibuat ulang langsung
  (`RenderWorker.refreshCover`, render-cli `mode: 'cover'`). Saat diunggah, cover dikirim sebagai
  `cover_url` lewat link publik bertanda tangan `GET /api/public/sm-covers/:renderId/:token.jpg` (HMAC dari
  `SOCIAL_CREDENTIALS_KEY`, tanpa sesi) bila `VIDEO_PUBLIC_URL` diisi; gagal diambil Instagram → diunggah
  ulang tanpa cover (sama seperti Publisher).
- **Tema video** (palet warna): tema bawaan = 3 palet `SM_PALETTE_COLORS` (`ungu`, `laut`, `hutan`; nilai lama `senja`/`arang` dibaca sebagai `ungu`); tema AI di tabel `pm_sm_themes`,
  dipakai ulang lintas campaign. Kampanye menyimpan tema di `video_palette` (kunci palet bawaan atau
  `tema:<id>`); render menyalin nilainya dan memuat tema saat jalan (tema terhapus → `ungu`).
- **Desainer Tema** (`ai/sm-designer.ts`, job `sm_theme`): membuat 3 tema baru dari strategi campaign + arahan
  owner (opsional, di `revisionNote`) **dan memilih satu tema terbaik** — dari 3 tema baru atau tema yang ada
  (3 bawaan + ±15 tema AI terbaru) — beserta alasannya (`pm_sm_campaigns.video_theme_suggestion` /
  `video_theme_reason`, tampil di Pengaturan Video). Satu tema per campaign supaya feed konsisten. Otomatis saat
  strategi pertama kali disetujui: pilihan langsung dipasang kecuali owner sudah menyimpan tema sendiri
  (`video_theme_by_owner`, diset saat owner menyimpan tema yang berbeda). Lewat tombol "Buat tema dengan AI"
  (`POST /projects/:id/themes {direction?}`) pilihan hanya ditampilkan sebagai rekomendasi. Warna diperiksa:
  latar digelapkan sampai teks putih ≥ 4,5:1, aksen dicerahkan sampai ≥ 3:1 terhadap latar. Hapus tema:
  `DELETE /projects/:id/themes/:themeId` (ditolak bila dipakai campaign aktif).
- **Perancang Adegan** (adegan `rakit`, `src/remotion/Compose.tsx`): bila 8 adegan siap pakai tidak pas, Creator
  merakit adegan sendiri — `layout` (`baris`, `kolom`, `grid`, `siklus`, `alur`, `pusat`, `rumus`,
  `sebelum-sesudah`, `timeline`) + `items` (label, gambar, `note`, `value`) + opsional `connector`
  (`panah`/`garis`/`tanpa`) dan `operators` (rumus). Posisi dihitung dari pola (AI tidak menulis koordinat), jumlah
  item dibatasi per pola (`SM_COMPOSE_LAYOUT_INFO`); pola tak dikenal / item kurang → adegan ikon. Elemen muncul
  pada kata yang menyebutnya, penghubung menggambar diri saat elemen tujuannya muncul.
- **Musik latar & efek** (`src/audio.ts`): disintesis per video (tanpa berkas musik/lisensi), satu WAV
  sepanjang video — sekitar 20 dB di bawah narasi selama bicara (jeda < 0,8 detik tidak membuat musik naik;
  naik lagi pelan ~1 detik hanya di jeda sungguhan), fade in di awal dan memudar pelan di akhir (tanpa hentakan);
  tiap putaran akor diaransemen beda (pola arpeggio, oktaf lebih tinggi, tiap putaran ke-4 lebih tipis);
  efek pop saat gambar muncul, whoosh saat ganti layar, ding saat angka selesai naik.
- Pengaturan campaign (`pm_sm_campaigns.video_palette`, `video_music`) disalin ke render saat diantrekan
  (`pm_sm_renders.voice` berisi suara + `palette` + `music`); render yang diantrekan sebelum fitur ini
  memakai palet `ungu` dan musik menyala.
- TTS lewat lapisan yang bisa diganti (`src/tts.ts`): `edge` (msedge-tts, MP3 + waktu per kata) atau
  `silent` (WAV hening, untuk tes/tanpa internet).
- Render worker (`social/sm.render-worker.ts`, start di `server.ts`): satu render sekaligus, proses anak
  `nice -n 19 node packages/video/dist/render-cli.js`, progres tiap 5%, batas 25 menit, render yang
  `running` saat API restart ditandai gagal. Antrean: tabel `pm_sm_renders` (`kind` sample|content).
- Berkas di penyimpanan media lokal (`core/media-storage.ts`, bisa diganti S3 nanti):
  `MEDIA_DIR/campaigns/<campaignId>/<renderId>/video.mp4|thumbnail.jpg`. Campaign dibatalkan → render
  dibatalkan dan berkasnya dihapus; project dihapus → semua berkas campaign-nya dihapus.
- API: `GET /voices`, `POST /voices/preview` (audio/mpeg), `PUT /projects/:id/voice`,
  `PUT /projects/:id/video-settings {theme, music}`, `POST /projects/:id/samples {template, visualStyle}`,
  `GET /renders/:renderId/video|thumbnail` (mendukung Range).
- Env: `VIDEO_RENDER_ENABLED`, `VIDEO_TTS_PROVIDER` (edge|silent), `VIDEO_BROWSER_EXECUTABLE`,
  `VIDEO_RENDER_CONCURRENCY` (1–4), `VIDEO_RENDER_HOURS` (jam sepi WIB untuk render konten), `MEDIA_DIR` (default `<repo>/storage/media`, di-ignore git), `VIDEO_PUBLIC_URL` (URL publik API, mis. `https://app.ipreneur.biz.id/api`, untuk cover Reels).

**Setup VPS** (4 CPU / 4 GB):

1. `pnpm build` (membangun juga bundle Remotion `packages/video/dist/bundle`).
2. Browser: biarkan `VIDEO_BROWSER_EXECUTABLE` kosong → Remotion mengunduh Chrome Headless Shell sendiri
   pada render pertama. Pustaka sistem yang dibutuhkan (Ubuntu): `sudo apt install -y libnss3 libdbus-1-3
libatk1.0-0 libgbm-dev libasound2 libxrandr2 libxkbcommon-dev libxfixes3 libxcomposite1 libxdamage1
libatk-bridge2.0-0 libpango-1.0-0 libcairo2 libcups2` (di Ubuntu 24.04 `libasound2t64`).
3. Tambah swap 2–4 GB (render memakai ±1–1,5 GB RAM). `VIDEO_RENDER_CONCURRENCY=2` cukup.
4. Edge TTS butuh akses keluar ke `speech.platform.bing.com` (wss). Uji dengan **Coba dengar**.
5. Lisensi Remotion: gratis untuk perorangan dan perusahaan ≤3 karyawan; di atas itu perlu Company License.

### Produksi, review, posting, evaluasi (campaign berjalan)

Status konten (`pm_sm_contents.status`): `planned` → `scripting` → `rendering` → `review` → `approved` →
`publishing` → `published`; `postponed` / `failed` menunggu keputusan owner; `cancelled`. Aturan waktu di
`packages/shared/src/schemas/pm-social.ts` (`SM_PRODUCTION_LEAD_DAYS` 8, `SM_REVIEW_REMINDER_DAYS` 3,
`SM_REVIEW_DEADLINE_MINUTES` 30). Semua dijalankan **campaign runner** (`social/sm.runner.ts`, tiap menit,
start di `server.ts` bersama PM HQ worker):

1. **Produksi bergulir**: konten yang jadwalnya ≤ 8 hari lagi → `scripting`, lalu job `sm_produce`
   (Creator, tanpa web search, maks 7 konten per job) menulis resep video (gaya visual, mood musik, hook,
   poin, CTA dengan teks layar + narasi + adegan & gambar dari katalog, caption, hashtag; saat revisi gaya
   visual & mood dipertahankan kecuali catatan owner meminta lain) memakai strategi yang disetujui + rekomendasi evaluasi terakhir. Resep
   → render `kind=content`. Render konten hanya di jam sepi (`VIDEO_RENDER_HOURS`, default 0–6 WIB) kecuali
   tayang < 48 jam; contoh template selalu langsung. Job gagal dicoba ulang otomatis setelah 1 jam.
   Tombol **Produksi sekarang** (konten `planned`, `POST …/contents/:id/produce`) memulai Creator saat itu
   juga untuk konten itu; rendernya `urgent` (langsung, di luar jam sepi), begitu juga render setelah
   owner mengubah naskah. Video yang sudah jadi tidak dirender ulang saat jadwal produksi normal.
2. **Review**: video jadi → `review` + keputusan `sm_content_review` di Inbox (tautan
   `/social/manager/:projectId?konten=<id>`). Owner bisa Setujui (boleh ubah caption/hashtag tanpa render
   ulang), Ubah naskah (termasuk gaya visual, susunan, dan musik; render ulang → review lagi), Minta revisi (Creator menulis ulang dengan catatan),
   Jadwal ulang, Batalkan. H-3 keputusan diberi judul "Segera tinjau". Belum disetujui 30 menit sebelum
   jadwal → `postponed` + keputusan `sm_content_issue` (tidak pernah diunggah); Jadwal ulang
   mengembalikannya ke review. Render gagal → `failed` (tombol "Buat video lagi").
3. **Posting**: konten `approved` diunggah pada jamnya ke akun campaign lewat
   `SocialMediaLookup.publishInstagramReel` (Instagram publisher yang sama dengan Publisher AIgent, dari
   berkas lokal; langkah kontainer → publish dicatat untuk pemulihan setelah crash, tidak pernah dobel).
   Gagal yang bisa dicoba lagi: 3 percobaan (5 / 15 menit), lalu `failed`. Server mati > 6 jam melewati
   jadwal → `postponed`. Setelah tayang berkas video dihapus sesuai masa simpan di Sistem → Penyimpanan Aset (default langsung).
4. **Evaluasi mingguan** (job `sm_evaluation`, sehari setelah tiap minggu campaign berakhir): angka tiap
   konten tayang (views, reach, like, komentar, share, simpan) dibaca langsung dari Instagram → dokumen
   `sm_evaluation` (ringkasan, pelajaran, rekomendasi untuk naskah berikutnya, status ukuran sukses).
   **Suara audiens** (`audience`): komentar & DM yang ditangani Admin Sosmed di periode itu (laporan akhir:
   seluruh campaign) lewat `SocialMediaLookup.audience` — jumlah per label, dibalas, menunggu owner, dan ±20
   contoh pertanyaan/keluhan/calon pembeli tanpa nama → AI menulis 0–4 tema (`highlights`) dan boleh
   menjadikannya rekomendasi naskah. Admin Sosmed mati → tertulis "belum aktif"; evaluasi tetap jalan.
5. **Laporan ke HQ**: saat semua konten tayang/dibatalkan (sehari setelah tayang terakhir), evaluasi
   terakhir ditandai `final`: hasilnya ditulis sebagai hasil task departemen (status `done`), mandat
   `completed`, campaign `completed`, akun dilepas, dan task HQ yang menunggu task departemen ikut berjalan.

Hari pertama campaign tidak bisa digeser lagi setelah produksi dimulai (jadwal ulang per konten).

**Admin Sosmed otomatis**: saat strategi pertama kali disetujui dengan akun terpasang, atau saat akun
dipasang/diganti, Admin Sosmed dinyalakan untuk akun itu (`SocialMediaLookup.enableAdminSosmed`; Mode
Otomatis tidak diubah, tetap mati kecuali owner menyalakannya). Best effort: gagal tidak menghentikan campaign.
Bila owner mematikannya, campaign tidak menyalakannya lagi (kecuali akun dipasang ulang). Setelah campaign
selesai Admin Sosmed tetap menyala; owner mematikannya sendiri. Halaman campaign menampilkan kartu
**Akun campaign** (`account-card.tsx`): akun + Ganti, tautan Performance & Admin Sosmed (kembali ke campaign
lewat `?from=`), dan status Admin Sosmed (`adminSosmed` di detail: aktif/mati, Mode Otomatis, draf menunggu,
balasan gagal, error tarikan terakhir). Suara audiens juga mencatat item yang belum
dipilah AI (`unsorted`).

### Sistem → Penyimpanan Aset

Menu Sistem → Penyimpanan Aset (`/system/storage`, izin `system.storage.manage`, otomatis dimiliki role
sistem/Super Admin). API `/api/system/storage` (`social/sm.storage.ts`, `sm.storage.routes.ts`):

- Ringkasan: total ukuran video campaign, sisa disk server (statfs folder `MEDIA_DIR`, peringatan ≥ 85%),
  video yang sudah lewat masa simpan, dan pemakaian per campaign (belum tayang / sudah tayang / contoh gaya).
- Masa simpan (`pm_media_settings.retention_days`): 0 = langsung setelah tayang (default), 7, 30 hari, atau
  tidak pernah. Campaign runner menerapkannya tiap jam (dan langsung saat diubah): video tayang yang lewat
  masa simpan dihapus, begitu juga semua berkas campaign yang selesai (dihitung dari tanggal selesai).
  Video yang belum tayang tidak pernah dihapus otomatis.
- Hapus berkas manual hanya untuk campaign yang selesai/dibatalkan atau berkas tanpa campaign.

Berikutnya: demografi penonton di evaluasi.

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
