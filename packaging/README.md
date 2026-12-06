# Riya Chess apps: Android APK and Linux snap

This folder turns the Riya website into two apps:

- **Android**: an APK made with Capacitor, to share as a download.
- **Linux**: a snap made with Electron, for the Snap Store (Ubuntu App Center).

Both contain the whole site, including all 100,000 puzzles and both engines, so everything works offline except
online play. Online play works between the apps and the website: invite links made in an app point to
<https://theraghavraman.github.io/riya/play/online/>, and an app can join a link pasted into
"Have an invite link?" on its Play a friend page.

## What is in this folder

| File | What it does |
| --- | --- |
| `main.js` | The desktop app: serves the site from `app://riya/` and adds the headers the multi-threaded engine needs |
| `package.json` | App name (`riya`), version, Snap Store summary and description, snap permissions |
| `capacitor.config.json` | Android app ID `io.github.theraghavraman.riya` |
| `build/icon.png` | App icon |
| `scripts/build-app.sh` | Builds the site for the apps (no `/riya` prefix, no offline-cache worker, no "Install" links) into `app/` |
| `scripts/android-build.sh` | Makes the Android project and builds the APKs |
| `scripts/snap-test.sh` + `scripts/app-check.mjs`, `scripts/android-check.sh` + `scripts/android-check.mjs` | Install each app and check it: engines, a bot game, puzzles, a variant, online play, About links, data kept after a restart |
| `scripts/store-screenshots.mjs` | Takes the store screenshots |

## Building (GitHub does it)

Open the repository's **Actions** tab, choose **Build apps**, then **Run workflow**. It builds both apps from
`main`, installs the snap under real snapd and the APK on an Android emulator, and checks them. When it finishes,
the run's page has these downloads:

- `android-apk`: the APK
- `snap`: the snap
- `store-screenshots`: `desktop-*.png` (2560×1600) for the Snap Store, `phone-*.png` (1170×2532) for sharing
- `snap-checks`, `android-checks`: what the checks saw

The run's options:

- **Test the APK on an Android emulator**: on by default.
- **Upload the snap to the Snap Store**: needs the `SNAPCRAFT_STORE_CREDENTIALS` secret (below).
- **Publish the APK and snap as a GitHub release**: creates release `app-v<version>` with both files, so you can
  share one download link. Needs the signing key secrets (below).

## Signing key (Android)

Phones only install an update over an existing app if both were signed with the same key. Without a key, each
build gets a new throwaway one and people would have to uninstall (and lose their games) to update. So keep one
key for the app's whole life:

- Secret `ANDROID_KEYSTORE_BASE64`: the key file (PKCS#12), base64-encoded.
- Secret `ANDROID_KEYSTORE_PASSWORD`: its password.

Keep a copy of the key file and password somewhere safe outside GitHub. If they are lost, no update can ever
install over the current app.

## Sharing the APK

Run **Build apps** with **Publish the APK and snap as a GitHub release** ticked, then share the release page,
<https://github.com/theraghavraman/riya/releases>. On the phone: download the `.apk`, open it, and allow
installing apps from the browser when Android asks.

## Publishing the snap

1. **Snap Store account**: sign in at <https://snapcraft.io> with an Ubuntu One account and choose a publisher name.
2. **Reserve the name** `riya` at <https://snapcraft.io/register-snap> (or `snapcraft register riya`).
   If it is taken, pick another (lowercase letters, digits and hyphens), and change `"name"` in `package.json`,
   `/snap/bin/riya` and `riya` in `scripts/snap-test.sh`, and `riya.desktop` in `package.json`.
3. **Upload key for GitHub**: on a computer with snapcraft (`brew install snapcraft` on a Mac), run

   ```
   snapcraft login
   snapcraft export-login --snaps=riya --acls package_access,package_push,package_update,package_release credentials.txt
   ```

   Add the contents of `credentials.txt` as the repository secret `SNAPCRAFT_STORE_CREDENTIALS`
   (**Settings → Secrets and variables → Actions → New repository secret**), then delete the file.
4. **Upload**: run **Build apps** with **Upload the snap to the Snap Store** ticked. It goes to the `edge` channel.
   Try it with `sudo snap install riya --edge`, then make it public:

   ```
   snapcraft release riya <revision> stable
   ```

   The snap asks for `network` (online play) and `home` (saving and opening PGN files), which the Store reviews
   automatically; if a person needs to look, the Snap Store emails you.
5. **Store page**: at <https://snapcraft.io>, open the snap, then **Listing**. Add the `desktop-*.png` screenshots,
   set the category to **Games**, the licence to **GPL-3.0-only**, and the source code link to
   <https://github.com/theraghavraman/riya>.

## Releasing an update

1. Raise `"version"` in `package.json` (and `package-lock.json`) in this folder and push to `main`.
2. Run **Build apps** with the boxes you need ticked.
3. For the snap: `snapcraft release riya <new revision> stable` after trying the edge build.

## Licence

Riya is GPL-3.0-only and the apps include GPL engines (Stockfish and Fairy-Stockfish). Each app's About page links the
exact source of that build: this repository at the commit it was built from, and the two engine sources.
