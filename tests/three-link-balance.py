#!/usr/bin/env python3
"""Exercise staged routing/nft code in an isolated Linux network namespace.

Run as root with iproute2 and nftables. NFT_BIN may name an extracted host nft.
No router, firmware packing, system configuration or external network needed.
"""
from pathlib import Path
import itertools, json, os, random, socket, struct, subprocess, sys, tempfile

SOURCE = Path(__file__).resolve().parents[1] / 'payload/usr/libexec/chester-load-balance'

def run(*args, **kw):
    return subprocess.check_output(list(args), text=True, **kw)

if '--inside' not in sys.argv:
    subprocess.run(['unshare', '-n', sys.executable, __file__, '--inside'], check=True)
    sys.exit(0)

with tempfile.TemporaryDirectory(prefix='chester-balance-test-') as directory:
    base = Path(directory)
    binary = base / 'bin'
    binary.mkdir()
    nft = os.environ.get('NFT_BIN', '/usr/sbin/nft')
    for name, body in {
        'ubus': '#!/bin/sh\necho "{}"\n',
        'jsonfilter': '#!/bin/sh\necho br-lan\n',
        'nft': '#!/bin/sh\nexec "' + nft + '" "$@"\n',
    }.items():
        path = binary / name
        path.write_text(body)
        path.chmod(0o755)
    # Only state paths change. The actual shell and generated nft code execute.
    helper = base / 'balance'
    helper.write_text(SOURCE.read_text().replace('/tmp/chester-balance', str(base / 'state')))
    helper.chmod(0o755)
    env = dict(os.environ, PATH=str(binary) + ':' + os.environ['PATH'])
    def apply(health, weights=(1, 2, 3), devices=('wan1', 'wan2', 'wan3')):
        args = [str(helper), 'apply']
        for i in range(3): args += [devices[i], '-', str(health[i]), str(weights[i])]
        return subprocess.run(args, env=env, capture_output=True, text=True)
    def good(health, weights=(1,2,3), devices=('wan1','wan2','wan3')):
        result = apply(health, weights, devices)
        assert result.returncode == 0, result.stderr
    def ruleset():
        return json.loads(run(nft, '-j', 'list', 'table', 'ip', 'chester_balance'))
    def counters():
        result = [0,0,0]
        for entry in ruleset()['nftables']:
            rule = entry.get('rule', {})
            for i in range(3):
                if rule.get('comment') == f'WAN{i+1} connections':
                    for exp in rule['expr']:
                        if 'counter' in exp: result[i] += exp['counter']['packets']
        return result

    run('ip','link','add','br-lan','type','veth','peer','name','lanpeer')
    run('ip','addr','add','192.168.10.1/24','dev','br-lan')
    for dev in ['lo','br-lan','lanpeer']:
        run('ip','link','set',dev,'up')
    for i in range(1,4):
        run('ip','link','add',f'wan{i}','type','dummy')
        run('ip','link','set',f'wan{i}','up')
        run('ip','addr','add',f'192.0.{i}.2/24','dev',f'wan{i}')
    Path('/proc/sys/net/ipv4/ip_forward').write_text('1')
    for name in ['all','default','br-lan','wan1','wan2','wan3']:
        Path('/proc/sys/net/ipv4/conf',name,'rp_filter').write_text('0')

    # Each combination must produce three guarded tables and correct local DNS.
    for health in itertools.product((0,1), repeat=3):
        good(health)
        for i, ready in enumerate(health):
            routes=run('ip','-4','route','show','table',str(222+i))
            assert ('unreachable default' in routes) == (not ready), (health,routes)
            if ready: assert f'default dev wan{i+1}' in routes
        expected=222+next((i for i,r in enumerate(health) if r),0)
        assert f'iif lo lookup {expected}' in run('ip','-4','rule','show')
        assert '0xc000000/0xc000000 lookup 224' in run('ip','-4','rule','show')

    def checksum(data):
        words=struct.unpack('!10H',data)
        value=sum(words)
        while value>>16: value=(value&65535)+(value>>16)
        return ~value&65535
    address=json.loads(run('ip','-j','link','show','dev','br-lan'))[0]['address']
    dst=bytes.fromhex(address.replace(':',''))
    wire=socket.socket(socket.AF_PACKET,socket.SOCK_RAW)
    wire.bind(('lanpeer',0))
    def send(count, offset):
        for i in range(count):
            # Unique connections span source addresses as well as ports.
            src=socket.inet_aton('192.168.10.'+str(2+(offset+i)//60000))
            port=1024+(offset+i)%60000
            udp=struct.pack('!HHHH',port,5000,12,0)+b'test'
            ip=struct.pack('!BBHHHBBH4s4s',69,0,20+len(udp),0,0,64,17,0,src,socket.inet_aton('198.18.0.1'))
            ip=ip[:10]+struct.pack('!H',checksum(ip))+ip[12:]
            wire.send(dst+b'\x02\x00\x00\x00\x00\x02\x08\x00'+ip+udp)
    good((1,1,1))
    send(6000,0)
    actual=counters()
    assert sum(actual)==6000, actual
    for got,w in zip(actual,(1,2,3)):
        assert abs(got-6000*w/6) < 200, actual
    # Established connections retain their assignments without drawing again.
    send(6000,0)
    assert counters()==actual, (actual,counters())
    # Failed links get no new flows; weights renormalize over the healthy pair.
    good((1,0,1))
    send(4000,6000)
    degraded=counters()
    assert degraded[1]==0 and sum(degraded)==4000, degraded
    assert abs(degraded[0]-1000)<160 and abs(degraded[2]-3000)<160, degraded
    good((0,0,1))
    send(1000,10000)
    assert counters()==[0,0,1000], counters()
    good((0,0,0))
    send(100,11000)
    assert counters()==[0,0,0]
    good((1,1,1),(3,2,1))
    send(6000,12000)
    recovered=counters()
    assert recovered[0]>recovered[1]>recovered[2]>0, recovered
    assert abs(recovered[0]-3000)<200 and abs(recovered[2]-1000)<200, recovered
    # Repeat identical settings: signature short-circuit preserves nft counters.
    good((1,1,1),(3,2,1))
    assert counters()==recovered
    # A disconnected/unconfigured WiFi interface need not have a device name.
    good((1,1,0),devices=('wan1','wan2','-'))
    assert 'unreachable default' in run('ip','route','show','table','224')
    good((1,1,1),(3,2,1))
    send(6000,18000)
    recovered=counters()
    for weights in [(0,1,1),(-1,1,1),(101,1,1),('2;id',1,1),('01',1,1)]:
        assert apply((1,1,1),weights).returncode != 0
    assert apply((1,1,1),devices=('wan1','wan1','wan3')).returncode != 0
    assert apply((1,1,1),devices=('br-lan','wan2','wan3')).returncode != 0
    # A foreign routing table must be rejected without removing it or nft state.
    run('ip','route','add','203.0.113.0/24','dev','wan3','table','224','proto','99')
    assert apply((1,0,1)).returncode != 0
    assert '203.0.113.0/24' in run('ip','route','show','table','224')
    assert counters()==recovered
    run('ip','route','del','203.0.113.0/24','dev','wan3','table','224','proto','99')
    run(str(helper),'clear',env=env)
    assert '22223:' not in run('ip','-4','rule','show')
    for table in ('223','224'):
        assert not run('ip','route','show','table',table).strip()
    print('PASS kernel routing/nft: all eight health combinations, weighted flows',actual,
          'degraded',degraded,'recovered',recovered,
          '; sticky connections, idempotence, guards, validation and cleanup.')
