#!/usr/bin/env python3
# Prépare les sons de Brumeval (client/assets/audio/) à partir d'un clone de flare-game :
#   python3 scripts/audio-flare.py /chemin/vers/flare-game
# Besoins : ffmpeg (libmp3lame), numpy.
# Musiques : on cherche dans chaque piste un extrait [a, b) dont la fin ressemble au début (spectre sur 4 s),
# on cale b à l'échantillon près, on fond la couture (2,5 s), on égalise la sonie, puis on encode en MP3 mono 48 kb/s.
# Chaque boucle est entourée de 0,1 s de sa fin (avant) et de son début (après) : le décodeur MP3 a ainsi du contexte
# aux points de bouclage (client/audio.js, PRE et loopPoints). Les durées de boucle affichées vont dans MUSIC / LOOPS.
import os, subprocess, sys, tempfile, wave
import numpy as np

FLARE = sys.argv[1] if len(sys.argv) > 1 else 'flare-game'
OUT = os.path.join(os.path.dirname(__file__), '..', 'client', 'assets', 'audio')
SR = 44100
PRE = 0.1
FC = os.path.join(FLARE, 'mods', 'fantasycore')

# nom : (fichier Flare, a_min, a_max, longueur visée, tolérance, gain dB)
MUSIC = {
    'village': ('music/town_theme.ogg', 6, 40, 118, 10, -2.6),
    'nuit': ('music/safe_room_theme.ogg', 2, 25, 100, 12, 0.5),
    'exploration': ('music/forest_theme.ogg', 6, 35, 100, 12, -1.1),
    'ruines': ('music/dungeon_theme.ogg', 4, 30, 85, 12, 4.3),
    'combat': ('music/battle_theme.ogg', 4, 30, 60, 10, 0.3),
}
# Textures en boucle : (fichier, début, longueur, fondu, fréquence, débit)
TEXTURES = {
    'amb-vent': ('music/wind_ambient.ogg', 5, 30, 3, 22050, '32k'),
    'amb-feu': ('soundfx/environment/open_fire.ogg', 0.2, 4.0, 0.7, 22050, '40k'),
}
# Bruits ponctuels : (fichier, gain dB, fréquence, débit)
SHOTS = {
    'amb-corbeaux': ('soundfx/environment/raven_loop.ogg', 29, 32000, '48k'),
    'amb-treuil': ('soundfx/wood_open.ogg', 5.2, 32000, '48k'),
    'sfx-porte': ('soundfx/door_open.ogg', 2.2, 32000, '48k'),
    'sfx-or': ('soundfx/inventory/inventory_coins.ogg', 13.7, 32000, '48k'),
    'sfx-niveau': ('soundfx/level_up.ogg', 14.9, 32000, '48k'),
    'sfx-soin': ('soundfx/powers/heal.ogg', 11.9, 32000, '48k'),
    **{f'pas-{i}': (f'soundfx/steps/step_leather{i}.ogg', 24, 22050, '40k') for i in range(1, 5)},
}


def read(path, sr=SR):
    raw = subprocess.run(['ffmpeg', '-v', 'error', '-i', path, '-ac', '1', '-ar', str(sr), '-f', 'f32le', '-'],
                         capture_output=True, check=True).stdout
    return np.frombuffer(raw, dtype=np.float32).astype(np.float64)


def write_wav(path, x, sr):
    with wave.open(path, 'wb') as w:
        w.setnchannels(1); w.setsampwidth(2); w.setframerate(sr)
        w.writeframes((np.clip(x, -1, 1) * 32767).astype('<i2').tobytes())


def encode(src, dst, sr, rate, af=None):
    cmd = ['ffmpeg', '-v', 'error', '-y', '-i', src, '-ac', '1']
    if af:
        cmd += ['-af', af]
    subprocess.run(cmd + ['-ar', str(sr), '-c:a', 'libmp3lame', '-b:a', rate, dst], check=True)


