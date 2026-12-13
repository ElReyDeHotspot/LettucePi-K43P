# OpenWrt 21 → Chester Upgrade

Upgrade a **factory-stock Chester K43 or K43P** from OpenWrt 21.02-SNAPSHOT
**2.4.0 or 2.6.0** to the latest published Chester OpenWrt 25 build.

---

## 1. Factory-stock OpenWrt 21

Use a LAN port and make sure the router has internet access. Paste this line
into the router's root SSH shell. **Confirming erases settings and overwrites
both firmware banks.**

```sh
installer=$(mktemp /tmp/k43p-install.XXXXXX) && curl -fsSL "https://raw.githubusercontent.com/ElReyDeHotspot/LettucePi-K43P/main/openwrt25/install.sh?cb=$(date +%s)" -o "$installer" && sh "$installer"
```

Each run reads the [release manifest](openwrt25/latest.json) from the current
`main` commit and verifies the image and flash writer from that same commit.
Append ` --dry-run` to check the download without flashing.

Type **`YES`** at the prompt to install. Anything else cancels before the
installer replaces `/lib/upgrade/platform.sh` and runs `sysupgrade -n`.
Keep the router powered until it restarts.

---

## 2. After the flash

* **The 2.5G socket goes back to WAN mode.** If your cable is in it you lose
  access — move to a LAN socket or join Wi-Fi, then flip it back with the
  **WAN square** on the Overview.
* **The admin password resets** to the image default.
* The **4K/HD engine ships staged, not running.** Turn it on from the Overview.


---

## 3. If it goes wrong

Both banks are overwritten, so the previous firmware is unavailable as a
fallback. Recovery after an interrupted flash may require TFTP or serial access.

Verify a download by hand at any time:

```sh
sha256sum /tmp/your-image.bin
wc -c    < /tmp/your-image.bin
```

Compare the results with `sha256` and `size` in
[`openwrt25/latest.json`](openwrt25/latest.json) for the same BIN and build.

Already running a Chester build? Use **System Update** under **Overview**. See
[UPGRADING.md](UPGRADING.md) for both upgrade paths.
