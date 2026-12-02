# chesterAPK — package feed for the Chester K43P

An `apk` package feed served straight from this repo. Routers running the
Chester OpenWrt 25 image have it configured already, so packages published here
can be installed with `apk add <name>`.

## For customers

Nothing to set up — the feed and its signing key ship in the firmware:

```sh
apk update
apk search chester
apk add <package>
```

## Contents

| | |
|---|---|
| `packages.adb` | the signed index — regenerate whenever packages change |
| `*.apk` | the packages themselves |
| `chester-apk.pem` | the **public** signing key (also baked into the firmware) |
| `make-index.sh` | rebuilds and signs the index |

The **private** key is not in this repo and must never be committed. It lives
with the other build secrets in `k43p-factory/keys/chester-apk.key`.

## Publishing a package

```sh
./make-index.sh /path/to/chester-apk.key
git add chesterAPK && git commit && git push
```

Drop new `.apk` files into this folder first. `make-index.sh` re-indexes
everything here and signs the result.

## Notes worth knowing

**apk here is v3.** OpenWrt 25 replaced `opkg` with `apk`, and v3 uses a
`packages.adb` index — not the v2 `APKINDEX.tar.gz`. Ubuntu's `apk-tools`
package is v2 and **cannot** produce this format; `make-index.sh` expects an
apk-tools 3 binary (build it from
<https://gitlab.alpinelinux.org/alpine/apk-tools>).

**Packages must be signed to be indexed.** `apk mkndx` refuses an unsigned
package with `UNTRUSTED signature`. Sign at build time
(`apk mkpkg --sign-key ...`) — `make-index.sh` passes `--allow-untrusted` to the
indexer so it can read packages signed by a key it does not have in its local
trust store, then signs the finished index itself.

**An empty index is not valid.** `apk mkndx` with no packages produces a 17-byte
file that cannot be signed (`ADB block error`). The feed needs at least one
package, which is what `chester-release` is for.

**Packages resolve next to the index.** `apk` fetches `<name>-<version>.apk`
from the same directory as `packages.adb`, so keep them together in this folder.

**Do not let git normalise these files.** `.gitattributes` marks this folder
`-text`; `packages.adb` and `.apk` files are binary and line-ending conversion
would corrupt them.

## Network Advanced


`chester-network-advanced` adds the Network → Advanced page with SNMPv3,
NETCONF over SSH and iperf3. Monitoring and the validated configuration
operations are included. Services stay disabled until explicitly configured;
no passwords, controller keys, host keys or kernel modules are included.

```sh
apk update
apk add chester-network-advanced
```

K43P uses its existing `chesterAPK` feed. K45P Rev24 is being tested locally
with this feed configured; older K45P images need the public feed key and
repository configured first. Both feeds use the existing Chester signing key,
not a replacement key. Its public-key DER SHA-256 is
`de2d8441e32ed611641166c484e8681fbe4efca61d44be5042f79c4f18e8ad16`.
The private key is never included in Git or a router image.

The package bundles the pinned management user-space libraries listed in
`chester-network-advanced/components.json`, independent of vendor kernels.
Do not install another router's kernel modules from a package feed.
Current download size is approximately 2.20 MiB. Physical K43P testing remains
pending; firmware images are not changed by publishing this package.

Remove with `apk del chester-network-advanced`. It stops management services
and restores the lightweight ROM installer where the firmware includes it.
Private management configuration is retained by the normal protected `/etc`
configuration rules; removal does not erase router network settings.
