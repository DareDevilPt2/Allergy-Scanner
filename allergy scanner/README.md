# Allergen Scanner

> **Disclaimer.** This app is an informational aid only. It is not medical advice and does not guarantee that any product is free of an allergen. Product data is crowd-sourced and may be wrong, incomplete or outdated, and recipes can change. Cross-contamination may not be listed. Always read the label on the package before eating, and contact the manufacturer if you are unsure. Follow your doctor's advice about your allergies. If you think you are having a serious allergic reaction, use your prescribed emergency medicine and call emergency services right away. Use this app at your own risk.

A mobile web app that scans a food barcode and warns you if the product contains, or may contain, any allergen you picked. It runs entirely in the browser: no backend, no accounts, no API keys. Product data comes from [Open Food Facts](https://world.openfoodfacts.org).

Before publishing, replace `[YOUR NAME]` in [LICENSE](LICENSE).

## What it does

- **First run:** shows the disclaimer (you must tap "I understand"), then asks you to pick allergens. Nothing is preselected and you can't scan with an empty list.
- **Allergens:** peanuts, tree nuts, eggs, milk, wheat (including flour), gluten (wheat, barley, rye), soy, fish, shellfish, sesame, an "All nuts" shortcut, and your own ingredients with optional other names.
- **Scanning:** rear camera. It uses the browser's built-in `BarcodeDetector` where it exists (Chrome on Android) and the [barcode-detector](https://github.com/Sec-ant/barcode-detector) library (zxing-wasm, loaded from jsDelivr) elsewhere, including iPhone. UPC-A, UPC-E, EAN-13 and EAN-8. You can always type the number instead.
- **Results** (only your allergens are ever shown):
  - **Contains** (red, ⛔), then alternatives.
  - **May contain** (amber, dashed border, ⚠️).
  - **Can't check** (purple, double border, ?) when the product isn't found or its data is missing, incomplete or not in English.
  - **No listed match. Check the label.** (grey, ℹ️). It never says "safe" and never shows a checkmark.
  - **Errors** (offline, timeout, server problems) get their own striped screen that says "This is an error, not a result."
- **Alternatives:** shown only for Contains results. Up to 5 products from the same category, ranked by how many categories they share with the scanned product, then US products first, then popularity. Any product that contains or may contain one of your allergens is left out, and so is any product whose ingredient data is missing, incomplete or not in English. If none qualify, the app says so.

## How the matching works

The code is in [js/matcher.js](js/matcher.js) and [js/allergens.js](js/allergens.js). For every allergen you picked, it checks all three of:

1. the product's declared allergen tags (`allergens_tags`),
2. its trace tags (`traces_tags`), which count as "may contain",
3. its ingredient text. Sentences like "may contain…", "made in a facility that also processes…" or "shared equipment" count as "may contain". The rest of the list counts as "contains".

Points checked against Open Food Facts' own allergen list (December 2026):

- **Wheat has no tag of its own.** OFF files wheat, barley, rye, oats and spelt under `en:gluten`, so the app works out wheat from the ingredient text. If a product is tagged gluten and the text doesn't show which grain (or there is no text), you get **"May contain wheat"** with the reason.
- **Synonyms** such as albumin, ovalbumin and mayonnaise (egg); casein, caseinate, whey, lactose, ghee and butter (milk); tahini (sesame); tofu, edamame and miso (soy); spelt, semolina, durum, and plain "flour", which on US labels means wheat flour.
- **False matches avoided:** eggplant, coconut, almond or oat milk, peanut or cocoa butter, butter beans, cream of tartar, lactic acid, rice or buckwheat flour, nutmeg, water chestnut, oyster mushroom, maltodextrin, and claims like "dairy-free".
- **Language check:** a real problem found while testing. Some OFF products store French, Spanish or Slovak text in the *English* ingredient field, or are marked as English when they aren't, and often have no allergen tags either. The app checks that the text actually reads as English. If it doesn't, the product is marked "Can't check" and never suggested as an alternative. Against 174 real US products, this check rejected 6 lists, all of which really were in another language. It rejected none of the English ones.
- **Custom ingredients** are matched against the ingredient text, plus any allergen tag with the same name. The app tells you this is less reliable.

Run the tests (needs [Node.js](https://nodejs.org) 20 or newer):

```powershell
npm test
```

## Files

| File | What it is |
|---|---|
| `index.html`, `css/style.css` | The page and its styles |
| `js/app.js` | Screens and buttons |
| `js/matcher.js`, `js/allergens.js` | Allergen matching (tested) |
| `js/barcode.js` | Check digits, UPC-E expansion (tested) |
| `js/alternatives.js` | Choosing and ranking alternatives (tested) |
| `js/off-api.js` | Open Food Facts requests |
| `js/scanner.js` | Camera and barcode reading |
| **`js/store-config.js`** | **Store links and affiliate codes: the one file to edit** |
| **`js/app-config.js`** | **GoatCounter code and app name** |
| `js/store-links.js`, `js/analytics.js` | Builds store links, counts taps (tested) |
| `sw.js`, `manifest.webmanifest`, `icons/` | Home-screen app support and offline start-up |
| `tests/` | Automated tests |
| `tools/serve.mjs` | Local test server (`node tools/serve.mjs`) |
| `tools/make-icons.mjs` | Regenerates the icons |

## Put it on GitHub Pages

1. Sign in at [github.com](https://github.com) (or create a free account).
2. Click **+** (top right) > **New repository**. Name it, for example `allergy-scanner`. Make it **Public** (free GitHub Pages needs a public repository). Don't add a README. Click **Create repository**.
3. Upload the files, either way:
   - **In the browser:** on the new repository's page, click **uploading an existing file**. Drag in *everything inside* the `allergy scanner` folder (including the `js`, `css`, `icons`, `tests` and `tools` folders, and the `.nojekyll` file). Click **Commit changes**. If File Explorer hides `.nojekyll`, turn on View > Show > Hidden items.
   - **With Git:** in PowerShell, in the project folder, run these (replace `YOUR-USERNAME`):

     ```powershell
     git init
     ```
     ```powershell
     git add .
     ```
     ```powershell
     git commit -m "First version"
     ```
     ```powershell
     git branch -M main
     ```
     ```powershell
     git remote add origin https://github.com/YOUR-USERNAME/allergy-scanner.git
     ```
     ```powershell
     git push -u origin main
     ```
4. In the repository, go to **Settings** > **Pages**. Under **Build and deployment**, set **Source** to **Deploy from a branch**, the branch to **main** and the folder to **/ (root)**. Click **Save**.
5. Wait a minute or two, then refresh the Pages settings. It shows your address, for example `https://YOUR-USERNAME.github.io/allergy-scanner/`. It uses HTTPS, which the camera needs.
6. Optional: put your repository URL in `contactUrl` in `js/app-config.js`. Open Food Facts asks apps to identify themselves.

**When you change files later:** also change `VERSION` at the top of `sw.js` (for example `v1.0.1`). Otherwise phones that added the app to their home screen may keep the old version for one extra launch.

## Add it to your home screen

**iPhone (Safari):**
1. Open the site address in **Safari**.
2. Tap the **Share** button (the square with an arrow).
3. Scroll down and tap **Add to Home Screen**, then **Add**.
4. Open it from the new icon. The first scan asks for camera permission. iOS may ask again after the app has been closed for a while.

**Android (Chrome):**
1. Open the site address in **Chrome**.
2. Tap the **⋮** menu (top right).
3. Tap **Add to Home screen** (or **Install app**), then **Add** / **Install**.
4. Open it from the new icon and allow the camera when asked.

## Click counting with GoatCounter

The app counts taps on store links, and **only the store name** is sent (`store-amazon`, `store-instacart`, `store-doordash`). It doesn't load GoatCounter's script, which would send the page address, title, referrer and screen size. Instead it builds the request itself, with no referrer and no cookies. If counting is blocked (by an ad blocker, for example), nothing else changes.

Setup:
1. Go to [goatcounter.com](https://www.goatcounter.com) and click **Sign up**. Choose a code (for example `myallergenapp`, which gives you `myallergenapp.goatcounter.com`), and enter your email and a password.
2. Open `js/app-config.js`, put your code in `goatcounterCode: 'myallergenapp'`, and upload the change.
3. In the GoatCounter dashboard, open **Settings**. Turn off every data-collection option you don't need. The privacy note assumes this. The docs say you can turn off collecting browser, system, location, language and screen size, and turn off **Sessions** (Settings > Data collection). I couldn't confirm the exact checkbox names, so turn off whatever is listed there.
4. Taps appear in the dashboard's list of pages/events as `store-amazon` and so on. Stats update after about 10 seconds.
5. GoatCounter's terms allow free use for personal sites and small-to-medium businesses. They don't mention affiliate links, so if you add affiliate codes, email support@goatcounter.com to confirm it's fine.

## Store links and affiliate codes

- Each alternative gets plain search links on **Amazon** (`amazon.com/s?k=…`), **Instacart** (`instacart.com/store/s?k=…`) and **DoorDash** (`doordash.com/search/store/…/`), built from the brand and product name. I opened the Instacart and DoorDash links in a browser and both showed matching grocery products. My browser was blocked from opening Amazon, so I couldn't test that link, but it is Amazon's standard search address.
- All settings are in [`js/store-config.js`](js/store-config.js). There are **no affiliate codes** in it. Links are added only after the alternatives are chosen and ordered, so codes can never affect which products appear or their order.
- Next to the links, the app says the store's listing may be a different version of the product and to check the label on arrival.
- **Disclosure:** it is off while no code is set. Once you add a code, "We may earn a commission if you buy through these links." appears next to the links, plus any statement that store requires.
  - **Amazon Associates** (Operating Agreement, checked December 2026) requires this exact sentence, clearly and prominently: *"As an Amazon Associate I earn from qualifying purchases."* It is already set as Amazon's `requiredDisclosure`. Amazon's tag is a plain URL parameter (`tag=yourid-20`). Amazon also forbids hiding or shortening the links, and limits use in apps. A home-screen web app is still a website, but check this with Amazon if you're unsure.
  - **Instacart and DoorDash:** I couldn't find or read their current affiliate terms. Both programs may use tracking redirect links (through networks like Impact) rather than a URL parameter. `store-config.js` supports either (`affiliate.code` + `param`, or `affiliate.urlTemplate`). Read each program's rules when you join, and add any required wording to its `requiredDisclosure`.
  - The FTC's guidance is to put the disclosure clearly and close to the links, which is where the app shows it.

## Privacy: what is actually collected

The privacy note in the app (Privacy link at the bottom of every screen) was checked against what the code and services do:

| Who | What they receive |
|---|---|
| **Your phone** | Your allergen list and the "I understand" flag, in localStorage. Never sent anywhere. |
| **Open Food Facts** | The barcode (product lookup). For alternatives, the product's category only, never your allergens. Like any website, it also gets your IP address and browser details (User-Agent). Product photos load from its image server. |
| **GoatCounter** (only if you set a code) | The store name on each tap, plus IP address and User-Agent, which come with every web request. According to GoatCounter's privacy policy, these are used for country and browser stats and session counting, and the raw IP and User-Agent are not stored. No cookies. |
| **jsDelivr** | Only on phones without a built-in barcode reader, such as iPhones: the request for the barcode library, with IP address and User-Agent. |
| **GitHub Pages** | Hosts the site. GitHub says Pages may log visitors' IP addresses for security. |
| **Stores** | Only when someone taps a link. No referrer is sent. They have their own privacy policies. |

What I changed from your draft: it now says GoatCounter also receives the IP address and browser details. It also mentions Open Food Facts' photos and the category search, jsDelivr, GitHub Pages logging, and that there are no cookies. Nothing about allergens, barcodes, products or results is ever put in the page address or title. The page sets `referrer` to `no-referrer`.

## Testing the camera on real phones

Open the GitHub Pages (https) address on each phone.

**iPhone (Safari), and again from the home-screen icon:**
- [ ] Tapping **Scan a barcode** shows the camera permission prompt. Allow it.
- [ ] The **rear** camera is used and the picture appears inside the page, not full screen.
- [ ] A UPC-A (12-digit, most US products) barcode scans within a few seconds.
- [ ] An EAN-13 (13-digit, many imported products) barcode scans.
- [ ] A small UPC-E barcode (8 digits, small cans and gum) scans.
- [ ] Deny permission (Settings > Apps > Safari > Camera > Deny): the app shows the "Camera access is turned off" message with steps, not a blank screen.
- [ ] Typing a barcode by hand works.
- [ ] Turn on Airplane Mode and look up a product: you see the offline banner and the error screen, never "No listed match".

**Android (Chrome), and again from the home-screen icon:**
- [ ] Same checks as above. Permission is reset at the icon left of the address bar > Permissions.
- [ ] The **Back** button returns to the app's home screen instead of leaving the app.

**On both:** a product you know contains one of your allergens shows red **Contains**. A product with a "may contain" line on the package shows amber. Store links open the store's search page.

## Not tested

- **Live camera scanning on a real phone.** My browser has no camera. I checked the camera-denied message, and I checked the fallback barcode reader by having it decode a barcode drawn on screen (it read an EAN-13 correctly in about 0.3 seconds), but not a camera feed on iPhone or Android.
- **The Amazon search link** (my browser was blocked from opening Amazon). Instacart and DoorDash were checked on desktop only. On a phone they may open the store's app instead.
- **GoatCounter receiving a tap.** The code and the exact request were tested with a fake counter, but there was no real GoatCounter account. After setup, tap a store link and check the dashboard.
- **Instacart and DoorDash affiliate rules** (couldn't read them).
- Data quality is limited by Open Food Facts. For example, a hot sauce is filed under "sweet spreads" there, so it can show up as an alternative to a chocolate spread. Alternatives are ranked by shared categories to keep the closest matches on top, but odd entries can still appear.
