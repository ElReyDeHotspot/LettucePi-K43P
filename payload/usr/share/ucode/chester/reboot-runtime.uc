'use strict';
import {cursor} from 'uci';
import {open,readfile,writefile,mkdir,chmod,rename,unlink,popen} from 'fs';
import {CRON,validate,settings,key,due,next_run,cron_text} from '/usr/share/ucode/chester/reboot.uc';
function atomic(path,text) {
	if (writefile(path+'.new',text)==null || !chmod(path+'.new',0600) || !rename(path+'.new',path)) {
		unlink(path+'.new'); die('Could not save scheduled reboot state.');
	}
};
export function committed() {
	let ctx=cursor();
	// Absolute loads bypass libuci's global uncommitted delta search path.
	ctx.load('/etc/config/chester_reboot');ctx.load('/etc/config/system');
	return ctx;
};
export function runtime(overrides) {
	let o=overrides || {},ctx_factory=o.ctx_factory || committed;
	let write_ctx=o.ctx_factory || (()=>cursor()),dir=o.state_dir || '/etc/chester-reboot';
	let config=o.config_file || '/etc/config/chester_reboot',cron=o.cron_file || '/etc/crontabs/root';
	let clock=o.clock || (()=>time());
	let uptime=o.uptime || (()=>+(split(readfile('/proc/uptime') || '0',' ')[0]));
	let execute=o.execute || (args=>system(args));
	let apply_cron=o.apply_cron || (text=>{
		let p=popen('/usr/bin/crontab -','w'); if (!p) return false;
		let written=p.write(text),code=p.close(); return written!=null && code==0;
	});
	function locked(fn) {
		let f=open(o.lock_file || '/var/lock/chester-reboot.lock','a',0600);
		if (!f || !f.lock('xn')) { if (f) f.close(); return {success:false,error:'Scheduled reboot settings are busy. Try again.'}; }
		let result;
		try { result=fn(); } catch(e) { result={success:false,error:''+e}; }
		f.close(); return result;
	}
	function zone(ctx) {
		let tz='UTC0',name='UTC';
		ctx.foreach('system','system',s=>{tz=s.timezone || 'UTC0';name=s.zonename || tz;});
		// The CLI wrapper exports the current UCI timezone before this VM starts.
		return name;
	}
	function state() { try { return json(readfile(dir+'/last-run.json') || '{}'); } catch(e) { return {}; } }
	function restore_cron(old) {
		let current=readfile(cron) || '',text=cron_text(current,index(split(old,'\n'),CRON)>=0);
		return text==current || apply_cron(text);
	}
	function sync(ctx) {
		let s=settings(ctx); if (s.error) die(s.error);
		let old=readfile(cron) || '',text=cron_text(old,s.enabled);
		if (text!=old && !apply_cron(text)) die('Could not update the reboot schedule.');
		if (s.enabled && (execute(['/etc/init.d/cron','enable'])!=0 || execute(['/etc/init.d/cron','start'])!=0)) {
			if (text!=old && !restore_cron(old)) die('Could not restore the previous reboot schedule.');
			die('Could not start the scheduler.');
		}
	}
	function status() {
		let ctx=ctx_factory(),timezone=zone(ctx),s=settings(ctx),now=clock(),last=state(),up=uptime();
		return {config:s,timezone:timezone,clock_ready:now>=1704067200,
			next:next_run(s,now,last.key,now+max(0,300-up)),last_error:last.error || null};
	}
	function configure(a) {
		let error=validate(a); if (error) return {success:false,error:error};
		return locked(()=>{
			let before=readfile(config),oldcron=readfile(cron) || '',ctx=write_ctx();
			if (length(ctx.changes('chester_reboot') || {})) return {success:false,error:'Save or discard pending reboot settings first.'};
			try {
				if (before==null) { atomic(config,"config reboot 'main'\n"); ctx=write_ctx(); }
				if (!ctx.get('chester_reboot','main')) ctx.section('chester_reboot','reboot','main',{});
				ctx.set('chester_reboot','main','enabled',a.enabled);ctx.set('chester_reboot','main','repeat',a.repeat);
				ctx.set('chester_reboot','main','time',a.time);ctx.set('chester_reboot','main','day',split(a.days,','));
				ctx.set('chester_reboot','main','armed_after',''+(int(clock()/60)*60+60));
				if (!ctx.commit('chester_reboot')) die('Could not save scheduled reboot settings.');
				sync(ctx_factory());
				return {success:true,status:status()};
			} catch(e) {
				if (before==null) unlink(config); else atomic(config,before);
				if (!restore_cron(oldcron)) return {success:false,error:'Schedule rollback failed. Check the system log before enabling.'};
				return {success:false,error:''+e};
			}
		});
	}
	function tick() {
		return locked(()=>{
			let ctx=ctx_factory();zone(ctx);let s=settings(ctx),now=clock();
			if (now<1704067200 || uptime()<300 || now<s.armed_after || !due(s,localtime(now))) return {success:true,requested:false};
			let last=state(),runkey=key(localtime(now));
			if (last.key==runkey) return {success:true,requested:false};
			mkdir(dir,0700);chmod(dir,0700);
			atomic(dir+'/last-run.json',sprintf('%J\n',{key:runkey,epoch:now}));
			// Persist the duplicate guard before asking procd to reboot.
			if (execute(['/bin/sync'])!=0) return {success:false,error:'Could not persist the reboot guard; reboot skipped.'};
			execute(['logger','-t','chester-reboot','Scheduled reboot requested']);
			if (execute(['ubus','call','system','reboot'])!=0) {
				atomic(dir+'/last-run.json',sprintf('%J\n',{key:runkey,epoch:now,error:'The last scheduled reboot request failed.'}));
				return {success:false,error:'Scheduled reboot request failed.'};
			}
			return {success:true,requested:true};
		});
	}
	return {status:status,configure:configure,tick:tick,sync:()=>locked(()=>{sync(ctx_factory());return {success:true};})};
};
