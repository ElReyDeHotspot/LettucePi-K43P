#!/bin/sh
set -eu
HERE=$(CDPATH= cd -- "$(dirname -- "$0")" && pwd)
APK=${APK_TOOLS:-apk}
KEY=${1:?Usage: build.sh private-signing-key [output.apk]}
OUT=${2:-$HERE/../chester-network-advanced-1.0.0-r2.apk}
[ ! -e "$OUT" ] || { echo 'Refusing to overwrite an existing package' >&2; exit 1; }
STAGE=$(mktemp -d /tmp/chester-advanced-build.XXXXXX)
trap 'rm -rf "$STAGE"' EXIT
tar -xJf "$HERE/module-payload-1.0.0-r2.tar.xz" -C "$STAGE"
"$APK" mkpkg --info 'name:chester-network-advanced' --info 'version:1.0.0-r2' \
 --info 'arch:aarch64_cortex-a53' --info 'origin:chester-network-advanced' \
 --info 'description:Optional Chester Network Advanced: SNMPv3, NETCONF monitoring/configuration and iperf3' \
 --info 'license:GPL-2.0-or-later AND LGPL-2.1-or-later AND BSD-2-Clause AND BSD-3-Clause AND BSD-3-Clause-Clear AND MIT AND Apache-2.0' \
 --info 'maintainer:ElReyDeHotspot' --info 'url:https://github.com/ElReyDeHotspot/LettucePi-K45' \
 --info 'depends:luci-base rpcd ucode-mod-fs libc libopenssl3 libgcc1' \
 --files "$STAGE" --script "pre-install:$HERE/package-pre-install" \
 --script "post-install:$HERE/package-post-install" --script "pre-deinstall:$HERE/package-pre-deinstall" \
 --script "post-deinstall:$HERE/package-post-deinstall" --script "pre-upgrade:$HERE/package-pre-install" --script "post-upgrade:$HERE/package-post-install" --sign-key "$KEY" --output "$OUT"
