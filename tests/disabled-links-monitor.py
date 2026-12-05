"""Exercise the real config loader and monitor with healthy but disabled links."""
from pathlib import Path
import subprocess,tempfile
source=(Path(__file__).resolve().parents[1]/'payload/usr/sbin/failoverd').read_text()
functions='\n'.join(l for l in source[:source.index('cleanup() {')].splitlines() if not l.startswith('. /'))
loop=source.split('while :; do\n',1)[1].split('\n\twrite_status\n\ti=0',1)[0].replace('/usr/libexec/chester-load-balance apply','balance_apply')
script=functions+r'''
log() { :; }
config_load() { :; }
config_get() { eval "$1=\${CFG_$3:-$4}"; }
config_list_foreach() { [ "$2" != disabled_link ] || for name in $CFG_DISABLED; do "$3" "$name"; done; }
iface_info() { case "$1" in cellular) echo '1 modem - 192.0.2.2';; wan) echo '1 ethernet - 192.0.2.3';; wifiwan) echo '1 wifi - 192.0.2.4';; esac; }
probe_routes() { return 0; }
probe() { PROBED="$PROBED $1"; RTT=10; return 0; }
balance_apply() { echo "$*"; }
apply_route() { ROUTE="$1"; }
clear_route() { :; }
CFG_enabled=1; CFG_mode=auto
for CFG_DISABLED in '' cellular 'cellular wan' 'cellular wan wifiwan' '' ; do
 PROBED=''
'''+loop+r'''
 printf '%s|%s|%s %s %s\n' "$active" "$PROBED" "$wan_state" "$cell_state" "$third_state"
done
CFG_mode=balance; CFG_DISABLED=wan; PROBED=''
'''+loop+r'''
printf '%s|%s|%s\n' "$active" "$PROBED" "$route_error"
CFG_mode=cell; PROBED=''
'''+loop+r'''
printf '%s|%s|%s\n' "$active" "$PROBED" "$ROUTE"
'''
with tempfile.TemporaryDirectory() as directory:
 path=Path(directory)/'monitor.sh';path.write_text(script)
 rows=subprocess.check_output(['sh',str(path)],text=True).splitlines()
 assert rows[:5]==[
  'wan| modem ethernet wifi|up up up',
  'cell| ethernet wifi|disabled up up',
  'third| wifi|disabled disabled up',
  'none||disabled disabled disabled',
  'wan| modem ethernet wifi|up up up'],rows
 assert rows[5]=='balanced| modem wifi|modem - 1 1 - - 0 1 wifi - 1 1',rows
 assert rows[6]=='none| modem wifi|none',rows
print('PASS disabled links: excluded from probes, automatic selection and weighted routing; forced exclusion blocked; re-enable restores priority.')
