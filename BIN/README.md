# K43P BIN firmware

Current full firmware: **BIN69**.

[Download BIN69](69-2026-12-05-ChesterK43P-25.12.bin) · [Changelog](../CHANGELOG.md)

SHA-256: `ac92d7db9bebfe4d3c405b39c520368198ceef7b34dc652a6e6da633e71e554f`

Repairs the OpenWrt.org userspace distribution feeds and the Chester GitHub
feed URL line ending. The extracted image passed signed index refresh and
Tailscale dependency simulation. Vendor kernel/modules/calibration are preserved.
BIN69 has not been physically flash/boot tested. Keep settings for routine upgrades.

BIN68 and all older published image paths remain available.
