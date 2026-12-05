#!/usr/bin/env python3
"""Cross-compile only the Chester NETCONF backend, never a firmware image."""
from pathlib import Path
import argparse,hashlib,json,os,subprocess,struct,tempfile
p=argparse.ArgumentParser()
p.add_argument('--sdk',required=True)
p.add_argument('--headers',required=True,help='Installed headers from sysrepo 3.7.11 and libyang 3.13.6')
p.add_argument('--root',required=True,help='Offline root with pinned management dependencies')
a=p.parse_args()
repo=Path(__file__).resolve().parents[1]
sdk=Path(a.sdk).resolve();root=Path(a.root).resolve();headers=Path(a.headers).resolve()
compiler=sdk/'staging_dir/toolchain-aarch64_cortex-a53_gcc-14.3.0_musl/bin/aarch64-openwrt-linux-gcc'
source=repo/'integrations/management/backend.c'
output=repo/'payload/usr/libexec/chester-netconf-backend'
env=os.environ.copy();env['STAGING_DIR']=str(sdk/'staging_dir')
def exports(path):
    # OpenWrt sstrip removes section tables, which GNU ld requires. Read the
    # dynamic symbol table through program headers instead; never alter the APKs.
    data=path.read_bytes()
    assert data[:6]==b'\x7fELF\x02\x01' and struct.unpack_from('<H',data,18)[0]==183
    phoff=struct.unpack_from('<Q',data,32)[0]
    entsize,count=struct.unpack_from('<HH',data,54)
    segments=[struct.unpack_from('<IIQQQQQQ',data,phoff+i*entsize) for i in range(count)]
    def offset(address):
        return next(p[2]+address-p[3] for p in segments if p[0]==1 and p[3]<=address<p[3]+p[5])
    dynamic=next(p for p in segments if p[0]==2)
    tags=dict(struct.unpack_from('<QQ',data,i) for i in range(dynamic[2],dynamic[2]+dynamic[5],16))
    sym,strtab=offset(tags[6]),offset(tags[5])
    if 4 in tags:
        total=struct.unpack_from('<II',data,offset(tags[4]))[1]
    else:
        gnu=offset(tags[0x6ffffef5]);buckets,first,bloom,_=struct.unpack_from('<IIII',data,gnu)
        bucket_start=gnu+16+bloom*8
        highest=max(struct.unpack_from('<'+'I'*buckets,data,bucket_start))
        total=max(first,highest)
        if highest:
            chain=bucket_start+buckets*4+(highest-first)*4
            while not struct.unpack_from('<I',data,chain)[0]&1:total+=1;chain+=4
            total+=1
    result=[]
    for i in range(total):
        name,info,other,section,value,size=struct.unpack_from('<IBBHQQ',data,sym+i*24)
        if section and info>>4 in (1,2) and info&15==2:
            result.append(data[strtab+name:data.index(b'\0',strtab+name)].decode())
    return result
with tempfile.TemporaryDirectory(prefix='chester-link-imports-') as temporary:
    imports=Path(temporary)
    # Link-only import libraries represent the exact exported function names and
    # SONAMEs. They are never installed or shipped; runtime uses signed APK libs.
    for name,soname in [('sysrepo','libsysrepo.so.7'),('yang','libyang.so.3'),('netconf2','libnetconf2.so.4')]:
        symbols=exports(root/'usr/lib'/soname)
        stub=imports/(name+'.c')
        stub.write_text('\n'.join('void '+s+'(void) {}' for s in symbols if s.isidentifier()))
        subprocess.run([str(compiler),'-shared','-nostdlib','-Wl,-soname,'+soname,str(stub),'-o',str(imports/('lib'+name+'.so'))],check=True,env=env)
    subprocess.run([str(compiler),'-Os','-Wall','-Wextra','-Werror','-fstack-protector-strong','-D_FORTIFY_SOURCE=2',
                    '-I'+str(headers),str(source),'-L'+str(imports),'-lsysrepo','-lyang',
                    '-Wl,-z,relro,-z,now','-s','-o',str(output)],check=True,env=env)
    upstream=repo/'integrations/management/netopeer2'
    build=imports/'netopeer2'
    import shutil
    shutil.copytree(upstream,build)
    main=build/'src/main.c';text=main.read_text()
    # The upstream package requires unused startup/call-home features. The
    # Chester build advertises only supported datastores and a LAN SSH listener.
    for feature in ('startup','ssh-call-home'):
        check=f'    NP2_CHECK_FEATURE("{feature}");'
        assert text.count(check)==1
        text=text.replace(check,f'    /* Chester: {feature} is disabled. */')
    main.write_text(text)
    server=repo/'payload/usr/libexec/chester-netconf-server'
    subprocess.run([str(compiler),'-Os','-DNDEBUG','-fstack-protector-strong','-D_FORTIFY_SOURCE=2',
                    '-I'+str(headers),'-I'+str(build),'-I'+str(build/'compat'),
                    *map(str,sorted((build/'src').glob('*.c'))),str(build/'compat/compat.c'),
                    '-L'+str(imports),'-lsysrepo','-lyang','-lnetconf2','-lpthread','-lrt',
                    '-Wl,-z,relro,-z,now','-s','-o',str(server)],check=True,env=env)
manifest={'sysrepo':'3.7.11','libyang':'3.13.6','source_sha256':hashlib.sha256(source.read_bytes()).hexdigest(),
          'build_script_sha256':hashlib.sha256(Path(__file__).read_bytes()).hexdigest(),
          'binary_sha256':hashlib.sha256(output.read_bytes()).hexdigest(),
          'server_sha256':hashlib.sha256(server.read_bytes()).hexdigest(),
          'server_sources':{str(path.relative_to(upstream)):hashlib.sha256(path.read_bytes()).hexdigest() for path in sorted(upstream.rglob('*')) if path.is_file()}}
(repo/'integrations/management/backend-build.json').write_text(json.dumps(manifest,indent=2)+'\n')
print('Built Chester NETCONF backend and server only; no firmware image.')
