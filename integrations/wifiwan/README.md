# WiFi as WAN (pending firmware)

Network → WiFi as WAN supports native OpenWrt station mode with DHCPv4 and
DHCPv6, radio/network selection, scans, WPA2/WPA3 Personal, hidden SSIDs and
connection/signal/address status. Passwords are write-only; blank keeps the
saved password only for the same SSID/security. Existing APs, MLO and foreign
STA/Travelmate configurations are protected against conflicting changes.

The page creates owned `wifiwan`/`wifiwan6` networks in the existing WAN zone.
Travelmate 2.4.9-r6 handles reconnects and shared-radio AP fallback. It starts
only after explicit enable; captive-portal automation, random MAC, automatic
uplink creation and VPN/mail features remain off. The default failover order
is Cellular → Ethernet → WiFi. All three healthy links can participate in IPv4
connection balancing with weights 1–100. IPv6 keeps its existing routing.

Each change has a private recovery journal and a 150-second confirmation
deadline. The originating page confirms only once reachable and DHCP ready;
unconfirmed changes restore the previous owned configuration. Boot recovery
runs before network startup. Rollback preserves unrelated WAN-zone additions.

`scripts/stage-wifiwan.py` verifies the stored signed upstream indexes and APK
hashes, pins every installed package during staging, and leaves new services
off by default. No vendor kernel, module, device tree or calibration changes.

Included in BIN68. See `../releases/bin68-validation.json` for the current release validation.
