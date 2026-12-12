# GigLens GitHub Pages Deployment

GigLens 4.7.0 is a static, local-first PWA. It does not require a backend, database server, API key, password, environment variable, or build command.

## Publish from an iPhone or iPad

1. Extract the GigLens release ZIP in the Files app.
2. Open the GitHub repository in Safari or the GitHub app.
3. Upload the **contents** of the extracted folder to the repository root. `index.html` must be visible at the top level; do not upload only the ZIP and do not leave the files inside another folder.
4. Confirm the repository root contains at least:
   - `index.html`
   - `styles.css`
   - `app.js`
   - `manifest.json`
   - `service-worker.js`
   - `.nojekyll`
   - `404.html`
   - `404.js`
   - `icons/`
5. Commit the files to the `main` branch.
6. Open **Repository Settings → Pages**.
7. Under **Build and deployment**, choose **Deploy from a branch**.
8. Select `main`, choose `/root`, and save.
9. Wait for the Pages deployment to finish, then open the published HTTPS address.

For a project repository, the address normally follows this shape:

```text
https://YOUR-USERNAME.github.io/YOUR-REPOSITORY/
```

All runtime paths are relative, so GigLens works from a GitHub Pages project subdirectory.

## Upgrade an existing GigLens deployment

1. Save any unfinished entries. From the app or browser containing the ledger, export a JSON backup under **History → Export & backup**.
2. Publish the reviewed release on the configured Pages branch. Keep the same site origin and path, and publish `index.html`, `app.js`, `styles.css`, `manifest.json`, `service-worker.js`, `apple-touch-icon.png`, `favicon.png` and `icons/` together.
3. Wait for the Pages deployment to complete. Open GigLens online from the same browser or installed app and close any other GigLens windows.
4. When offered, tap **Update app**. Reopen the app and check for v4.7.0 in the footer. Verify your saved totals before entering new deliveries.
5. Reload offline after the first successful installation. Manual tracking, history and exports should work. Reconnect for screenshot recognition.

The app continues to use `giglens.state.v2`. The 4.7.0 service worker uses a cache name ending in `v47-driver-dashboard`. Avoid clearing website data to troubleshoot an update because this can erase saved records.

## Install on an iPhone

1. Open the published GigLens URL in Safari, not an in-app browser.
2. Tap **Share**.
3. Tap **Add to Home Screen**.
4. Confirm the name **GigLens** and tap **Add**.
5. Launch GigLens from the new Home Screen icon.

iOS caches Home Screen artwork aggressively. If an older shortcut still shows the wrong or blank icon, remove that shortcut, reload the published site in Safari, and add it to the Home Screen again.

## Release verification checklist

- GigLens opens from the GitHub Pages URL without a blank screen.
- The lens icon appears in Safari and on a newly added Home Screen shortcut.
- A manual delivery saves and remains after reload.
- Quick Add accepts an explicit `0` when mileage is not available yet.
- Starting, pausing, resuming, and ending a shift produces break-adjusted active time.
- Tax Settings defaults to Automatic and explains the Jan–Jun / Jul–Dec 2026 rate split.
- History shows older records through the working Show Older History action when more than 30 days exist.
- Screenshot scanning completes, fails with an editable fallback, or times out clearly; it never remains indefinitely in a loading state.
- The first OCR scan is tested while online because the pinned OCR components are loaded on demand.
- History, Analytics, CSV export, JSON backup, import preview, and restore work.
- After the shell has loaded online once, the core app opens in Airplane Mode. OCR may still need internet unless its remote components are already available to the browser.

## Troubleshooting

### GitHub Pages reports a failed deployment

- Confirm `index.html` is at the repository root.
- Confirm Pages is configured for `main` and `/root`.
- Confirm `.nojekyll` is committed.
- Upload extracted files, not only the release ZIP.
- Open the failed Pages deployment under **Actions** for the exact error.

### The app shows an old version

Wait for the current Pages deployment to finish. When GigLens shows “An update is ready,” save or export any draft, close other GigLens windows, and tap Update app. Version 4.6.0 keeps one coherent cached release until activation and isolates new cache names by hosting scope. Old unscoped caches are left untouched to avoid deleting another Pages app's data.

### Screenshot OCR cannot load

Check the internet connection and retry. GigLens loads the pinned OCR library only when scanning begins so a slow third-party script cannot delay normal app startup. Manual entry, tracking, analytics, and exports remain available when OCR is unavailable.

### Local records are missing

GigLens data belongs to the exact site origin and browser profile. Private browsing, clearing Safari website data, changing the GitHub Pages URL, or switching devices can create a separate empty store. Restore a previously exported GigLens JSON backup when needed.

## Optional local verification

```bash
npm run syntax
npm run smoke
npm test
npm run safari
```


## Rollback

Keep the last known working commit available. Export the latest ledger from the installed version before reverting the deployment. Versions before 4.6 cannot read the combined local state. Use a JSON backup to transfer records if needed. Review the backup preview carefully and check the result before making additional edits.
