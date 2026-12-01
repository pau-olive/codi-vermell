const test = require('node:test');
const assert = require('node:assert');

test('qualitat: presets, validacio i avisos', async () => {
  const { Qualitat, PRESETS, ESQUEMA } = await import('../public/qualitat.js');
  assert.deepStrictEqual(Object.keys(PRESETS), ["baix", "mig", "alt", "ultra", "ultra+"]);
  for (const p of Object.values(PRESETS)) {
    assert.ok(p.grano === 0, 'cap preset porta gra per defecte');
    for (const k of Object.keys(ESQUEMA)) assert.ok(k in p, `falta ${k}`);
  }
  const vists = [];
  Qualitat.on((c, v) => vists.push([c, v]));
  assert.ok(Qualitat.preset('ultra'));
  assert.strictEqual(Qualitat.get('llums'), 8);
  assert.ok(Qualitat.preset('mitjana'));
  assert.strictEqual(Qualitat.get('fps'), 60);
  Qualitat.set({ escala: 99, ombres: 'cap', fps: 30 });
  assert.strictEqual(Qualitat.get("escala"), 2, 'acotat al maxim');
  assert.strictEqual(Qualitat.get('fps'), 30);
  assert.ok(Qualitat.personalitzat);
  assert.ok(vists.length >= 3);
  assert.strictEqual(Qualitat.preset('inventat'), false);
});

test("qualitat: els perfils d Ajustos coincideixen amb els presets i bajo/mig no activen postproces", async () => {
  const { PRESETS } = await import("../public/qualitat.js");
  const { PERFILS } = await import("../public/ajustos.js");
  for (const k of ["baix", "mig"]) {
    const p = PRESETS[k];
    assert.ok(!p.ao && !p.bloom && p.tonemapping === "cap" && p.dof === 0 && p.boiraVol === 0 && p.colorGrading === 0 && p.vinyeta === 0, k + " sense postproces");
    assert.ok(["cap", "msaa"].includes(p.antialias) && !p.contacte && p.ombraLlums === 0 && !p.ombraLlanterna, k + " sense extres");
  }
  const mapa = { baix: "baixa", mig: "mitjana", alt: "alta", ultra: "ultra", "ultra+": "ultramax" };
  for (const [n, a] of Object.entries(mapa)) {
    const q = PRESETS[n], f = PERFILS[a];
    assert.strictEqual(f.ssao, q.ao, n + " ao"); assert.strictEqual(f.bloom, q.bloom, n + " bloom");
    assert.strictEqual(f.antialias, q.antialias, n + " aa"); assert.strictEqual(f.tonemapping, q.tonemapping, n + " tm");
    assert.strictEqual(f.contacte, q.contacte, n + " contacte"); assert.strictEqual(Number(f.texturaMida), q.texturaMida, n + " tex");
    assert.strictEqual(Number(f.ombraMida), q.ombraMida, n + " ombra"); assert.strictEqual(f.escalaRender, q.escala, n + " escala");
  }
});
