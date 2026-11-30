# CookieManager

Useful Privacy tool for managing your cookies and local storage across multiple sites in one clean dashboard.

> [!important]
> THIS IS NOT PROFESSIONAL
> This is a personal project that I decided to upload, it is not guaranteed to get updates.
> It is not meant to be used in production environments.

> [!warning]
> This was designed for mobile devices.
> Also note thst changing extension title may not work on custom browser forks like titanium or vanadium.
---

## Features

### Cookie & Local Storage Management
* **Inspect & Filter:** View cookies and `localStorage` entries in separate tabs with live counters and search filtering by key, name, value, domain, or origin.
* **Domain Scoping:** Filter entries by **Current Domain** (including root domain matching), **Subdomains**, or view all entries at once.
* **Add & Edit:** Create new cookies (with path, SameSite, Secure, and HttpOnly options) or `localStorage` entries, or edit existing ones in place.
* **Copy Values:** Quickly copy any cookie or `localStorage` value to your clipboard.
* **Lock Protection:** Lock individual entries so they can't be accidentally deleted—individually or via **Delete All Unlocked**—and optionally hide locked items from the view.
* **Import & Export:** Export a JSON snapshot of your cookies, `localStorage` entries, and lock states, or import a JSON file back in.

### Site Targeting & Diagnostics
* **Target Site Selector:** Type a site URL/domain or pick from currently open HTTP/HTTPS tabs (also tracks your last active tab when launched).
* **Advanced Options & Diagnostics:** Toggle locked-entry visibility, refresh data on demand, and check per-tab `localStorage` read diagnostics when troubleshooting script restrictions.

### Customization & Privacy
* **Service Mode:** Blur names, keys, domains/URLs, and values behind a tap/click-to-reveal veil when someone might be looking over your shoulder.
* **Themes & Custom CSS:** Switch between Catppuccin flavors (**Mocha**, **Macchiato**, **Frappé**, and **Latte**) or load your own `.css` file.
* **Custom Font Folders:** Upload a folder of `.ttf` fonts and switch between them across the dashboard and settings.
* **Toolbar Icon & Title:** Upload custom icon images, pick from saved icons or thumbnails, reset to the default cup icon, and customize the toolbar hover title.
* **Right-Click Menu:** Toggle the page/selection context menu option on or off.
* **Local-Only Storage:** Everything stays local in your browser with no external telemetry or network calls (`connect-src 'none'`).

---

## Installation (Unpacked)

1. Clone or download this repository.
2. Open your Chromium-based browser's extensions page (`chrome://extensions`).
3. Turn on **Developer mode**.
4. Click **Load unpacked** and select the project folder.
5. Click the toolbar icon (or right-click a page and select **Open Storage & Cookie Manager**) to open the dashboard.

---

## License

MIT License
