#!/usr/bin/env node
/** Render exercise pictures from the pose files. See README.md. */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';
import { png } from './lib/png.mjs';
import { draw, merge } from './lib/scene.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
export function load(dir = path.join(HERE, 'poses')) {
  const all = {}; for (const f of fs.readdirSync(dir).filter((n) => n.endsWith('.json')).sort()) for (const [id, e] of Object.entries(JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8')))) { if (all[id]) throw new Error(`${id} is in two pose files`); all[id] = { ...e, family: f.slice(0, -5) }; }
  const whole = (id, seen = []) => { const e = all[id]; if (!e) throw new Error(`Nothing called ${id}`); if (seen.includes(id)) throw new Error(`${id} extends itself`); if (!e.extends) return { id, ...e }; const b = whole(e.extends, [...seen, id]); const o = merge(b, e); o.kit = e.kit ?? b.kit; o.muscles = e.muscles; o.held = e.held ?? b.held; o.id = id; delete o.extends; return o; };
  return Object.fromEntries(Object.keys(all).map((id) => [id, whole(id)]));
}
async function save(px, size, file, sharp, width = size) { if (sharp) await sharp(px, { raw: { width, height: size, channels: 4 } }).webp({ quality: 82, alphaQuality: 90, effort: 6 }).toFile(file + '.webp'); else fs.writeFileSync(file + '.png', png(px, width, size)); }

if (isMainThread && process.argv[1] === fileURLToPath(import.meta.url)) {
  const arg = (n, d) => { const i = process.argv.indexOf('--' + n); return i < 0 ? d : process.argv[i + 1]; };
  const out = path.resolve(arg('out', path.join(HERE, 'dist'))), size = +arg('size', 512), ss = +arg('ss', 3), frames = +arg('frames', 0), aspect = +arg('aspect', 1), fit = +arg('fit', aspect), small = +arg('thumb', Math.round(size * 0.375)), only = arg('only'), family = arg('family');
  const all = load(), ids = Object.keys(all).filter((id) => (!only || only.split(',').includes(id)) && (!family || all[id].family === family) && (!process.argv.includes('--approved') || all[id].approved || all[id].family === 'fallback'));
  fs.mkdirSync(out, { recursive: true });
  const jobs = ids.flatMap((id) => (frames ? Array.from({ length: frames }, (_, i) => ({ id, t: (1 - Math.cos((Math.PI * i) / (frames - 1))) / 2, name: `${id}-f${String(i).padStart(2, '0')}` })) : [{ id, t: 0, name: `${id}-start` }, ...(all[id].still ? [] : [{ id, t: 1, name: `${id}-end` }]), { id, t: 'thumb', name: `${id}-thumb`, size: small }]));
  const what = arg('what', 'all'); if (what !== 'all') jobs.splice(0, jobs.length, ...jobs.filter((j) => (j.t === 'thumb') === (what === 'thumb')));
  if (process.argv.includes('--missing')) jobs.splice(0, jobs.length, ...jobs.filter((j) => !['.webp', '.png'].some((e) => fs.existsSync(path.join(out, j.name + e)))));
  const notes = {}; let next = 0, done = 0; const began = Date.now();
  await Promise.all(Array.from({ length: Math.min(jobs.length, +arg('threads', os.cpus().length)) }, () => new Promise((ok, no) => {
    const w = new Worker(fileURLToPath(import.meta.url), { workerData: { out, size, ss, aspect, fit } });
    const give = () => (next < jobs.length ? w.postMessage(jobs[next++]) : (w.terminate(), ok()));
    w.on('message', (m) => { if (m.notes.length) notes[m.name] = m.notes; done++; give(); }); w.on('error', no); give();
  })));
  fs.writeFileSync(path.join(out, 'manifest.json'), JSON.stringify(Object.fromEntries(ids.map((id) => [id, { name: all[id].name, poses: all[id].still ? ['start'] : ['start', 'end'], thumb: all[id].thumb ?? 'start', approved: !!all[id].approved, main: all[id].muscles.main, also: all[id].muscles.also ?? [] }])), null, 1));
  console.log(`\n${ids.length} exercises, ${jobs.length} pictures, ${Math.round((Date.now() - began) / 1000)} s`);
  for (const [k, v] of Object.entries(notes)) console.log(`  check ${k}: ${[...new Set(v)].join('; ')}`);
} else if (!isMainThread) {
  const all = load(); let sharp = null; try { sharp = (await import('sharp')).default; } catch { /* PNG then */ }
  parentPort.on('message', async ({ id, t, name, size = workerData.size, ss = workerData.ss }) => { const notes = []; try { const a = t === 'thumb' ? 1 : workerData.aspect; await save(draw(all[id], t, size, ss, { aspect: a, fit: t === 'thumb' ? 1 : workerData.fit }, (m) => notes.push(m)), size, path.join(workerData.out, name), sharp, Math.round(size * a)); } catch (e) { notes.push('FAILED ' + e.message); } parentPort.postMessage({ name, notes }); });
}
