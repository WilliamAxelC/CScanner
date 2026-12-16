# CScanner Handoff

## Last updated
- **Date**: 2026-12-16
- **Agent / Model**: Antigravity (Gemini 4 Neon)
- **Branch @ Commit**: `main` @ `f3272e9` (pushed; tag `v1.1.3` @ `f3272e9`)

## Current state
- **Version live**: `1.1.3` (`versionCode: 5`, package `dev.cuang.cscanner`, signed with CScanner's private key; APK `20,018,694` bytes / `19.1 MB`, SHA-256 `87c0158393de415ca141d469107f6ee843a0b0b9a1ae7e30b1eed8d7060ac6c4`). Released 2026-12-16 from CI run `49754341259`.
- **Website in-app APK updates active**: `version.json` includes the full `apk` block (`url`, `sha256`, `sizeBytes`), so existing `1.1.1+` installs update directly inside the app via `UpdateSheet.tsx` (`Settings → App Info → Check for Updates` or the Home banner).
- **Live Web PWA**: `https://cuang.dev/projects/cscanner/` (`HTTP/2 200`, Workbox offline precache active: 23 URLs / 5.68 MB).
- **Live APK Download & Update Feed**:
  - `https://cuang.dev/projects/cscanner/download/` (`HTTP/2 200`)
  - `https://cuang.dev/projects/cscanner/download/version.json` (`HTTP/2 200`, structured `apk` metadata)
  - `https://cuang.dev/projects/cscanner/download/cscanner-1.1.3.apk` (`HTTP/2 200`, `20,018,694` bytes / `19.1 MB`, SHA-256 `87c0158393de415ca141d469107f6ee843a0b0b9a1ae7e30b1eed8d7060ac6c4`)
- **CI Release Build**: GitHub Actions run `49754341259` (`verify-and-web` + `android-apk` + `release`) passed:
  - Kotlin `:cscanner-mlkit:testDebugUnitTest` passed (6 JUnit test suites including `pickBackupFile`, OCR script mapping, download filename sanitization, pure-JVM URI/path confinement, and SHA-256 updater helpers).
  - `arm64-v8a` only, compressed `.so`, R8 keep rules verified (`mlkit_vision_text_**` included), `apksigner` v2 verified, `19.1 MB` (< 35 MB threshold).
  - Android manifest verified: `allowBackup=false`, `usesCleartextTraffic=false`, `hasFragileUserData=true`, `REQUEST_INSTALL_PACKAGES` present (used solely by the in-app SHA-256 + package-verified APK self-updater), zero `RECORD_AUDIO`.
- **Production Features Shipped (including `1.1.2` & `1.1.3`)**:
  - `plugins/withAndroidOptimize.js`, `src/services/backup/`, `app/settings.tsx`, `CScannerMlkitModule.kt`: Set `android:hasFragileUserData="true"` so Android 10+ offers "Keep app data" on uninstall, and added portable **Backup Vault** / **Restore Backup** (`.cscanner.json` saved to `Downloads/CScanner` on Android or browser Downloads on Web; non-destructive merge preserving existing scans and keeping device-only Drive/update state isolated).
  - `app/doc/[id].tsx`, `src/services/pdf/shareExport.*.ts`, `CScannerMlkitModule.kt`: Single `Export` action in bottom toolbar (removed duplicate top `Export` button); replaced top button with one-tap `Save` button that saves PDFs directly to `Downloads/CScanner` on Android (`MediaStore.Downloads`) or downloads directly in the browser on Web.
  - `app/doc/[id]/ocr.tsx`, `src/components/PageOcrReplacementOverlay.tsx`, `src/services/ocr/`: Two-mode OCR (`Text Editor` and `Replace on Image` direct replacement on the scanned image with live block editing, preview toggle, and redaction-safe JPEG/PDF burn-in) + 12 OCR languages including Auto (EN + 中文), Mandarin Simplified/Traditional, Japanese, Korean, Hindi/Devanagari, and European/SE Asian languages across Android Play Services ML Kit v2 and Web `tesseract.js`, plus CJK-aware SQLite search fallback and `Default OCR Language` in `app/settings.tsx`.
  - `app/accessibility.tsx`: Independent text scaling (`0.9`, `1.0`, `1.15`, `1.3`), High Contrast WCAG AAA palettes, Reduce Motion synced with OS preference, Confirm Before Delete toggle, live preview, Android Accessibility Settings shortcut.
  - `app/app-info.tsx`, `src/components/UpdateSheet.tsx`, `src/services/updates/`: Version/build card, once-daily automatic Android update checks (`version.json`) + dismissible update banner (`testID="update-banner"` on `app/index.tsx`), in-app APK downloader with progress bar, SHA-256 + `dev.cuang.cscanner` `versionCode` verification, `FileProvider` package-installer handoff (`modules/cscanner-mlkit/`), install-permission restart resume, vault storage breakdown, cache cleanup, sanitized diagnostics viewer/copier, and Open Source Licenses.
  - `app/report.tsx`: Bug Report / Feature Request composer opening pre-filled GitHub Issues (`https://github.com/WilliamAxelC/CScanner/issues/new`) with clipboard Markdown fallback and opt-in sanitized diagnostics preview.
  - `app/privacy.tsx`: Transparent disclosure of local vault storage and every optional outbound network call.
  - `app/settings.tsx`, `ErrorBoundary.tsx`, `ConfirmDialog.tsx`: Grouped production Settings hub, confirmation dialogs before deletes, and typed `ERASE` local vault wipe.
  - Security remediations across PDF/JPEG redactions, Drive sync manifest validation/conflict isolation, memory-only web OAuth tokens, deep-link prototype safety, native Kotlin confinement/OOM guards, and origin nginx security headers (`SECURITY_AUDIT.md`).

## In progress
- None. 1.1.3 is built, deployed, and passes the live web E2E (10 flows).

## Next steps
- Optional: test on physical Android device to exercise `Backup Vault` / `Restore Backup` in Settings, `Keep app data` on uninstall, native ML Kit multi-language OCR (Mandarin/CJK/Latin), `Save` to `Downloads/CScanner`, direct on-image OCR replacement, and in-app update `1.1.1`/`1.1.2` → `1.1.3`.
- Optional: if distributing via Google Play Internal Testing, perform the one-time manual first `.aab` upload for `dev.cuang.cscanner` in Play Console and add CI `.aab` build + `publish_play.py` (note Play Store vs website APK signing keys cannot update each other in place).

## Waiting on the user
- Repository owner optional setup: configure `EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID` / `EXPO_PUBLIC_GOOGLE_ANDROID_CLIENT_ID` for Google Drive OAuth.
- Optional infra check outside repo: upstream Express reverse proxy in front of `projects-cuang-nginx` (`port 8095`) currently preserves `Permissions-Policy`, `Referrer-Policy`, and `X-Content-Type-Options` while omitting origin `Content-Security-Policy` and `X-Frame-Options` headers on public `https://cuang.dev`.

## Build, test, deploy
- Typecheck: `pnpm exec tsc --noEmit` (passed, 0 errors)
- Unit tests: `pnpm test` (`vitest run`: 8 files, 40 tests passed)
- Web PWA export (`cuang.dev` subpath): `pnpm build:web:cuang`
- Local Web E2E: `pnpm test:e2e` (10 flows passed, 0 console/page/request errors)
- Live Web E2E: `E2E_URL=https://cuang.dev/projects/cscanner/ pnpm test:e2e` (10 flows passed, 0 errors)
- Generate download page (after downloading the CI APK with `gh run download <run> -n cscanner-android-apk -D build-output`): `node scripts/generate-download-page.mjs` (prefix `NO_IN_APP_APK=1` only for a release with a new package id or key)
- Deploy to `docker-host` nginx (`projects-cuang-nginx`): `./scripts/deploy-cuang.sh`. Its second half rewrites the root-owned nginx.conf; when only files changed, the first half (tar to the host copy, then `docker cp`) is enough, which is what 1.1.1 did.

## Gotchas
- **Release signing (from 1.1.1):** CI re-signs the APK with CScanner's private key from the `ANDROID_KEYSTORE_BASE64`, `ANDROID_KEYSTORE_PASS`, `ANDROID_KEY_PASS` and `ANDROID_KEY_ALIAS` (`cscanner`) secrets. Certificate SHA-256 `7F:4D:81:EC:2D:50:8A:9F:3B:BC:8B:16:DF:5E:CF:3D:AA:30:71:48:4A:BD:04:0D:1D:93:31:45:49:D9:60:A2`. The keystore itself is kept privately outside the repo (ask the user). Losing it means users must reinstall to update. 1.1.0 and older were signed with the public Android debug key.
- **Metro `ExponentConstants` cache**: `scripts/build-pwa.mjs` runs `npx expo export --platform web --clear` because Metro caches serialized `app.json` manifest values across rebuilds.
- **No local Android SDK/JDK**: Never install Android SDK locally or run Gradle on `docker-host` (2 GiB RAM); always build Android APKs via `.github/workflows/build.yml`.
- **Android JVM unit tests**: Do not call `android.net.Uri.parse` inside pure companion helpers tested under `:cscanner-mlkit:testDebugUnitTest` without Robolectric; use pure Kotlin/Java URI parsing (`parseLocalOrContentUri`).
- **Playwright `export.tsx` switches**: `scripts/e2e-web.mjs` toggles PDF encryption via the second visible Switch on `ExportScreen`; preserve switch ordering.
- **Public reverse proxy headers**: `projects-cuang-nginx` emits CSP/XFO/nosniff/Referrer-Policy/Permissions-Policy on port `8095`, but the upstream `portfolio-web` Express proxy in front of Cloudflare strips `Content-Security-Policy` and `X-Frame-Options` from responses at `https://cuang.dev/projects/*`.
