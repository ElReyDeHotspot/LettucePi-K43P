"""Restore Zapret runtime executable bits after Windows payload staging."""
from pathlib import Path


def normalize(root):
    root = Path(root).resolve()
    base = root / 'opt/zapret2'
    required = [base / 'nfq2/nfqws2', base / 'ipset/create_ipset.sh']
    for path in required:
        assert path.is_file() and not path.is_symlink(), f'Missing Zapret runtime: {path}'
    for path in base.rglob('*'):
        if path.is_file() and not path.is_symlink():
            with path.open('rb') as stream:
                magic = stream.read(4)
            # Shell entry points include extensionless OpenWrt hooks. Pin data
            # to 0644 too: Windows copies may otherwise make every file 0777.
            executable = magic.startswith(b'#!') or magic == b'\x7fELF'
            path.chmod(0o755 if executable else 0o644)
    for path in required:
        assert path.stat().st_mode & 0o777 == 0o755, f'Non-executable Zapret runtime: {path}'
