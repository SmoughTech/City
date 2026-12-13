#!/usr/bin/env python3
"""Builds the game's sounds from the source packs (not kept in the repo).
   One-shot effects go into game/sfx.js as small mono Ogg clips (base64), so they load from file:// without fetches.
   Music and background loops go to game/audio/*.ogg and stream through <audio> elements.
   Usage: python3 tools/build_audio.py [source dir]   (default /home/claude/audio_src)"""
import sys, os, subprocess, base64, json, glob, re

SRC = sys.argv[1] if len(sys.argv) > 1 else '/home/claude/audio_src'
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, 'game', 'audio'); os.makedirs(OUT, exist_ok=True)
Z = os.path.join(SRC, 'zips')
K_IMP = Z + '/kenney_impact-sounds/Audio/'; K_RPG = Z + '/kenney_rpg-audio/Audio/'; K_UI = Z + '/kenney_interface-sounds/Audio/'
RPG = Z + '/rpg_sound_pack/RPG Sound Pack/'; CR = Z + '/80-CC0-creature-SFX/'; MON = Z + '/monster_sfx_pack_2/'
SW = Z + '/sword_-_starninjas/sword - StarNinjas/'; SC = Z + '/sword_clash_-_starninjas/'

def find(pat):
    L = sorted(glob.glob(pat, recursive=True)); L = [f for f in L if '/__MACOSX/' not in f and not os.path.basename(f).startswith('._')]
    if not L: raise SystemExit('no files for ' + pat)
    return L
def rng(fmt, a, b): return [fmt % i for i in range(a, b + 1)]

# bank name -> list of source files (each becomes one variant); optional (start, maxdur) trims
BANKS = {
  'swing': find(RPG + 'battle/swing*.wav'),
  'hit': find(K_IMP + 'impactPunch_medium_00*.ogg'),
  'hit_big': find(K_IMP + 'impactPunch_heavy_00*.ogg'),
  'squish': find(K_IMP + 'impactSoft_heavy_00*.ogg') + find(K_RPG + 'knifeSlice*.ogg'),
  'clang': find(K_IMP + 'impactMetal_light_00*.ogg') + find(K_IMP + 'impactPlate_light_00*.ogg'),
  'metal': find(K_IMP + 'impactMetal_medium_00*.ogg'),
  'plate': find(K_IMP + 'impactPlate_medium_00*.ogg'),
  'thunk': find(K_IMP + 'impactWood_light_00*.ogg'),
  'thud': find(K_IMP + 'impactSoft_medium_00*.ogg'),
  'thud_big': find(K_IMP + 'impactWood_heavy_00*.ogg'),
  'chop': find(K_RPG + 'chop.ogg') + find(K_IMP + 'impactWood_medium_00*.ogg'),
  'mine': find(K_IMP + 'impactMining_00*.ogg'),
  'plank': find(K_IMP + 'impactPlank_medium_00*.ogg'),
  'pickup': find(K_RPG + 'handleSmallLeather*.ogg') + find(K_RPG + 'beltHandle*.ogg'),
  'coins': find(K_RPG + 'handleCoins*.ogg') + find(RPG + 'inventory/coin*.wav'),
  'cloth': find(K_RPG + 'cloth[0-9].ogg') + find(RPG + 'inventory/cloth*.wav'),
  'chain': find(RPG + 'inventory/chainmail*.wav') + find(RPG + 'inventory/armor-light.wav'),
  'draw': find(RPG + 'battle/sword-unsheathe*.wav'),
  'knife': find(K_RPG + 'drawKnife*.ogg'),
  'door_open': find(K_RPG + 'doorOpen_*.ogg'), 'door_close': find(K_RPG + 'doorClose_*.ogg'), 'creak': find(K_RPG + 'creak*.ogg'),
  'pot': find(K_RPG + 'metalPot*.ogg'), 'bottle': find(RPG + 'inventory/bottle.wav') + find(RPG + 'inventory/bubble*.wav'),
  'magic': find(RPG + 'battle/magic1.wav'), 'spell': find(RPG + 'battle/spell.wav'),
  'step_grass': find(K_IMP + 'footstep_grass_00*.ogg'), 'step_snow': find(K_IMP + 'footstep_snow_00*.ogg'), 'step_wood': find(K_IMP + 'footstep_wood_00*.ogg'),
  'step_stone': find(K_IMP + 'footstep_concrete_00*.ogg'), 'step_dirt': find(K_RPG + 'footstep0*.ogg'),
  'ui_click': find(K_UI + 'click_00*.ogg'), 'ui_open': find(K_UI + 'open_00*.ogg'), 'ui_close': find(K_UI + 'close_00*.ogg'), 'ui_error': find(K_UI + 'error_00[1-4].ogg'),
  'ui_ok': find(K_UI + 'confirmation_00*.ogg'), 'ui_select': find(K_UI + 'select_00[1-4].ogg'), 'ui_ping': find(K_UI + 'pluck_00*.ogg'), 'ui_up': find(K_UI + 'maximize_00[5-8].ogg'),
  'ui_drop': find(K_UI + 'drop_00*.ogg'), 'ui_book': find(K_RPG + 'bookFlip*.ogg'), 'book_open': find(K_RPG + 'bookOpen.ogg'), 'book_close': find(K_RPG + 'bookClose.ogg'),
  'beast': find(RPG + 'NPC/gutteral beast/mnstr*.wav'), 'ogre': find(RPG + 'NPC/ogre/ogre*.wav'), 'giant': find(RPG + 'NPC/giant/giant*.wav'), 'shade': find(RPG + 'NPC/shade/shade*.wav'),
  'bite': find(RPG + 'NPC/beetle/bite-small*.wav'), 'zombie': find(MON + '**/monster-*.wav'), 'wolfman': find(RPG + 'NPC/misc/wolfman.wav')
}
MAXDUR = { 'spell': 1.6, 'zombie': 2.2, 'shade': 2.0, 'giant': 2.4, 'ogre': 2.0, 'beast': 1.8 }

