import json, shutil, os, sys

p = '/home/omchoksi/.local/share/Jan/data/settings.json'
backup = os.path.join(os.path.dirname(__file__), 'jan_settings_backup.json')
if not os.path.exists(backup):
    shutil.copy2(p, backup)
d = json.load(open(p))
raw = d.get('setting-local-api-server')
inner = json.loads(raw) if isinstance(raw, str) else raw
st = inner['state']
st['enableOnStartup'] = True
st['serverHost'] = '0.0.0.0'
st['serverPort'] = 1337
st['corsEnabled'] = True
d['setting-local-api-server'] = json.dumps(inner)
with open(p, 'w') as f:
    json.dump(d, f)
print('updated', st['enableOnStartup'], st['serverHost'], st['serverPort'])
