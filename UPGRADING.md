# Upgrading a Chester M10K43 | M10K43P

Use Path A for factory OpenWrt 21.02-SNAPSHOT **2.4.0 or 2.6.0** on a
Chester M10K43 or M10K43P. If you already have a Chester build with
System Update, use Path B.

---

## 1. Path A — factory stock OpenWrt 21

The same command installs the latest published OpenWrt 25 build from either
factory revision. Connect to a LAN port, make sure the router has internet
access, then paste this line into the router's root SSH shell.

**Confirming the installation erases settings and overwrites both firmware
banks.** Save anything you need before continuing.

```sh
installer=$(mktemp /tmp/k43p-install.XXXXXX) && curl -fsSL "https://raw.githubusercontent.com/ElReyDeHotspot/LettucePi-K43P/main/openwrt25/install.sh?cb=$(date +%s)" -o "$installer" && sh "$installer"
```

Each run downloads the installer from `main`. It resolves the current commit
once and uses that commit for the [release manifest](openwrt25/latest.json),
firmware image, and flash writer. The installer shows the selected BIN and build,
checks the size, SHA-256, and UBI headers, and validates the writer.

To run the checks without flashing, append ` --dry-run` to the line above.
For installation, type **`YES`** at the prompt. Anything else cancels.
Only after confirmation does the installer replace `/lib/upgrade/platform.sh`
and run `sysupgrade -n` to write both banks.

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

For Path A, compare the results with `sha256` and `size` in the
[migration manifest](openwrt25/latest.json). Check that the BIN and build
match the ones shown by the installer.
For an OTA firmware download, use [the OTA manifest](openwrt25/next.json).

---

## 5. Downgrading to OpenWrt 21 — Not Recommended

Returning to OpenWrt 21 may be technically possible with the correct vendor
firmware for your exact K43P board, but **our OpenWrt 25 → 21 downgrade path has
not been verified**. There is currently no tested downgrade one-liner.

**OpenWrt 21.02 is end-of-life and no longer receives upstream updates,
including security fixes.** We recommend staying on the current Chester
firmware. See [OpenWrt's official support notice](https://openwrt.org/releases/21.02/start).

A downgrade would require a compatible full firmware image and a validated
flash procedure, with settings erased and the router configured again.
A factory reset cannot restore OpenWrt 21 because the migration overwrites
both firmware banks.

