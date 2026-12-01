/**
 * CODI VERMELL — Validació de les sortides dels agents.
 *
 * Implementa el subconjunt de JSON Schema draft-07 que fan servir els
 * contractes de `prompts/v1/formats/*.schema.json`: type, required,
 * additionalProperties, properties, additionalProperties com a esquema,
 * minProperties, enum, minLength, maxLength, minimum, maximum, minItems,
 * maxItems, items.
 *
 * Es fa a mà a propòsit: el projecte no té cap dependència de producció, i
 * així el dia de la demostració l'aplicació arrenca amb `node` i prou, sense
 * `npm install` ni accés a xarxa.
 *
 * Tota resposta d'un agent passa per aquí abans de tocar l'estat de partida.
 */

const fs = require('fs');
const path = require('path');

const DIR_FORMATS = path.join(__dirname, '..', 'prompts', 'v1', 'formats');
const cacheEsquemes = new Map();

function carregaEsquema(nom) {
  if (cacheEsquemes.has(nom)) return cacheEsquemes.get(nom);
  const fitxer = path.join(DIR_FORMATS, `${nom}.schema.json`);
  const esquema = JSON.parse(fs.readFileSync(fitxer, 'utf8'));
  cacheEsquemes.set(nom, esquema);
  return esquema;
}

function tipusDe(valor) {
  if (valor === null) return 'null';
  if (Array.isArray(valor)) return 'array';
  if (Number.isInteger(valor)) return 'integer';
  return typeof valor;
}

function compleixTipus(valor, tipus) {
  const llista = Array.isArray(tipus) ? tipus : [tipus];
  const real = tipusDe(valor);
  return llista.some((t) => {
    if (t === 'number') return real === 'number' || real === 'integer';
    if (t === 'integer') return real === 'integer';
    return real === t;
  });
}

/**
 * @returns {{ok: boolean, errors: string[]}}
 */
function validaContra(valor, esquema, cami = '$') {
  const errors = [];

  if (esquema.type && !compleixTipus(valor, esquema.type)) {
    errors.push(`${cami}: s'esperava ${JSON.stringify(esquema.type)} i és ${tipusDe(valor)}`);
    return { ok: false, errors };
  }

  if (esquema.enum && !esquema.enum.includes(valor)) {
    errors.push(`${cami}: "${valor}" no és cap de ${esquema.enum.join('|')}`);
  }

  if (typeof valor === 'string') {
    if (esquema.minLength != null && valor.length < esquema.minLength) {
      errors.push(`${cami}: ${valor.length} caràcters, mínim ${esquema.minLength}`);
    }
    if (esquema.maxLength != null && valor.length > esquema.maxLength) {
      errors.push(`${cami}: ${valor.length} caràcters, màxim ${esquema.maxLength}`);
    }
  }

  if (typeof valor === 'number') {
    if (esquema.minimum != null && valor < esquema.minimum) {
      errors.push(`${cami}: ${valor} < mínim ${esquema.minimum}`);
    }
    if (esquema.maximum != null && valor > esquema.maximum) {
      errors.push(`${cami}: ${valor} > màxim ${esquema.maximum}`);
    }
  }

  if (Array.isArray(valor)) {
    if (esquema.minItems != null && valor.length < esquema.minItems) {
      errors.push(`${cami}: ${valor.length} elements, mínim ${esquema.minItems}`);
    }
    if (esquema.maxItems != null && valor.length > esquema.maxItems) {
      errors.push(`${cami}: ${valor.length} elements, màxim ${esquema.maxItems}`);
    }
    if (esquema.items) {
      valor.forEach((v, i) => {
        errors.push(...validaContra(v, esquema.items, `${cami}[${i}]`).errors);
      });
    }
  }

  if (valor && typeof valor === 'object' && !Array.isArray(valor)) {
    const claus = Object.keys(valor);

    for (const req of esquema.required || []) {
      if (!(req in valor)) errors.push(`${cami}: falta la clau obligatòria "${req}"`);
    }

    if (esquema.minProperties != null && claus.length < esquema.minProperties) {
      errors.push(`${cami}: ${claus.length} claus, mínim ${esquema.minProperties}`);
    }

    const props = esquema.properties || {};
    for (const clau of claus) {
      if (props[clau]) {
        errors.push(...validaContra(valor[clau], props[clau], `${cami}.${clau}`).errors);
      } else if (esquema.additionalProperties === false) {
        errors.push(`${cami}: clau no permesa "${clau}"`);
      } else if (esquema.additionalProperties && typeof esquema.additionalProperties === 'object') {
        errors.push(
          ...validaContra(valor[clau], esquema.additionalProperties, `${cami}.${clau}`).errors,
        );
      }
    }
  }

  return { ok: errors.length === 0, errors };
}

