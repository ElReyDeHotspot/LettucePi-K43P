import {runtime,committed} from '/usr/share/ucode/chester/reboot-runtime.uc';
if (ARGV[0]=='timezone') { print(committed().get_first('system','system','timezone') || 'UTC0');exit(0); }
let app=runtime(),result;
if (ARGV[0]=='status') result=app.status();
else if (ARGV[0]=='configure') result=app.configure({enabled:ARGV[1],repeat:ARGV[2],time:ARGV[3],days:ARGV[4]});
else if (ARGV[0]=='sync') result=app.sync();
else if (ARGV[0]=='tick') result=app.tick();
else { warn('Usage: chester-scheduled-reboot status|configure|sync|tick\n');exit(1); }
printf('%J\n',result);
if ((ARGV[0]=='sync' || ARGV[0]=='tick') && result.success==false) exit(1);