def run(args): return subprocess.run(args, capture_output=True, text=True)
def peak_db(f, filt):
    r = run(['ffmpeg', '-hide_banner', '-i', f, '-af', filt + ',volumedetect', '-f', 'null', '-'])
    m = re.search(r'max_volume: (-?[\d.]+) dB', r.stderr); return float(m.group(1)) if m else 0.0

def sfx(f, bank):
    trim = 'silenceremove=start_periods=1:start_threshold=-42dB:start_silence=0.01,areverse,silenceremove=start_periods=1:start_threshold=-55dB:start_silence=0.02,areverse'
    if bank in MAXDUR: trim += ',atrim=0:%s,afade=t=out:st=%s:d=0.25' % (MAXDUR[bank], MAXDUR[bank] - 0.25)
    pk = peak_db(f, 'aformat=channel_layouts=mono,' + trim); gain = -1.0 - pk
    r = subprocess.run(['ffmpeg', '-v', 'error', '-i', f, '-af', 'aformat=channel_layouts=mono,' + trim + ',volume=%.2fdB' % gain, '-ar', '32000', '-c:a', 'libvorbis', '-q:a', '3', '-f', 'ogg', '-'], capture_output=True)
    if r.returncode or len(r.stdout) < 200: print('  skip', f, r.stderr[-200:]); return None
    return base64.b64encode(r.stdout).decode()

def build_sfx():
    out = {}; total = 0
    for bank, files in BANKS.items():
        vs = [v for v in (sfx(f, bank) for f in files) if v]; out[bank] = vs; total += sum(len(v) for v in vs)
        print('%-12s %2d clips' % (bank, len(vs)))
    js = '/* Sunder sound effects: CC0 clips (Kenney, artisticdude, Ogrebane), trimmed and levelled by tools/build_audio.py */\nwindow.SUNDER_SFX = ' + json.dumps(out, separators=(',', ':')) + ';\n'
    open(os.path.join(ROOT, 'game', 'sfx.js'), 'w').write(js); print('sfx.js %.1f MB' % (len(js) / 1e6))