/**
 * Extreu el primer objecte JSON equilibrat d'una resposta de model.
 * Tolera: tanques ```json, preàmbuls, text posterior, cometes tipogràfiques,
 * comes finals i blocs <think> de models raonadors.
 */
function extreuJSON(brut) {
  if (typeof brut !== 'string') return null;
  let text = brut.trim();

  text = text.replace(/<think>[\s\S]*?<\/think>/gi, '');
  text = text.replace(/<\|[^|]*\|>/g, '');
  const tanca = text.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (tanca) text = tanca[1];

  const inici = text.indexOf('{');
  if (inici === -1) return null;

  let prof = 0;
  let dinsCadena = false;
  let escapat = false;
  for (let i = inici; i < text.length; i++) {
    const c = text[i];
    if (dinsCadena) {
      if (escapat) escapat = false;
      else if (c === '\\') escapat = true;
      else if (c === '"') dinsCadena = false;
      continue;
    }
    if (c === '"') dinsCadena = true;
    else if (c === '{') prof++;
    else if (c === '}') {
      prof--;
      if (prof === 0) {
        const tros = text.slice(inici, i + 1);
        try {
          return JSON.parse(tros);
        } catch {
          try {
            return JSON.parse(tros.replace(/,\s*([}\]])/g, '$1'));
          } catch {
            return null;
          }
        }
      }
    }
  }
  return null;
}

/**
 * Validació completa: extreu, valida i retorna el diagnòstic.
 * @param {string} brut resposta crua del model
 * @param {string} nomEsquema nom del fitxer d'esquema sense extensió
 */
function valida(brut, nomEsquema) {
  const dades = extreuJSON(brut);
  if (!dades) {
    return { ok: false, dades: null, errors: ['no s’ha trobat cap objecte JSON a la resposta'] };
  }
  const esquema = carregaEsquema(nomEsquema);
  const { ok, errors } = validaContra(dades, esquema);
  return { ok, dades, errors };
}

/**
 * Retalla una sortida gairebé bona perquè passi: talla cadenes massa llargues
 * i elimina claus no permeses. S'aplica NOMÉS si la validació estricta falla
 * per motius cosmètics, i es registra com a reparació a la traça de la partida
 * (la quantitat de reparacions és una de les mètriques de les proves).
 */
function repara(dades, nomEsquema) {
  const esquema = carregaEsquema(nomEsquema);
  const reparacions = [];

  function rec(valor, esq, cami) {
    if (!esq) return valor;

    if (typeof valor === 'string' && esq.maxLength != null && valor.length > esq.maxLength) {
      reparacions.push(`${cami}: retallat de ${valor.length} a ${esq.maxLength}`);
      return valor.slice(0, esq.maxLength - 1).trimEnd() + '…';
    }
    if (typeof valor === 'number') {
      let v = valor;
      if (esq.minimum != null && v < esq.minimum) v = esq.minimum;
      if (esq.maximum != null && v > esq.maximum) v = esq.maximum;
      if (v !== valor) reparacions.push(`${cami}: acotat de ${valor} a ${v}`);
      return v;
    }
    if (Array.isArray(valor)) {
      let arr = valor.map((v, i) => rec(v, esq.items, `${cami}[${i}]`));
      if (esq.maxItems != null && arr.length > esq.maxItems) {
        reparacions.push(`${cami}: ${arr.length} elements retallats a ${esq.maxItems}`);
        arr = arr.slice(0, esq.maxItems);
      }
      return arr;
    }
    if (valor && typeof valor === 'object') {
      const props = esq.properties || {};
      const out = {};
      for (const [clau, v] of Object.entries(valor)) {
        if (props[clau]) out[clau] = rec(v, props[clau], `${cami}.${clau}`);
        else if (esq.additionalProperties === false) {
          reparacions.push(`${cami}: eliminada la clau no permesa "${clau}"`);
        } else if (esq.additionalProperties && typeof esq.additionalProperties === 'object') {
          out[clau] = rec(v, esq.additionalProperties, `${cami}.${clau}`);
        } else out[clau] = v;
      }
      return out;
    }
    return valor;
  }

  const reparat = rec(dades, esquema, '$');
  const { ok, errors } = validaContra(reparat, esquema);
  return { ok, dades: reparat, reparacions, errors };
}

module.exports = { valida, repara, extreuJSON, validaContra, carregaEsquema };
