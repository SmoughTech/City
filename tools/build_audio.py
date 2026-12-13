#!/usr/bin/env python3
"""Builds game/sfx.js: recorded clips the game plays, as base64 Ogg in one script (the game page loads it from disk).
Clips come from Sunder's audio set (CC0 effects; the park ambiences are CC BY 4.0, credited in game/AUDIO-CREDITS.txt).
Usage: python3 tools/build_audio.py /path/to/sunder   (needs node and ffmpeg)"""
import base64, json, os, subprocess, sys, tempfile
sunder = sys.argv[1]
here = os.path.dirname(os.path.abspath(__file__))
# effects: taken as they are from Sunder's levelled set
want = ['step_stone', 'step_grass', 'step_dirt', 'hit', 'hit_big', 'thud', 'thud_big', 'metal', 'clang', 'coins', 'cloth', 'door_open', 'door_close',
        'ui_click', 'ui_open', 'ui_close', 'ui_ok', 'ui_error', 'ui_select', 'ui_ping', 'swing', 'bottle', 'pickup']
js = subprocess.run(['node', '-e', 'global.window={};require(process.argv[1]);process.stdout.write(JSON.stringify(window.SUNDER_SFX))', os.path.join(sunder, 'game', 'sfx.js')], capture_output=True, text=True, check=True).stdout
src = json.loads(js)
out = {k: src[k] for k in want}
# ambiences: 20 s loops, mono, light
for name, f, start in [('amb_birds', 'amb_forest_day', 5), ('amb_crickets', 'amb_forest_night', 5), ('amb_water', 'amb_stream', 3)]:
    with tempfile.TemporaryDirectory() as d:
        o = os.path.join(d, 'a.ogg')
        subprocess.run(['ffmpeg', '-v', 'error', '-y', '-ss', str(start), '-t', '20', '-i', os.path.join(sunder, 'game', 'audio', f + '.ogg'),
                        '-af', 'afade=t=in:d=0.05,afade=t=out:st=19.95:d=0.05', '-ac', '1', '-ar', '22050', '-c:a', 'libvorbis', '-q:a', '1', o], check=True)
        out[name] = [base64.b64encode(open(o, 'rb').read()).decode()]
dst = os.path.join(here, '..', 'game', 'sfx.js')
with open(dst, 'w') as fh:
    fh.write('/* City sound clips: CC0 effects (Kenney, artisticdude) and CC BY 4.0 park ambience (JC Sounds), see AUDIO-CREDITS.txt. Built by tools/build_audio.py */\n')
    fh.write('window.GAME_SFX = ' + json.dumps(out, separators=(',', ':')) + ';\n')
print('wrote', dst, os.path.getsize(dst), 'bytes')
