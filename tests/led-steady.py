"""Exercise the actual LED shell policy against disposable sysfs fixtures."""
from pathlib import Path
import subprocess
import tempfile

REPO = Path(__file__).resolve().parents[1]
HELPER = (REPO / 'payload/usr/libexec/chester-led-steady').read_text()
MODEM = (REPO / 'payload/usr/share/qmodem/led_scripts/m01k43.sh').read_text()

for chassis in ('three-port-no-usbc', 'four-port-front-usbc'):
    with tempfile.TemporaryDirectory() as temp:
        root = Path(temp)
        leds = root / 'leds'
        leds.mkdir()
        state = root / 'state'
        flag = root / 'enabled'
        flag.write_text('1\n')
        fixtures = {
            'blue:wlan': ('none [netdev]', 1),
            'mt76-phy0': ('none [phy0tpt] phy0radio', 1),
            'mt76-phy1': ('none [phy1tx]', 1),  # no radio trigger: steady fallback
            'yellow:4g': ('none [heartbeat]', 1),
            'yellow:5g': ('none [timer]', 1),
            'blue:wan': ('[none] timer', 1),
            'red:wan': ('[none] timer', 0),
        }
        # These are policy fixtures, not an asserted physical jack mapping.
        ethernet = [f'port{n}:activity' for n in range(3 if chassis.startswith('three') else 4)]
        fixtures.update({name: ('none [netdev]', 1) for name in ethernet})
        fixtures['unknown:activity'] = ('none [netdev]', 1)
        for name, (trigger, brightness) in fixtures.items():
            led = leds / name
            led.mkdir()
            for field, value in dict(trigger=trigger, brightness=brightness,
                                     max_brightness=255,
                                     device_name=('lan' + str(ethernet.index(name) + 1)
                                                  if name in ethernet else
                                                  'custom0' if name == 'unknown:activity' else 'phy0-ap0'),
                                     rx=0 if name in ethernet else 1,
                                     tx=0 if name in ethernet else 1, link=0).items():
                (led / field).write_text(str(value) + '\n')
        script = root / 'policy.sh'
        script.write_text(HELPER.replace('$(uci -q get misectel.main.led_power)',
                                        f'$(cat "{flag}")')
                          .replace('/sys/class/leds', str(leds))
                          .replace('/var/run/chester-led-state', str(state)))
        def run():
            subprocess.run(['sh', str(script)], check=True)
        def value(name, field):
            return (leds / name / field).read_text().strip()
        run()
        assert value('blue:wlan', 'rx') == value('blue:wlan', 'tx') == '0'
        assert value('blue:wlan', 'link') == '1'
        for name in ethernet:
            assert value(name, 'rx') == value(name, 'tx') == value(name, 'link') == '1'
        assert value('unknown:activity', 'rx') == '1', 'preserve unknown vendor policy'
        assert value('mt76-phy0', 'trigger') == 'phy0radio'
        for name in ('mt76-phy1', 'yellow:4g', 'yellow:5g'):
            assert value(name, 'trigger') == 'none'
            assert value(name, 'brightness') == '255'
        assert value('red:wan', 'brightness') == '0', 'inactive color must stay off'
        for cycle in range(3):
            flag.write_text('0\n')
            run()
            run()  # repeated enforcement must not overwrite the saved On state
            assert all(value(name, 'brightness') == '0' for name in fixtures)
            assert all(value(name, 'trigger') == 'none' for name in fixtures)
            flag.write_text('1\n')
            run()
            assert value('mt76-phy0', 'trigger') == 'phy0radio'
            assert value('blue:wan', 'brightness') == '1'
            assert value('red:wan', 'brightness') == '0'
            assert value('blue:wlan', 'trigger') == 'netdev'
            assert value('blue:wlan', 'device_name') == 'phy0-ap0'
            assert value('blue:wlan', 'rx') == value('blue:wlan', 'tx') == '0'
            for name in ethernet:
                assert value(name, 'trigger') == 'netdev'
                assert value(name, 'rx') == value(name, 'tx') == value(name, 'link') == '1'
            assert not list(state.iterdir()), 'no stale snapshots or lock'
        # Exercise the real vendor status-selection functions, with modem replies stubbed.
        funcs = MODEM.split('# Loop forever')[0]
        funcs = '\n'.join(line for line in funcs.splitlines() if not line.startswith('. /'))
        funcs = funcs.replace('/sys/class/leds', str(leds))
        scenario = root / 'modem.sh'
        scenario.write_text(funcs + '''
sim_inserted() { echo "$SIM"; }
get_mode() { echo "$NR"; }
get_rsrp() { echo "$RSRP"; }
qmodem_connectivity_probe() { [ "$ONLINE" = 1 ]; }
SIM=0; NR=1; RSRP=-85; ONLINE=0
main; internet_led
[ "$(cat "''' + str(leds) + '''/yellow:4g/brightness")" = 255 ] || exit 1
[ "$(cat "''' + str(leds) + '''/yellow:5g/trigger")" = none ] || exit 1
for NR in 0 1; do
    for RSRP in -120 -100 -85; do
        SIM=1; last_netstat=""; main
    done
done
ONLINE=1; internet_led
[ "$(cat "''' + str(leds) + '''/blue:wan/brightness")" = 255 ] || exit 1
[ "$(cat "''' + str(leds) + '''/red:wan/brightness")" = 0 ] || exit 1
''')
        subprocess.run(['sh', str(scenario)], check=True)
        assert all(value(name, 'trigger') == 'none' for name in
                   ('yellow:4g', 'yellow:5g', 'blue:wan', 'red:wan'))
    print(f'PASS {chassis}: Ethernet RX/TX blinking enabled, steady panel, 3 Off/On cycles, modem states')
print('Physical Ethernet PHY/socket LED behavior is not simulated or verified.')
