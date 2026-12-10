"""Rebuild the self-contained Editing Room HTML from its current shell and source modules."""
from pathlib import Path
import re, subprocess, tempfile, json
ROOT=Path(__file__).resolve().parents[1]
TARGET=ROOT/'index.html'
def build():
    html=TARGET.read_text(encoding='utf-8')
    data=re.search(r'<script id="app-data"[^>]*>(.*?)</script>',html,re.S).group(1)
    parsed=json.loads(data)
    assert [(len([t for p in parsed['workspaces'][n]['phases'] for t in p['tasks']]),sum(len(t['steps']) for p in parsed['workspaces'][n]['phases'] for t in p['tasks'])) for n in ('mobile','davinci')]==[(77,388),(93,528)]
    core=(ROOT/'sync/core.js').read_text()
    html=re.sub(r'<!-- er-sync-core:start -->.*?<!-- er-sync-core:end -->\n?', '',html,flags=re.S)
    marker='<script>(() => {'
    assert html.count(marker)==1
    html=html.replace(marker,'<!-- er-sync-core:start -->\n<script id="er-sync-core">\n'+core+'\n</script>\n<!-- er-sync-core:end -->\n'+marker,1)
    modules=[('er-sync-integration','integration'),('er-experience','experience'),('er-custom','custom')]
    bundle=''
    for tag,name in modules:
        html=re.sub(r'/\* '+tag+r':start \*/.*?/\* '+tag+r':end \*/\n?', '',html,flags=re.S)
        code=(ROOT/f'sync/{name}.js').read_text()
        assert '</script' not in code.lower()
        bundle+=f'/* {tag}:start */\n'+code+f'\n/* {tag}:end */\n'
    boot="fillIcons();applyAppIcon();render();if('ResizeObserver' in window)"
    assert html.count(boot)==1
    html=html.replace(boot,bundle+boot,1)
    assert re.search(r'<script id="app-data"[^>]*>(.*?)</script>',html,re.S).group(1)==data
    assert '<html lang="en">' in html
    with tempfile.TemporaryDirectory() as tmp:
        for i,(attrs,script) in enumerate(re.findall(r'<script([^>]*)>(.*?)</script>',html,re.S)):
            if 'application/json' in attrs:continue
            path=Path(tmp)/f'{i}.js';path.write_text(script);subprocess.run(['node','--check',str(path)],check=True)
    TARGET.write_text(html,encoding='utf-8')
    print('Built Editing Room 35.0.0-weekend; source data and task IDs retained.')
if __name__=='__main__':build()
