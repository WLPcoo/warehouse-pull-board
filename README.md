# Warehouse Pull Board

A live TV pull-sheet dashboard and floor dispatch app for AV & event production warehouses—built to replace Google Keep today and transition seamlessly into Rentman.

## Departments
- **Audio** (`/tv/audio`)
- **Lighting** (`/tv/lighting`)
- **Video** (`/tv/video`)
- **Staging / Rigging** (`/tv/staging-rigging`)
- **Power / Cable** (`/tv/power-cable`)
- **Trucking** (`/tv/trucking`)
- **All Warehouse** (`/tv/all` or `/tv/all?mode=rotate`)

## Quick Start

```bash
npm install
npm run build
npm start
```

The server starts on port `3000` (binds to `0.0.0.0` for your local warehouse Wi-Fi/LAN) and prints the exact TV URLs for each department in the terminal.

For live-reloading development mode:

```bash
npm run dev
```

## Loading onto Roku TVs (Native Roku Channel)
This project includes a native Roku BrightScript/SceneGraph channel (`roku-channel/`) pre-configured to talk to your Pull Board server.

1. Build the Roku package (auto-detects your PC's LAN IP):
   ```bash
   npm run roku:build
   ```
   *(Or specify a custom IP: `npm run roku:build -- --server http://192.168.1.50:3000`)*
2. On your Roku TV remote, press: **Home ×3, Up ×2, Right, Left, Right, Left, Right** → enable Developer Mode, set a password, and note the TV's IP address.
3. Open `http://<ROKU_TV_IP>` in your PC browser (username: `rokudev`, password: what you set), upload `roku-pull-board.zip`, and click **Install**.
4. **Roku Remote Controls:**
   - **OK / Up / Down** — Pick that TV's department (saved permanently on that TV across reboots)
   - **Left / Right** — Next / previous page
   - **`*` (Options)** — Change the Pull Board Server URL on the TV
   - **Play / Pause** — Pause auto-pagination & force refresh

## Loading onto Smart TVs / Fire Sticks / Raspberry Pi (Web Browser)
1. Run the app on any PC/Mac/mini-PC on your warehouse network (`npm start`).
2. Open the TV Hub (`http://<your-pc-ip>:3000`) to copy any department's TV URL.
3. On each department TV (Smart TV browser, Fire Stick Silk browser, Raspberry Pi Chromium, or mini-PC), open that department URL (e.g., `http://192.168.1.50:3000/tv/audio`) and hit **Fullscreen TV**.
4. Use `/manage` on phones, tablets, or dispatch desks to create pulls, paste checklists from Google Keep, check off gear, and move stages—every TV updates automatically in real time.

## Google Keep → Rentman Transition
- **Today:** Click **Paste from Google Keep** to paste any Keep checklist; quantities (`4x`, `(2)`, `x6`), checkboxes (`☐`, `☑`, `[x]`), and metadata (`Dock:`, `Lead:`, `Note:`) parse automatically.
- **When Ready for Rentman:** Open **Settings & Rentman** in the app, paste your Rentman Public API Bearer token (or set `RENTMAN_API_TOKEN` in your environment), customize department routing keywords if needed, and click **Sync Projects from Rentman Now**. Manual and Rentman pull sheets can run side-by-side during your transition.
