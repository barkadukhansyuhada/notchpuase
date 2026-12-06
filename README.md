# PuasaNotch

PuasaNotch adalah aplikasi menubar macOS (Electron + TypeScript) dengan overlay gaya notch untuk jadwal puasa dan sholat harian.

## Fitur Utama
- Tray menu: `Toggle Overlay`, `Refresh Schedule`, `Open Settings`, `Quit`.
- Overlay notch:
  - collapsed: ringkas event berikut + countdown
  - collapsed-prompt: otomatis membesar saat reminder aktif (`15/10/5/now`)
  - expanded: daftar event harian + countdown per baris
- Event harian: `Sahur/Imsak`, `Subuh`, `Syuruq`, `Dhuha`, `Zuhur`, `Asar`, `Maghrib/Iftar`, `Isya`.
- Metode kalkulasi termasuk `Kemenag (Indonesia/SIHAT)` untuk akurasi Indonesia.
- Reminder default sholat wajib: `-15, -10, -5, 0` menit.
- Hitung jadwal offline (`adhan` + `luxon`), tidak wajib API eksternal.
- Opsi sinkron online Kemenag-compatible per kota (`MyQuran`) dengan fallback otomatis ke offline bila gagal.
- Settings lokasi menggunakan dropdown `Negara -> Kota` (tanpa ketik bebas), lalu lat/lon/timezone auto.
- Auto resync saat sleep/resume dan pergantian hari.

## Requirement
- macOS (Intel atau Apple Silicon)
- Node.js 20+ (disarankan LTS)
- npm 10+

## Instalasi Dependencies
```bash
npm install
```

## Menjalankan Mode Development
```bash
npm run dev
```

Yang dijalankan:
- renderer dev server (Vite)
- watcher main/preload (tsup)
- process Electron

## Menjalankan Validasi
```bash
npm run lint
npm test
npm run build
```

## Clean Build / Bersihkan Artefak
Hapus artefak build lokal:
```bash
rm -rf dist
```

Opsional bersih total file yang di-ignore Git (hati-hati):
```bash
git clean -fdX
```

## Build DMG
### Apple Silicon (arm64)
```bash
npm run dist:arm64
```
Output:
- `dist/PuasaNotch-0.2.0-arm64.dmg`

### Intel (x64)
```bash
npm run dist:x64
```
Output:
- `dist/PuasaNotch-0.2.0.dmg` (x64 target)

### Multi-arch (x64 + arm64)
```bash
npm run dist
```

## Install DMG (Unsigned Build)
Karena default build belum sign/notarize:
1. Mount DMG dan drag `PuasaNotch.app` ke `/Applications`.
2. Jalankan:
```bash
xattr -dr com.apple.quarantine /Applications/PuasaNotch.app
open /Applications/PuasaNotch.app
```

## Pakai Aplikasi
1. Buka `PuasaNotch Settings` dari tray.
2. Pilih `Negara` lalu `Kota` dari dropdown.
3. Pastikan lat/lon/timezone terisi otomatis.
4. Klik `Save Settings`.
5. Atur reminder dan opsi overlay sesuai kebutuhan.
6. Untuk Indonesia, pilih method `Kemenag (Indonesia / SIHAT)`.
7. (Opsional) aktifkan `Sinkron jadwal Kemenag online` untuk ambil jadwal per kota dari provider online.

## Troubleshooting
- Settings mentok di `Loading settings...`:
  - tutup app, buka ulang.
  - cek koneksi internet (untuk list negara/kota).
  - fallback data Indonesia tetap tersedia jika API eksternal gagal.
- Klik icon dari Dock/Launchpad tidak muncul:
  - app berjalan sebagai menubar app; pakai tray menu `Open Settings`.
  - pada build terbaru, klik activate juga membuka Settings.
- Overlay tidak menempel notch:
  - atur `Y offset fine tune`.
  - nonaktifkan `Follow mouse display` jika pakai monitor eksternal.
- Overlay menutupi alamat browser:
  - posisi default overlay ada di sisi kanan, persis di samping notch dan sejajar dengan notch (atasnya sama dengan atas notch), jadi bagian tengah layar (alamat browser/tab) tetap terlihat.
  - kalau belum persis menempel notch, buka Settings — bagian Posisi Overlay ada di paling atas. Pakai tombol panah untuk menggeser 4 px per klik (langsung tersimpan dan langsung terlihat), atau atur `Estimated notch width` / `Gap from notch` dengan tombol +/− (langkah 20 px / 8 px, supaya perubahannya kelihatan). Tidak perlu Save Settings untuk posisi.
  - mode `Split` membuka dua window terpisah, satu di kiri dan satu di kanan notch, tetap satu app dan satu state: kiri menampilkan kota dan event, kanan menampilkan countdown. Klik salah satu segmen untuk membuka panel jadwal di sisi itu. Lebar tiap segmen diatur di `Lebar tiap segmen, mode split`.
  - kalau mau kembali ke tengah di bawah notch, ubah `Overlay position` di Settings ke `Center (below the notch)`, atau pilih `Left side` untuk sisi kiri notch.
- Reminder tidak muncul sebagai popup notch:
  - pastikan `Overlay Enabled` aktif.
  - cek offset reminder di Settings (default wajib: `-15,-10,-5,0`).
- Jadwal terasa salah:
  - cek negara/kota yang dipilih.
  - pastikan method sudah `Kemenag (Indonesia / SIHAT)` untuk kota Indonesia.
  - jika online sync aktif dan gagal network, app fallback ke offline (cek status pada pesan `Refresh Schedule` di Settings).
  - klik `Refresh Schedule`.

## Notch Limitation (Electron)
Electron belum expose API notch rect resmi. Posisi overlay memakai heuristik:
- posisi `center`: layar notch-like anchor ke `display.bounds.y + yOffset`, layar biasa anchor ke `display.workArea.y + yOffset`
- posisi `right`/`left` (default: `right`): persis di samping notch dan sejajar dengan notch — tepi dalam overlay berjarak `notchGapPx` dari tepi notch yang diestimasi selebar `notchWidthPx` (default 220 px, bisa diatur di Settings) dan atasnya di `display.bounds.y + yOffset`. Di layar tanpa notch, fallback ke tepi layar di bawah menu bar.
- posisi `split`: dua window terpisah (satu `BrowserWindow` per sisi notch), tetap satu app/state. Tiap window diposisikan dengan rumus `right`/`left` di atas memakai lebar segmen `splitSegmentWidthPx`; renderer tahu sisinya dari query `?side=` dan menampilkan kota+event di kiri, countdown di kanan; panel expanded hanya tampil di window yang diklik (`splitExpandedSide` di snapshot).

## Struktur Penting
- `src/main/app.ts`
- `src/main/windows/WindowManager.ts`
- `src/main/services/ScheduleService.ts`
- `src/main/services/NotificationService.ts`
- `src/main/services/LocationService.ts`
- `src/main/store/SettingsStore.ts`
- `src/preload/index.ts`
- `src/renderer/overlay/*`
- `src/renderer/settings/*`

## Signing + Notarization (Placeholder)
Untuk distribusi production:
1. Setup Developer ID Application certificate.
2. Set `CSC_NAME` / `CSC_LINK` / `CSC_KEY_PASSWORD`.
3. Pastikan hardened runtime + entitlements aktif.
4. Notarize dengan `notarytool`.
5. Staple ticket ke `.app` / `.dmg`.

## Dokumen
- `PRD.md`
- `TECH_DESIGN.md`
