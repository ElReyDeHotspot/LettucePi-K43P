# Three-link weighted balancing (pending firmware)

The shared failover monitor accepts Primary, Secondary and Tertiary networks.
Fresh defaults are Cellular, Ethernet WAN and WiFi as WAN; saved orders remain.
Automatic mode selects the highest healthy priority. Load Balance distributes
new IPv4 LAN connections across every healthy link, using integer weights from
1 to 100 (default 1:1:1). The saved weights follow links when moved in the page.
Failure/recovery thresholds remove and readmit links. Router-originated traffic
uses the first healthy link; the weight controls apply to LAN connections.

This is connection balancing, not bonding: a single connection uses one WAN.
Established connections keep their healthy assignment; sessions on failed WANs
may need to reconnect because their public source address changes. IPv6 keeps
its existing routing. This does not alter kernels, modem drivers or calibration.

Owned IPv4 tables 222/223/224 and disjoint connection mark bits 0x0c000000
route the three WANs. Other mark bits remain intact. Failed defaults are
unreachable, preventing all-down fall-through. nft rules replace atomically;
foreign table/priority collisions reject configuration. Health probes bypass
selected-uplink policies and cleanup removes owned probe rules.

Verification: `tests/three-link-balance.py` runs real nftables/iproute2 and UDP
connection injections inside an isolated Linux network namespace (root needed).
`tests/three-link-monitor.py` exercises actual monitor hysteresis and routing
arguments. `tests/three-link-ui.cjs` checks page behavior without router writes.
`tests/uplink-native.py` and `tests/three-link-rpc-native.py` emit fixtures for
the target ARM ucode runtime. Results: `three-link-staging-validation.json`.

No firmware built or physical three-uplink/WiFi-association test claimed.
