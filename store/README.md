# Microsoft Store version

The Store version is the same app in a different package. Microsoft signs it, so Windows shows no install warning, and the Store installs its updates. The website version and its releases don't change.

| File | What it's for |
| --- | --- |
| `identity.json` | The package name and publisher, which must match Partner Center exactly |
| `electron-builder.js` | Builds the package from the same contents as `package.json`'s `build` |
| `../build/appx-manifest.xml`, `../build/appx/` | Package manifest and icons (`python3 tools/store-assets.py` remakes the icons) |
| `test-package.ps1`, `check-installed.mjs` | Installs a test-signed copy on the build machine and checks it |
| `certification-kit.ps1` | Runs Microsoft's own certification checks |
| `privacy.html` | The privacy policy the Store needs, to go on the download site |

## Once the app name is reserved

1. In Partner Center, open the app, then Product management → Product identity.
2. Copy the three values into `identity.json`: Package/Identity/Name to `identityName`, Package/Identity/Publisher to `publisher`, and Package/Properties/PublisherDisplayName to `publisherDisplayName`. Set `reserved` to `true`. They aren't secret: every installed copy contains them.

## For each version

Only stable versions go in the Store.

1. Run the "Microsoft Store package" workflow from the Actions page, on that version's tag.
2. Download the `microsoft-store-package` artifact and unzip it.
3. Upload the `.appx` in Partner Center. It isn't signed, which is right: the Store signs it.

Each upload needs a higher version number than the last one.

## How it differs from the website version

- The in-app updater, the beta option and the Beta label are off (`src/store.js`, `IS_STORE`).
- Windows keeps settings, backups and the log in the package's own folder, and deletes them when StageQ is uninstalled. Shows are saved in the person's own folders as usual.
- The manifest adds a firewall rule, so remote control works without Windows asking after every update.

To see its screens while developing: `MSP_STORE=1 npm start`.
