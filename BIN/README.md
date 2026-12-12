# K43P BIN firmware

Current full firmware is **BIN75 Lite**.

[Download BIN75 Lite](75-2026-12-11-ChesterK43P-Lite-25.12.bin) · [Changelog](../CHANGELOG.md)

SHA-256 is `2fd3b4c87a17e02c2d28f69d06607626309d1bc01faf5a1a8c17ef594c9196c1`.

Use **Chester Mods → ZeroTier → Install ZeroTier** to download the package after installation. In **System → Software**, refresh the catalog to browse packages from Chester GitHub and OpenWrt.

BIN75 Lite boot and settings retention were verified on the K43P bench. The existing BIN69 updater can still reboot back into BIN69 after losing the sysupgrade connection under low available RAM with Tailscale and WED running. See the [upgrade guide](../UPGRADING.md) for full firmware updates.
