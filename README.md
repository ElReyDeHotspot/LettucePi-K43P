# LettucePi — Chester K43P

Firmware for the **Chester K43P** 5G router (MediaTek MT7981).

The router downloads, verifies and installs everything itself. Nothing to copy
by hand.

## Specifications

| Component | Specification |
| --- | --- |
| Board | Chester K43/K43P |
| Processor | MediaTek MT7981, dual-core ARM Cortex-A53 |
| Memory | 256 MiB RAM |
| Flash | 128 MiB SPI NAND |
| Cellular Slot | K43: M.2 USB 3.0 \| K43P: M.2 PCIe |
| Cellular modes | 5G SA, 5G NSA, and LTE, depending on the installed modem |
| SIM selection | SIM 1 and SIM 2 with a compatible dual-SIM modem |
| WAN / LAN | 1 × 2.5 GbE socket, configurable as WAN or LAN |
| LAN | 3 × 1 GbE sockets labeled LAN1–LAN3 |
| Wi-Fi | Dual-band Wi-Fi 6 (802.11ax), 2.4 GHz and 5 GHz |
| Firmware | LettucePi with the preserved vendor ImmortalWrt kernel |
| Default LAN address | `192.168.100.1` |

[Latest factory migration build](openwrt25/latest.json) · [BIN folder](BIN/) · [Changelog](CHANGELOG.md)

## Updating

**Already on OpenWrt 25?** Nothing to type. Go to **System → Settings → System
Update** and click once. Settings are kept.

### Factory OpenWrt 21 or a router without System Update

For factory **2.4.0 and 2.6.0**, use the same command to install the latest
published OpenWrt 25 build. Older routers without System Update can also use
this clean installation path. **Confirming erases settings and overwrites both
firmware banks.** Paste this line into the router's root SSH shell.

```sh
installer=$(mktemp /tmp/k43p-install.XXXXXX) && curl -fsSL "https://raw.githubusercontent.com/ElReyDeHotspot/LettucePi-K43P/main/openwrt25/install.sh?cb=$(date +%s)" -o "$installer" && sh "$installer"
```

The installer checks the download and shows the selected BIN and build.
Type `YES` at the prompt to install. Anything else cancels. Append
` --dry-run` to the command to check the download without flashing.

**[Read the upgrade guide first](UPGRADING.md)** — it covers which routers can
upgrade in place, which need the one-liner, and what a firmware change erases.

---

## What's in here

| | |
|---|---|
| [`OPENWRT21-UPGRADE.md`](OPENWRT21-UPGRADE.md) | **Factory OpenWrt 21 -> current.** One line, and why the obvious way fails |
| [`UPGRADING.md`](UPGRADING.md) | Which upgrade path applies, and what it erases |
| [`openwrt25/install.sh`](openwrt25/install.sh) | The one-liner. Installs OpenWrt 25 |
| [`openwrt25/README.md`](openwrt25/README.md) | Longer guide for the OpenWrt 25 build |
| `openwrt25/firmware/` | OpenWrt 25 images |
| `openwrt25/overlay-files/` | Exactly what the OpenWrt 25 build ships on top of stock |
| `openwrt25/platform.sh` | The flash method, for installing by hand |
| [`ChesterK43P-Bin/`](ChesterK43P-Bin/README.md) | ImmortalWrt image archive, with checksums |

The installer uses `curl` to resolve the current `main` commit through the
GitHub API and download the manifest, firmware, and writer from that commit.

## Update manifests

The factory installer reads [`openwrt25/latest.json`](openwrt25/latest.json).
Publish the new image and update that manifest together to change the build
installed by the one-liner. System Update uses
[`openwrt25/next.json`](openwrt25/next.json).

The directory is still called `openwrt25/` because that path is baked into
every deployed router's updater. Renaming it would break them all.
