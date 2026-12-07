"""Verified one-time upgrade of the exact v33 shell to v34; retain embedded media."""
from pathlib import Path
import base64,gzip,hashlib,json,re
root=Path(__file__).resolve().parents[1]
target=root/'index.html'
def gitsha(b):
    return hashlib.sha1(b'blob '+str(len(b)).encode()+b'\0'+b).hexdigest()
def run():
    old=target.read_bytes()
    if b'/* er-custom:start */' in old:
        print('Custom shell already installed.');return
    payload=(root/'tools/v34-release.json.gz').read_bytes()
    if gitsha(payload)!='44c1d4e1607117d46e57da75e12d55f6f5a078dc':
        raise SystemExit('Release payload checksum mismatch.')
    data=json.loads(gzip.decompress(payload))
    if gitsha(old)!=data['base']:
        raise SystemExit('The v33 base changed. Stop rather than overwrite.')
    assets={hashlib.sha256(x).hexdigest():x for x in re.findall(rb'data:image/(?:png|jpeg|webp|jpg);base64,[A-Za-z0-9+/=]+',old)}
    shell=base64.b64decode(data['shell'])
    new=re.sub(rb'@@ERASSET_([0-9a-f]{64})@@',lambda m:assets[m[1].decode()],shell)
    if gitsha(new)!=data['target'] or gitsha(new)!='98feec643d503e0a2c9e037972185b1d7537841e':
        raise SystemExit('Reconstructed HTML checksum mismatch.')
    allowed={'sw.js','sync/core.js','sync/integration.js','sync/experience.js','sync/custom.js','tools/build_sync.py','tests/merge.test.cjs','tests/offline.test.cjs','tests/v34-browser.py','UPDATE_v34.md','v34-browser-report.json'}
    if set(data['files'])!=allowed:raise SystemExit('Unexpected release paths.')
    for name,b64 in data['files'].items():
        p=root/name;p.parent.mkdir(parents=True,exist_ok=True);p.write_bytes(base64.b64decode(b64))
    target.write_bytes(new)
    print('Verified v34 HTML:',gitsha(new))
if __name__=='__main__':run()
