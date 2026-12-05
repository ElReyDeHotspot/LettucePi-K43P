import {cursor} from 'uci';
import {mkdir,writefile,readfile,unlink} from 'fs';
import {validate,settings,due,key,next_run,cron_text,CRON} from '/usr/share/ucode/chester/reboot.uc';
import {runtime} from '/usr/share/ucode/chester/reboot-runtime.uc';
function check(v,why){if(!v)die(why+'\n');}
const DIR='/tmp/chester-reboot-test';mkdir(DIR,0700);mkdir(DIR+'/config',0700);mkdir(DIR+'/save',0700);
let config=DIR+'/config/chester_reboot',cron=DIR+'/cron';
writefile(config,"config reboot 'main'\n option enabled '0'\n option repeat 'daily'\n option time '03:00'\n option customer_note 'preserve'\n list day '1'\n list day '3'\n list day '5'\n");
writefile(DIR+'/config/system',"config system 'system'\n option timezone 'UTC0'\n option zonename 'UTC'\n");
const originalCron='*/5 * * * * /root/customer-job # preserve\n';writefile(cron,originalCron);
let now=timegm({year:2026,mon:12,mday:3,hour:2,min:50,sec:0}),up=1000,actions=[],failCron=false,failStart=false;
let options={ctx_factory:()=>cursor(DIR+'/config',DIR+'/save'),config_file:config,cron_file:cron,state_dir:DIR+'/state',lock_file:DIR+'/lock',
 clock:()=>now,uptime:()=>up,apply_cron:text=>{if(failCron)return false;return writefile(cron,text)!=null;},execute:args=>{push(actions,join(' ',args));return failStart && args[1]=='start'?1:0;}};
let app=runtime(options),s=app.status();check(!s.config.enabled && s.next==null,'Default must be disabled');
check(app.sync().success && readfile(cron)==originalCron,'Disabled sync modified existing cron');
check(actions==[] || !length(actions),'Disabled sync started services');
for(let a in [{enabled:'yes',repeat:'daily',time:'03:00',days:'1'}, {enabled:'1',repeat:'weekly',time:'24:00',days:'1'}, {enabled:'1',repeat:'weekly',time:'03:00',days:''}, {enabled:'1',repeat:'weekly',time:'03:00',days:'1,1'}, {enabled:'1',repeat:'weekly',time:'03:00',days:'1;reboot'}]) check(validate(a)!=null,'Invalid input accepted');
let a={enabled:'1',repeat:'weekly',time:'03:00',days:'1,3,5'};
check(app.configure(a).success,'Schedule save failed');
check(cursor(DIR+'/config',DIR+'/save').get('chester_reboot','main','customer_note')=='preserve','Unrelated setting overwritten');
check(readfile(cron)==originalCron+CRON+'\n','Cron entry missing or existing job changed');
check(app.sync().success && readfile(cron)==originalCron+CRON+'\n','Sync duplicated cron entry');
check(localtime(app.status().next.epoch).wday==5,'Wrong next selected day');
a.repeat='daily';check(app.configure(a).success,'Daily save failed');
let before=readfile(config),beforeCron=readfile(cron);failCron=true;
check(!app.configure({...a,enabled:'0'}).success,'Failed cron update accepted');failCron=false;
check(readfile(config)==before && readfile(cron)==beforeCron,'Cron failure did not restore config');
failStart=true;check(!app.configure({...a,time:'04:00'}).success,'Failed cron startup accepted');failStart=false;
check(readfile(config)==before && readfile(cron)==beforeCron,'Startup failure did not restore config/cron');
now=timegm({year:2026,mon:12,mday:3,hour:3,min:0,sec:0});up=100;
check(!app.tick().requested,'Reboot allowed immediately after boot');up=1000;
check(app.tick().requested,'Due schedule did not request reboot');
check(!app.tick().requested && !runtime(options).tick().requested,'Duplicate reboot after restart');
check(length(filter(actions,x=>x=='ubus call system reboot'))==1,'Unexpected reboot count');
check(index(actions,'/bin/sync')<index(actions,'ubus call system reboot'),'Guard not synced before reboot');
check(app.configure({...a,enabled:'0'}).success && readfile(cron)==originalCron,'Disable damaged customer cron');
check(!app.tick().requested,'Disabled schedule requested reboot');
let disabled=settings(options.ctx_factory());check(!disabled.enabled,'Disabled config did not persist');
// A different cron editor adds a job during a failed enable. Roll back only our entry.
let customerCron=originalCron+'15 4 * * * /root/another-customer-job\n',normalApply=options.apply_cron,injected=false;
options.apply_cron=text=>{if(!injected){text+='15 4 * * * /root/another-customer-job\n';injected=true;}writefile(cron,text);return true;};
failStart=true;check(!runtime(options).configure(a).success,'Concurrent rollback fixture unexpectedly saved');failStart=false;
check(readfile(cron)==customerCron,'Rollback lost concurrent customer cron edit');
options.apply_cron=normalApply;writefile(cron,originalCron);
// Saving for the current minute arms only from the following minute.
check(app.configure(a).success && !app.tick().requested,'Saving schedule caused immediate reboot');
now=1;check(!app.tick().requested && app.status().next==null,'Invalid clock allowed reboot');
now=timegm({year:2026,mon:12,mday:4,hour:3,min:1,sec:0});check(!app.tick().requested,'Missed reboot replayed late');
now-=60;writefile(DIR+'/blocked-state','file');
let blocked=runtime({...options,state_dir:DIR+'/blocked-state'}),count=length(filter(actions,x=>x=='ubus call system reboot'));
check(!blocked.tick().success && length(filter(actions,x=>x=='ubus call system reboot'))==count,'State write failure requested reboot');
// Real libc timezone conversion: Eastern DST spring gap is skipped, fall repeat deduplicated.
if (getenv('TZ')!='EST5EDT,M3.2.0,M11.1.0') {
	print('PASS scheduled reboot UTC lifecycle; DST fixture runs separately.\n');exit(0);
}
let schedule={enabled:true,repeat:'daily',time:'02:30',days:['0'],armed_after:0};
let spring=timegm({year:2026,mon:3,mday:8,hour:5,min:0,sec:0});
let next=next_run(schedule,spring,null,0),t=localtime(next.epoch);
check(t.mday==9 && t.hour==2 && t.min==30,'Spring DST missing time incorrectly scheduled');
schedule.time='01:30';let fall=timegm({year:2026,mon:11,mday:1,hour:5,min:30,sec:0});
let repeated=localtime(fall+3600);check(key(localtime(fall))==key(repeated),'Fall fixture not repeated hour');
next=next_run(schedule,fall,key(localtime(fall)),0);check(localtime(next.epoch).mday==2,'Fall DST duplicate scheduled');
check(cron_text(originalCron,false)==originalCron && cron_text(CRON+'\n'+originalCron,true)==originalCron+CRON+'\n','Cron ownership normalization failed');
print('PASS scheduled reboot: defaults, real UCI persistence, customer job/settings preservation, idempotent cron, daily/selected days, validation, save rollback, boot/clock guards, arming, durable duplicate guard and real DST transitions. Reboot commands intercepted only.\n');
