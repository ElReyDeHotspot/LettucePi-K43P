# K43P BIN firmware

Current full firmware is **BIN74 Lite**.

[Download BIN74 Lite](74-2026-12-10-ChesterK43P-Lite-25.12.bin) · [Changelog](../CHANGELOG.md)

SHA-256 is `832c8d628c5ea2064918a0c75d0f2f0f4af73eb23207b0a6b3d3febc0957de9d`.

BIN74 Lite is 25.75 MiB. Chester Mods includes a Wireless Offload switch. WED is enabled by default. The updater distinguishes a busy cellular operation, insufficient temporary storage and low RAM.

In bench testing, the stock BIN69 updater could reboot back into BIN69 after losing the sysupgrade connection under low available RAM with Tailscale and WED running. BIN74 Lite boot and settings retention were verified after a bench-only handoff workaround. See the [upgrade guide](../UPGRADING.md) for full firmware updates.
