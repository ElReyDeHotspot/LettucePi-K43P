# K43P BIN firmware

Current full firmware: **BIN70**.

[Download BIN70](70-2026-12-08-ChesterK43P-25.12.bin) · [Changelog](../CHANGELOG.md)

SHA-256: `59c0fadb28071539f85fab1ad8a611ccc689bf5e791ad2c3a09b8de720634949`

Repairs Zapret2 executable permissions that prevented the daemon and IP-set
helper from starting. Compared with BIN69: 21 files change from 0644 to0755,
plus build identity. Runtime contents and kernel volume are unchanged.
OpenWrt.org/Chester feed repairs are retained. ARM daemon version probe passed;
BIN70 has not been physically flash/boot tested.

BIN69 and all older published image paths remain available.