def crossfade_loop(x, a, n, xf):
    body = x[a:a + n].copy()
    t = np.linspace(0, np.pi / 2, xf)
    body[:xf] = x[a:a + xf] * np.sin(t) + x[a + n:a + n + xf] * np.cos(t)
    return body / np.max(np.abs(body)) * 0.89


def find_loop(x, a_min, a_max, L, tol):
    hop, win = 1024, 4096
    idx = np.arange(0, len(x) - win, hop)
    P = np.abs(np.fft.rfft(np.stack([x[i:i + win] for i in idx]) * np.hanning(win), axis=1))
    edges = np.unique(np.geomspace(4, 1200, 81).astype(int))
    S = np.log1p(np.stack([P[:, edges[k]:edges[k + 1]].sum(1) for k in range(len(edges) - 1)], 1) * 20)
    S -= S.mean(1, keepdims=True)
    S /= np.linalg.norm(S, axis=1, keepdims=True) + 1e-9
    fps, W = SR / hop, int(4 * SR / hop)
    A0, A1 = int(a_min * fps), int(a_max * fps)
    B0 = int((a_min + L - tol) * fps)
    B1 = min(int((a_max + L + tol) * fps), len(S) - W - 1)
    M = S[A0:A1 + W] @ S[B0:B1 + W].T
    score = np.zeros((A1 - A0, B1 - B0))
    for k in range(W):
        score += M[k:k + A1 - A0, k:k + B1 - B0]
    for i in range(A1 - A0):
        score[i, :max(0, int(A0 + i + (L - tol) * fps) - B0)] = -9e9
        score[i, max(0, int(A0 + i + (L + tol) * fps) - B0):] = -9e9
    i, j = np.unravel_index(np.argmax(score), score.shape)
    a, b = (A0 + i) * hop, (B0 + j) * hop
    seg = x[a:a + 8192]
    cc = [np.dot(seg, x[b + d:b + d + 8192]) for d in range(-1500, 1500)]
    return a, b + int(np.argmax(cc)) - 1500


def wrap(x, sr):
    p = int(PRE * sr)
    return np.concatenate([x[-p:], x, x[:p]])


os.makedirs(OUT, exist_ok=True)
with tempfile.TemporaryDirectory() as tmp:
    for name, (f, a_min, a_max, L, tol, db) in MUSIC.items():
        x = read(os.path.join(FC, f))
        a, b = find_loop(x, a_min, a_max, L, tol)
        body = crossfade_loop(x, a, b - a, int(2.5 * SR))
        w1, w2 = os.path.join(tmp, name + '.wav'), os.path.join(tmp, name + '-n.wav')
        write_wav(w1, body, SR)
        subprocess.run(['ffmpeg', '-v', 'error', '-y', '-i', w1, '-af', f'volume={db}dB,alimiter=limit=0.89:level=false:latency=1',
                        '-c:a', 'pcm_s16le', w2], check=True)
        with wave.open(w2) as w:
            y = np.frombuffer(w.readframes(w.getnframes()), dtype='<i2') / 32767
        write_wav(w1, wrap(y, SR), SR)
        encode(w1, os.path.join(OUT, f'musique-{name}.mp3'), 32000, '48k')
        print(f'musique-{name}.mp3 : {f} de {a / SR:.3f} s à {b / SR:.3f} s, boucle {(b - a) / SR:.4f} s')
    for name, (f, start, L, X, sr, rate) in TEXTURES.items():
        x = read(os.path.join(FC, f), sr)
        body = crossfade_loop(x, int(start * sr), int(L * sr), int(X * sr))
        w1 = os.path.join(tmp, name + '.wav')
        write_wav(w1, wrap(body, sr), sr)
        encode(w1, os.path.join(OUT, name + '.mp3'), sr, rate)
        print(f'{name}.mp3 : {f} de {start} s, boucle {L} s')
    for name, (f, db, sr, rate) in SHOTS.items():
        encode(os.path.join(FC, f), os.path.join(OUT, name + '.mp3'), sr, rate, f'volume={db}dB,alimiter=limit=0.9:level=false:latency=1')
        print(f'{name}.mp3 : {f}')
