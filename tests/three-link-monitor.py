#!/usr/bin/env python3
"""Run actual monitor health/selection code with deterministic link responses."""
from pathlib import Path
import subprocess,tempfile
source=(Path(__file__).resolve().parents[1]/'payload/usr/sbin/failoverd').read_text()
functions=source[:source.index('cleanup() {')]
functions='\n'.join(line for line in functions.splitlines() if not line.startswith('. /'))
loop=source.split('while :; do\n',1)[1].split('\n\twrite_status\n\ti=0',1)[0]
loop=loop.replace('/usr/libexec/chester-load-balance apply','balance_apply')
script=functions+r'''
log() { :; }
load_cfg() { enabled=1; mode=balance; primary=cellular; backup=wan; tertiary=wifiwan;
 primary_weight=1; backup_weight=2; tertiary_weight=3; fail_count=2; recover_count=3; }
iface_info() { case "$1" in cellular) echo '1 modem - 192.0.2.2';; wan) echo '1 ethernet - 192.0.2.3';; wifiwan) echo '1 wifi - 192.0.2.4';; esac; }
probe_routes() { return 0; }
probe() { RTT=''; case "$answers:$1" in *1*:modem|*2*:ethernet|*3*:wifi) RTT=10; return 0;; *) return 1;; esac; }
balance_apply() { printf '%s\n' "$*" >> "$TRACE"; }
for answers in 123 13 13 3 3 x x 2 2 2 123 123 123; do
'''+loop+r'''
 printf '%s %s %s %s\n' "$active" "$wan_state" "$cell_state" "$third_state"
done
'''
expected=[
 'balanced up up up','balanced up up up','balanced up down up',
 'balanced up down up','third down down up','third down down up',
 'none down down down','none down down down','none down down down',
 'cell down up down','cell down up down','cell down up down','balanced up up up']
with tempfile.TemporaryDirectory() as directory:
 path=Path(directory)/'monitor.sh';path.write_text(script)
 trace=Path(directory)/'trace'
 import os
 result=subprocess.check_output(['sh',str(path)],env=dict(os.environ,TRACE=str(trace)),text=True)
 assert result.splitlines()==expected,(result,expected)
 applied=trace.read_text().splitlines()
 assert len(applied)==13
 assert applied[0]=='modem - 1 1 ethernet - 1 2 wifi - 1 3'
 assert applied[6]=='modem - 0 1 ethernet - 0 2 wifi - 0 3'
 assert applied[-1]==applied[0]
print('PASS monitor: real two-failure/three-recovery hysteresis, pair/single/all-down failover, recovered pool membership, three weights forwarded.')
