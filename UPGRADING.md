# Upgrading a Chester M10K43 | M10K43P

The factory OpenWrt 21 migration was originally tested on a real M10K43|M10K43P (With Chester Tech Logo on the top left)
running OpenWrt 21.02-SNAPSHOT 2.4.0 | 2.6.0. The current installer follows the latest
published full firmware instead of a fixed BIN number.

---

## 1. Path A — factory stock OpenWrt 21

One line, on the router, over SSH:

```sh
curl -fsSL "https://raw.githubusercontent.com/ElReyDeHotspot/LettucePi-K43P/refs/heads/main/openwrt25/install.sh?cb=$(date +%s)" | sh
```

The installer selects the **latest published full BIN** on each run. It fetches
the manifest, image and flash writer from one Git commit, then checks the image
size, SHA-256 and UBI headers.

Current full firmware: **[BIN66](BIN/66-2026-11-27-ChesterK43P-25.12.bin)**.
The installer accepts the current `BIN/` folder and the previous
`ChesterK43P-Bin/` archive. The query string above fetches a fresh installer,
avoiding a cached copy that rejects the new folder with
`unexpected firmware download URL`. That error stops before flashing.

To download and verify everything without flashing:

```sh
curl -fsSL "https://raw.githubusercontent.com/ElReyDeHotspot/LettucePi-K43P/refs/heads/main/openwrt25/install.sh?cb=$(date +%s)" | sh -s -- --dry-run
```

**This is a clean OpenWrt 21 → 25 migration: settings are erased and both firmware
banks are overwritten.** When prompted, type **`YES` (ALL CAPS)** to continue.
Anything else cancels before the flash writer is replaced or firmware is written.

That script does four things that matter, and **all four are required**:

1. downloads the image and checks **size and sha256** before touching flash
2. **replaces `/lib/upgrade/platform.sh` with ours** (see below — this is the
   step everyone misses)
3. `sysupgrade -n`
4. our writer puts the image in **both banks**

---

## 2. Path B — already on a Chester build

Open **Overview → Update** or **System → System Update**.

BIN66's System Update page checks both full firmware and signed app updates.
Small app updates verify
firmware compatibility and file checksums, preserve settings, and restart the
router without replacing its kernel or calibration.

Older builds may first offer a full BIN update. Keep **Keep My Settings** enabled
when that option is offered. The migration command in Path A always performs a
clean installation and erases settings.

If no update appears, use **Check for Updates** on the System Update page.
Overview caches successful checks for up to 15 minutes and retries failed checks
after one minute.

### BIN64 or BIN65 says up to date, or cannot start BIN66

Those images can check only the app-update channel in their older UI. An app
timestamp can also hide a newer full firmware release. Repair the update tools
once from the router's root SSH session:

```sh
curl -fsSL "https://raw.githubusercontent.com/ElReyDeHotspot/LettucePi-K43P/refs/heads/main/openwrt25/repair-updater.sh?cb=$(date +%s)" | sh -s -- --apply
```

This command **does not flash, reset or reboot the router**. It checks the ROM
identity, pins the repair files to one Git commit, verifies their checksums,
backs up the previous update tools, and restarts RPC. It also corrects the
RPC file permissions that can prevent BIN65 services from loading. It does not
change Wi-Fi, APN, passwords, kernel, calibration, app signing keys or the app
bootstrap. It refuses other boards and firmware BINs.

Reload the browser (Ctrl+F5), sign in again if requested, then open **System
Update → Check for Updates**. Select **BIN66** and leave **Keep My Settings**
enabled unless you deliberately want a clean installation. Installing BIN66
is a separate, explicit action and will reboot the router.

To verify the small repair download without installing it, replace `--apply`
with `--check`. Backups are kept under `/etc/chester-updater-repairs/`.
The OpenWrt 21 migration command above is a different operation and always
erases settings; do not use it as a routine BIN64/65 update workaround.

---

## 3. After a clean flash

* **The 2.5G socket goes back to WAN mode.** If your cable is in it you lose
  access — move to a LAN socket or join Wi-Fi, then flip it back with the
  **WAN square** on the Overview.
* **The admin password resets** to the image default.
* The **4K/HD engine ships staged, not running.** Turn it on from the Overview.

---

## 4. If it goes wrong

The migration writer overwrites both firmware banks, so the old firmware is
**not retained as a fallback**. Do not disconnect power during installation.
Recovery from an interrupted flash may require TFTP or serial access.

Verify a download by hand at any time:

```sh
sha256sum /tmp/your-image.bin
wc -c    < /tmp/your-image.bin
```

against the `sha256` and `size` in
[`openwrt25/next.json`](openwrt25/next.json).

---

## 5. Downgrading to OpenWrt 21 — Not Recommended

Returning to OpenWrt 21 may be technically possible with the correct vendor
firmware for your exact K43P board, but **our OpenWrt 25 → 21 downgrade path has
not been verified**. There is currently no tested downgrade one-liner.

**OpenWrt 21.02 is end-of-life and no longer receives upstream updates,
including security fixes.** We recommend staying on the current Chester
firmware. See [OpenWrt's official support notice](https://openwrt.org/releases/21.02/start).

A downgrade would require a compatible full firmware image and a validated
flash procedure, with settings erased and the router configured again. The
upgrade installer above only installs the latest OpenWrt 25 build; it does not
perform a downgrade. Factory reset also does not restore OpenWrt 21, because
the migration overwrites both firmware banks.

