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

## Package identity

`identity.json` holds the values from Partner Center (Product management → Product identity) for the reserved name "MSP StageQ". They must match exactly or the upload is refused. They aren't secret: every installed copy contains them.

## For each version

For now the Store gets betas that MSP has tried and picked, not every one. It moves to stable versions once one includes the Store changes. The Store installs updates by itself, so everyone there gets whatever is submitted.

1. Run the "Microsoft Store package" workflow from the Actions page, on that version's tag.
2. Download the `microsoft-store-package` artifact and unzip it.
3. Upload the `.appx` in Partner Center. It isn't signed, which is right: the Store signs it.

Each upload needs a higher version number than the last one. The Beta label comes from `channels.json` at the time of the build, and the Store version never checks it again. So a beta that later becomes stable keeps its label in the Store until the next upload, and a stable package must be built after `channels.json` names that version.

## Trying it on a real computer first

The `stageq-store-test-for-your-computer` artifact has a test-signed copy and its certificate, good for 30 days. Unzip it, then:

1. Open the certificate, choose Install Certificate, then Local Machine, then "Place all certificates in the following store", and pick Trusted People.
2. Open the `.appx` and choose Install.

Afterwards uninstall that copy, and remove the certificate in "Manage computer certificates" (Trusted People, Certificates). Uninstall it before installing StageQ from the Store.

## How it differs from the website version

- The in-app updater and the "Get beta updates" option are off (`src/store.js`, `IS_STORE`).
- Windows keeps settings, backups and the log in the package's own folder, and deletes them when StageQ is uninstalled. Shows are saved in the person's own folders as usual.
- The manifest adds a firewall rule, so remote control works without Windows asking after every update.

To see its screens while developing: `MSP_STORE=1 npm start`.
