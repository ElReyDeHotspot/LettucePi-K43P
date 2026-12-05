import {due,key,next_run} from '/usr/share/ucode/chester/reboot.uc';
function check(v,why){if(!v)die(why+'\n');}
let s={enabled:true,repeat:'daily',time:'02:30',days:['0'],armed_after:0};
let spring=timegm({year:2026,mon:3,mday:8,hour:5,min:0,sec:0});
let next=next_run(s,spring,null,0),t=localtime(next.epoch);
check(t.mday==9 && t.hour==2 && t.min==30,'Spring DST gap must skip to next day');
s.time='01:30';let fall=timegm({year:2026,mon:11,mday:1,hour:5,min:30,sec:0});
check(key(localtime(fall))==key(localtime(fall+3600)),'Fall fixture must repeat local time');
next=next_run(s,fall,key(localtime(fall)),0);check(localtime(next.epoch).mday==2,'Fall DST repeated reboot not excluded');
s.repeat='weekly';s.days=['0'];check(due(s,localtime(fall)),'Sunday weekday conversion incorrect');
s.days=['1'];check(!due(s,localtime(fall)),'Unselected Sunday accepted');
print('PASS real Eastern timezone: spring gap skipped, fall repeated hour deduplicated, Sunday/selected weekday mapping.\n');
