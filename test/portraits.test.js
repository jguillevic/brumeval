import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, statSync } from 'node:fs';
import { PORTRAITS, PORTRAIT_INDEX, CLASSES, SPECIES, buildCharacter, defaultPortrait, portraitOf, validateCreation } from '../shared/rules.js';
import { NPCS } from '../shared/lore.js';

const input = { name: 'Aldric', species: 'nain', cls: 'guerrier', background: 'soldat',
  scores: { for: 15, dex: 13, con: 14, int: 10, sag: 12, cha: 8 }, bonus: { mode: 'deux', plus2: 'for', plus1: 'con' } };
const file = (name) => new URL(`../client/assets/portraits/${name}`, import.meta.url);

test('portrait : facultatif, parmi les portraits de joueurs de l\'index', () => {
  assert.ok(validateCreation(input).ok);
  assert.ok(validateCreation({ ...input, portrait: Object.keys(PORTRAITS)[0] }).ok);
  assert.equal(validateCreation({ ...input, portrait: '../../etc/passwd' }).ok, false);
  assert.equal(validateCreation({ ...input, portrait: 'toString' }).ok, false);
  assert.equal(validateCreation({ ...input, portrait: 'npc_ysabeau' }).ok, false); // portrait de PNJ : pas pour les joueurs
  assert.equal(validateCreation({ ...input, portrait: 'mon_squelette' }).ok, false);
  const other = Object.keys(PORTRAITS).find((id) => !PORTRAITS[id].species.includes('nain'));
  assert.equal(buildCharacter({ ...input, portrait: other }).portrait, other);
  const def = buildCharacter(input).portrait;
  assert.ok(PORTRAITS[def].species.includes('nain') && PORTRAITS[def].classes.includes('guerrier'));
});

test('portrait par défaut des anciens personnages : même espèce (et classe conseillée)', () => {
  for (const s of Object.keys(SPECIES)) {
    for (const c of Object.keys(CLASSES)) {
      const id = defaultPortrait({ species: s, cls: c });
      assert.ok(PORTRAITS[id], `${s}/${c}`);
      assert.ok(PORTRAITS[id].species.includes(s), `${s}/${c} -> ${id}`);
    }
  }
  const elfe = portraitOf({ species: 'elfe', cls: 'clerc' });
  assert.ok(PORTRAITS[elfe].classes.includes('clerc'));
  assert.equal(portraitOf({ species: 'elfe', cls: 'clerc', portrait: 'inconnu' }), elfe);
  const orc = Object.keys(PORTRAITS).find((id) => PORTRAITS[id].species.includes('orc'));
  assert.equal(portraitOf({ species: 'elfe', cls: 'clerc', portrait: orc }), orc);
});

test('index des portraits : champs, fichiers présents, poids raisonnable', () => {
  const ids = new Set();
  let total = 0;
  for (const p of PORTRAIT_INDEX) {
    assert.match(p.id, /^[a-z0-9_.-]+$/);
    assert.ok(!ids.has(p.id), `id en double : ${p.id}`);
    ids.add(p.id);
    assert.ok(p.author && p.license, `${p.id} : auteur et licence obligatoires`);
    for (const f of [p.file, p.small].filter(Boolean)) {
      assert.ok(existsSync(file(f)), `${f} manquant`);
      total += statSync(file(f)).size;
    }
    if (!p.npc) {
      assert.ok(p.species?.every((s) => SPECIES[s]), `${p.id} : espèces`);
      assert.ok(p.classes?.every((c) => CLASSES[c]), `${p.id} : classes`);
    } else if (!/^(villageois|monstre):/.test(p.npc)) {
      assert.ok(NPCS[p.npc], `${p.id} : PNJ inconnu ${p.npc}`);
    }
  }
  assert.ok(total <= 2 * 1024 * 1024, `portraits trop lourds : ${total} octets`);
});
