# K43P BIN firmware

Current full firmware: **BIN71**.

[Download BIN71](71-2026-12-08-ChesterK43P-25.12.bin) · [Changelog](../CHANGELOG.md)

SHA-256: `f14323ee2aecb8ed51247d223f49316cbf166180ee277e02545623c0c7e64c0d`

- The TTL/HL switch applies immediately and verifies the live rules. Turning it off removes the Chester rewrite chain.
- The Reboot page title and subtitle sit above the first card.
- Network → Statistics opens the existing usage page.

The vendor kernel matches BIN69 and BIN70 byte for byte. BIN71 retains the OpenWrt and Chester feeds and BIN70 Zapret2 permissions.
