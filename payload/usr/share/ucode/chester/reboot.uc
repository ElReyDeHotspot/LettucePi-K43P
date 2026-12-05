'use strict';
export const CRON='* * * * * /usr/libexec/chester-scheduled-reboot tick # chester-scheduled-reboot';
export function validate(a) {
	if (a.enabled!='0' && a.enabled!='1') return 'Choose whether to enable the schedule.';
	if (a.repeat!='daily' && a.repeat!='weekly') return 'Choose Every day or Selected days.';
	if (!match(a.time || '', /^(0[0-9]|1[0-9]|2[0-3]):[0-5][0-9]$/)) return 'Enter a valid reboot time.';
	if (!match(a.days || '', /^[0-6](,[0-6])*$/)) return 'Choose valid schedule days.';
	if (length(uniq(split(a.days,',')))!=length(split(a.days,','))) return 'Schedule days must be unique.';
	return null;
};
export function settings(ctx) {
	let s=ctx.get_all('chester_reboot','main') || {};
	let days=type(s.day)=='array'?s.day:s.day?[s.day]:['1','3','5'];
	let a={enabled:s.enabled || '0',repeat:s.repeat || 'daily',time:s.time || '03:00',days:join(',',days)};
	return {enabled:a.enabled=='1',repeat:a.repeat,time:a.time,days:days,error:validate(a),armed_after:+s.armed_after || 0};
};
export function key(t) { return sprintf('%04d-%02d-%02d %02d:%02d',t.year,t.mon,t.mday,t.hour,t.min); };
export function due(s,t) {
	return s.enabled && !s.error && sprintf('%02d:%02d',t.hour,t.min)==s.time &&
		(s.repeat=='daily' || index(s.days,''+(t.wday%7))>=0);
};
export function next_run(s,now,last,earliest) {
	if (!s.enabled || s.error || now<1704067200) return null;
	let start=int(now/60)*60+60;
	for (let at=start;at<=start+8*86400;at+=60) {
		if (at<s.armed_after || at<earliest) continue;
		let t=localtime(at);
		if (due(s,t) && key(t)!=last) return {epoch:at,label:sprintf('%s, %04d-%02d-%02d at %02d:%02d',
			['Sunday','Monday','Tuesday','Wednesday','Thursday','Friday','Saturday'][t.wday%7],t.year,t.mon,t.mday,t.hour,t.min)};
	}
	return null;
};
export function cron_text(old,enabled) {
	old=old || '';
	let lines=split(old,'\n'),kept=[];
	for (let line in lines) if (line!=CRON) push(kept,line);
	let out=join('\n',kept);
	if (enabled) out+=(length(out) && substr(out,-1)!='\n'?'\n':'')+CRON+'\n';
	return out;
};
