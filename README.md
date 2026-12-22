# Raasta

**[Open Raasta](https://places-and-plan.vercel.app/)** · [Download APK for Android 8+](https://places-and-plan.vercel.app/Raasta.apk)

A food-first Indian road trip planner for desktop, mobile browsers and Android 8 or later. Pick a starting city and destination, or type a route such as `Bangalore to Mysore`. Open **On the way**, **Where to eat** and **What to see** to browse stops. Open a card for the suggested order or visiting tip and its source. Some chains have separate links for the branch and the brand’s menu. Check individual outlets for availability.

## Try a trip

1. Select **Delhi → Jaipur** on the home page.
2. Choose **Go via a town** and select **Behror**. The offline route changes from about 293 km to 261 km. The second route has six food stops at the default 10 km radius.
3. Add Old Rao Hotel or a stop of your choice. **Open in Google Maps** passes stops in driving order to the external Maps app or website. There is room for up to three waypoints including the optional town. Maps may choose a different road.
4. Tap the heart to save the trip on this device. Changing its food stops updates the saved trip. **Saved → Clear all** removes bookmarks from this browser or app.

Try **Lucknow → Varanasi** for a second example. Choose **Explore route options** to see the dahi jalebi at Maurya Misthan Bhandar in Ayodhya. The town is about 44 km from the direct route in a straight line. Select it to see a new route, time and distance. On **Chennai → Madurai**, the 10 km list includes both biryani and sweet shops.

The catalogue contains 4,691 searchable town and city entries, 383 food stops and 321 sights. **Explore** lists 133 destinations with both food and sights. Many routes have limited coverage. When an area is missing, the planner offers nearby guides where available. See [the data notes](DATA.md) for location accuracy, source selection and updates.

## Use the downloads

| File | How to use it |
| --- | --- |
| `Raasta.html` | Download and open in a current desktop browser. The planner runs locally. File viewers that disable scripts cannot run it. Local bookmarks depend on browser storage permissions. |
| `Raasta.apk` | Open on Android 8 or later. If prompted, allow installation from the trusted app used to open the file. The signed build uses INTERNET for the visit count. Trip planning still works offline. |
| `Raasta-web.zip` | Unzip and run `node server.mjs` with Node 22 or newer in the extracted directory. No npm install is needed for this package. Or serve the contents of `dist/` on a static HTTPS host for offline routing. |
| `Raasta-sources.csv` | Open as UTF-8 in a spreadsheet. Each row lists one recommendation, its source, suggested dishes or tip, and location precision for food entries. |
| `Raasta-source.zip` | Source, data, artwork, fonts, tests and build tools. Rebuild using the instructions below. |

To install a hosted web app, use the browser’s **Install app** or **Add to Home Screen** action. The service worker caches static files on HTTPS or a local development origin. Let the first load finish while connected.

## Development

Use Node 22 or newer and npm. Run these commands in the repository root.

```sh
npm ci --no-audit --no-fund
npm test
npm start
```

`npm test` builds the catalogue and web editions, then runs the data, routing, privacy and server tests. `npm start` serves the result on port 3000. The default bind address is 0.0.0.0. Set `HOST` or `PORT` to change it. `npm run dev` rebuilds once and starts the server. Rebuild after changes and restart if you add or remove assets. Production hosting needs HTTPS for the service worker.

For UI checks in a second shell, use Python 3 with Playwright and Chromium. Leave the web server running without a Maps key.

```sh
python3 -m pip install playwright
npm run test:browser
# Other Chromium installations or ports
python3 tests/browser.py --binary /path/to/chromium --base http://127.0.0.1:3000/
```

The browser checks exercise desktop and mobile layouts, standalone HTML isolated from other files, storage restrictions, the offline service worker, simulated Routes API results and a service outage. They make no billable requests to Google.

## Android

The APK uses native Android views and Java. Its road graph, typefaces, illustrations, dishes and sights are local assets. On the Debian 13 x86-64 Cloud image use the setup script with the installed OpenJDK 21 runtime, curl, unzip, zip, dpkg, sha256sum and OpenSSL. It downloads Android SDK components from Google and, if necessary, the Java compiler from Debian. The script checks pinned SHA-256 digests. Use the SDK under its [licence terms](https://developer.android.com/studio/terms).

```sh
bash android/prepare-linux.sh
npm run test:android
npm run apk
```

The Android scripts load `.cache/android-sdk/env.sh` automatically if `ANDROID_HOME` is unset. With an existing Android Studio installation, install platform 35 and build-tools 35.0.0, set `ANDROID_HOME` to that SDK and set `JAVA_HOME` to JDK 21. Bash, zip and OpenSSL are needed. The build uses aapt2, javac, d8, zipalign and apksigner directly. It verifies the signature and alignment of `out/Raasta.apk`. For a connected test device with USB debugging enabled, use `adb install -r out/Raasta.apk`.

The default sideload signing key and password are stored privately at `~/.local/share/raasta/` on the build machine. They are excluded from all packages. Securely retain this key for future updates of that installation. For a public release, use your own signing keystore from the beginning via `RAASTA_KEYSTORE` and the secret `RAASTA_STORE_PASS`. Increase `versionCode` in `android/AndroidManifest.xml` for updates. Android requires a matching certificate to install an update over an existing app.

## Optional live Google routing

The downloads need no API key. The sole external API integration is the Google Maps Platform [Routes API](https://developers.google.com/maps/documentation/routes/compute_route_directions). It uses the recommended driving route with traffic-aware routing. Neither app runs an AI service, a places API or a third-party tracking service.

1. Enable the Routes API and billing in a Google Cloud project. Restrict the server key to that API and the server’s outbound IP addresses when possible. Set quotas and billing alerts.
2. Bind `GOOGLE_MAPS_API_KEY` as a secret in the server environment. In Codex Cloud the target host is `routes.googleapis.com`. Restart `node server.mjs` after binding the secret. Keep keys out of the HTML, APK, command history, Git and public environment files.
3. Serve the Node app behind HTTPS at the root of your domain. Forward the original Host header. Disable request, query and body logging at the reverse proxy, load balancer and hosting layer. Test a trip and check for **Route from Google Maps**. The proxy accepts only catalogue coordinates, limits the request size and enforces an aggregate ceiling of 30 requests per minute per server process. Configure `ROUTES_PER_MINUTE` to suit your quota. Also enforce quotas at Google, since clients can imitate Origin headers.
4. For connected Android builds, use `RAASTA_ROUTE_ORIGIN=https://your-domain.example npm run apk`. Replace the example origin with your HTTPS server, with no path or trailing slash. This adds the server’s route URL. The standalone HTML remains local.

Opening a trip in a connected edition sends only the selected town coordinates in the routing request. Google receives the route coordinates from the server. Recommendations and proximity checks run on the device. The software keeps responses in memory only and falls back to OpenStreetMap on failure. Google routes are attributed separately and never drawn on the OpenStreetMap overview. Check current Maps Platform terms and attribution requirements before publishing.

## App and website visits

The footer shows one combined **App + web visits** total. Each online page load (including refreshes) and each Android process start sends one empty POST to the live site's `/visits` endpoint. Navigating between screens does not count again. Offline opens are skipped. The standalone HTML and local development site do not send visits. The number includes repeats and can include automated requests. It cannot measure unique people.

To activate the counter, connect a persistent Redis database to the production Vercel project under **Storage**. Set the server-only `REDIS_URL` (or `KV_URL`) to the TLS connection string beginning with `rediss://` and redeploy. The function atomically increments a single integer, `raasta:visits:v1`. It stores no visitor identifiers, timestamps, routes or device data. The count begins with the first successful request. When storage is unavailable, the planner keeps working and the footer reports that the count is unavailable.

## Privacy and limitations

There is no account, GPS request, third-party analytics, advertising ID, tracking cookie, user database or request log in Raasta. Unsaved searches and routes stay in memory. Only explicit saves and their chosen waypoints use app storage. External links open a different service that processes requests under its own policies. Browsers, keyboards, operating systems and hosting providers have independent privacy settings.

Offline times and distances are estimates between town centres. They omit live traffic, street-level restrictions, closures and food-stop detours. The route radius is measured in a straight line. Check the correct branch, road access, opening times and menu before driving. Use a navigation app for the actual drive.

## Distribution

`npm run release` runs the build, web tests and native routing tests, signs the APK and writes ZIP files, the source index and checksums into `out/`. Run the browser checks separately against the running server. See [third-party notices](THIRD_PARTY_NOTICES.txt) and [data provenance](DATA.md) before distributing.

## Vercel

The website serves the signed release in `downloads/Raasta.apk`. For an update, verify the signing certificate and version of `out/Raasta.apk`, replace the published copy, and update the button’s file size.

Import the repository root with the included `vercel.json`. The default build publishes the offline planner. To enable Google routing, add a server-only `GOOGLE_MAPS_API_KEY` in Vercel project settings and redeploy. Restrict the key to Routes API and set a Google Cloud quota. The function's request limit applies per instance. The app does not log trips. Review Vercel's separate infrastructure log settings before launch.
