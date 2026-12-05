import {cursor} from 'uci';
function check(v,why){if(!v)die(why+'\n');}
let api=loadfile('/usr/share/rpcd/ucode/chester.reboot')()['chester.reboot'];
let status=api.status.call();
check(status.config?.enabled==false && status.next==null,'Native RPC/CLI status failed');
check(status.timezone && status.config.time=='03:00','CLI omitted schedule or timezone');
let bad=api.configure.call({args:{enabled:'1',repeat:'daily',time:'03:00;reboot',days:'1'}});
check(bad.success==false,'RPC accepted command injection');
let ctx=cursor();ctx.set('chester_reboot','main','time','05:00');ctx.save('chester_reboot');
check(api.status.call().config.time=='03:00','Uncommitted UCI edit affected active schedule');
bad=api.configure.call({args:{enabled:'0',repeat:'daily',time:'03:00',days:'1'}});
check(bad.success==false && index(bad.error,'pending')>=0,'Pending UCI changes overwritten: '+sprintf('%J',bad));
ctx.revert('chester_reboot');
print('PASS native RPC module → shell wrapper → ucode CLI: disabled status, router timezone, strict input rejection, committed-state reads and pending-edit protection. No cron or reboot performed.\n');