# streamed audio: [out name, source, loudness target, quality, loop crossfade seconds (0 = play through), clip length]
N = SRC + '/nature/Nature Ambient Pack Vol 1 - mp3/'
AMB = lambda cat, nm: N + cat + '/AMB_Nature Pack Vol 1_' + nm + '.mp3'
STREAMS = [
  ['amb_forest_day', AMB('Forest Enviroments', 'Forest Enviroments_Forest Day'), -30, 0, 2.5, 60],
  ['amb_forest_night', AMB('Forest Enviroments', 'Forest Enviroments_Forest Night'), -30, 0, 2.5, 60],
  ['amb_clearing', AMB('Forest Enviroments', 'Forest Enviroments_Forest Clearing'), -30, 0, 2.5, 60],
  ['amb_evening', AMB('Weather', 'Weather_Summer Evening'), -30, 0, 2.5, 60],
  ['amb_pine', AMB('Forest Enviroments', 'Forest Enviroments_Pine Forest '), -30, 0, 2.5, 60],
  ['amb_swamp', AMB('Water Enviroments', 'Water Enviroments_Swamp'), -30, 0, 2.5, 60],
  ['amb_winter', AMB('Weather', 'Weather_Winter Wind'), -30, 0, 2.5, 60],
  ['amb_peak', AMB('Weather', 'Weather_Mountain Peak'), -30, 0, 2.5, 60],
  ['amb_desert', AMB('Weather', 'Weather_Desert Wind'), -30, 0, 2.5, 60],
  ['amb_embers', AMB('Fire & Elemental', ' Fire & Elemental_Dying Embers'), -30, 0, 2.5, 60],
  ['amb_bonfire', AMB('Fire & Elemental', ' Fire & Elemental_Large Bonfire'), -30, 0, 2.5, 50],
  ['amb_campfire', AMB('Fire & Elemental', ' Fire & Elemental_Campfire Crackling'), -30, 0, 2.5, 40],
  ['amb_stream', AMB('Water Enviroments', 'Water Enviroments_Mountain Stream'), -30, 0, 2.5, 50],
  ['amb_spooky', AMB('Forest Enviroments', 'Forest Enviroments_Spooky Forest'), -30, 0, 2.5, 60],
  ['amb_cave', AMB('Water Enviroments', 'Water Enviroments_ Underground River '), -32, 0, 2.5, 50],
  ['mus_town1', SRC + '/music/The_Old_Tower_Inn.mp3', -20, 1, 0, 0], ['mus_town2', SRC + '/music/Loop_Market_Day.mp3', -21, 1, 0, 0],
  ['mus_town3', SRC + '/music/Kings_Feast.mp3', -20, 1, 0, 0], ['mus_town4', SRC + '/music/Minstrel_Dance.mp3', -20, 1, 0, 0],
  ['mus_explore1', SRC + '/music/Exploration.mp3', -20, 1, 0, 0], ['mus_explore2', SRC + '/music/harvestseason.mp3', -20, 1, 0, 0],
  ['mus_explore3', SRC + '/music/VistulaShort.mp3', -20, 1, 0, 0], ['mus_explore4', SRC + '/music/Rejoicing.mp3', -20, 1, 0, 0],
  ['mus_night1', SRC + '/music/Lament_for_a_Warriors_Soul_REUPLOAD.mp3', -21, 1, 0, 0],
  ['mus_battle', SRC + '/music/battle.mp3', -19, 1, 3, 0], ['mus_defeat', SRC + '/music/defeat.mp3', -19, 1, 0, 0]
]
# whistles and insect drones found by tools/tonal analysis: notched out; every loop also gets its highs (insects) shelved down
NOTCH = { 'amb_forest_night': [1270, 2540, 3810], 'amb_evening': [2160, 3590, 4320], 'amb_pine': [6550, 3275], 'amb_swamp': [5527, 4264, 5570], 'amb_clearing': [2856, 2546, 2150], 'amb_peak': [3327, 3214], 'amb_forest_day': [4358, 4450] }
def amb_filter(name):
    f = ['equalizer=f=%d:t=q:w=4:g=-26' % hz for hz in NOTCH.get(name, [])]
    if name.startswith('amb_') and name not in ('amb_campfire', 'amb_bonfire', 'amb_embers'): f.append('highshelf=f=2800:g=-9')
    return ','.join(f)
def build_streams():
    for name, src, lufs, q, xf, clip in STREAMS:
        dst = os.path.join(OUT, name + '.ogg'); extra = amb_filter(name); norm = (extra + ',' if extra else '') + 'loudnorm=I=%d:TP=-1.5:LRA=11' % lufs
        if xf:
            L = clip or float(run(['ffprobe', '-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', src]).stdout) - xf - 0.2
            # seamless loop: the last xf seconds cross-fade into the first xf seconds, so the end runs straight into the start
            fc = '[0]atrim=start=%s:end=%s,asetpts=PTS-STARTPTS[a];[1]atrim=start=0:end=%s,asetpts=PTS-STARTPTS[b];[a][b]acrossfade=d=%s:c1=tri:c2=tri,%s' % (xf, L + xf, xf, xf, norm)
            args = ['ffmpeg', '-v', 'error', '-y', '-i', src, '-i', src, '-filter_complex', fc]
        else: args = ['ffmpeg', '-v', 'error', '-y', '-i', src, '-af', norm]
        r = run(args + ['-ar', '44100', '-ac', '2', '-c:a', 'libvorbis', '-q:a', str(q), dst])
        print('%-16s %s %.1f MB' % (name, 'ERR ' + r.stderr[-200:] if r.returncode else 'ok', os.path.getsize(dst) / 1e6 if os.path.exists(dst) else 0))
    open(os.path.join(OUT, 'CREDITS.txt'), 'w').write("""Sunder - audio credits
Music: RandomMind (CC0) - The Old Tower Inn, Market Day, King's Feast, Minstrel Dance, Exploration, Harvest Season, Vistula, Rejoicing, Lament for a Warrior's Soul, Battle, Defeat Theme.
Background sound: "Nature Ambient Pack Vol 1" by JC Sounds, CC BY 4.0 (https://creativecommons.org/licenses/by/4.0/), opengameart.org/node/180349. Trimmed, levelled and looped.
Sound effects (CC0): Kenney (kenney.nl: Impact Sounds, RPG Audio, Interface Sounds), artisticdude (RPG Sound Pack), Ogrebane (Monster Sound Effects 2).
""")

if __name__ == '__main__':
    what = os.environ.get('ONLY', 'all')
    if what in ('all', 'sfx'): build_sfx()
    if what in ('all', 'streams'): build_streams()
