/* ==========================================================================
   CODI VERMELL — ELS QUATRE INCIDENTS, per a la veu en off de cada nit
   --------------------------------------------------------------------------
   El servidor (`server/nit.js`, INCIDENTS) envia `incident: { titol, text }`
   a cada nit i és el que es LLEGEIX com a subtítol. Aquest fitxer en porta
   la mateixa llista —titol i text IDÈNTICS— més `veu`, una versió curta per
   a la veu en off: el text sencer es parla en 20 s i la cinemàtica en dura
   12 (l'auto-«segueix» del servidor). `bash video/veus-cine-nit.sh` en fa un
   MP3 per nit a `veu/cine-nit1.mp3`…

   Si el text del servidor canvia i no coincideix amb el d'aquí, la veu no
   sona (només els subtítols): una veu que diu una cosa diferent del que es
   llegeix és pitjor que cap veu. FITXER DE DADES PURES: sense `import`, que
   el guió de les veus el llegeix des de Node.
   ========================================================================== */

export const INCIDENTS = [
  {
    titol: 'L’accident de l’autopista',
    text: 'Un autobús escolar i tres cotxes s’han encadenat a la C-16, a mitja nit. Arriben ferits per tot arreu, amb talls i mossegades que no semblen d’accident. Algú diu que ha vist un home aixecar-se després d’un cop impossible. Calma: només cal atendre’ls.',
    veu: 'L’accident de l’autopista. Arriben ferits per tot arreu, amb mossegades que no semblen d’accident. Calma: només cal atendre’ls.',
  },
  {
    titol: 'Febre sense nom',
    text: 'Els ferits d’ahir no es recuperen. Tenen els ulls blancs, la pell freda i una febre que no baixa. Un auxiliar jura que ha sentit grunys al soterrani. A la ràdio parlen d’un brot a la ciutat. Alguns pacients no s’han d’abandonar al llit.',
    veu: 'Febre sense nom. Els ferits d’ahir no es recuperen. Tenen els ulls blancs, i un auxiliar jura que ha sentit grunys al soterrani.',
  },
  {
    titol: 'Quarantena trencada',
    text: 'La policia ha abandonat els controls. Els infectats ja no es queden al llit: es llevaran i caminaran pels passadissos. La ciutat crema. Si no els cureu a temps, es giraran contra vosaltres. Corre, atura’ls o amaga’t.',
    veu: 'Quarantena trencada. Els infectats ja no es queden al llit: caminen pels passadissos. Si no els cureu a temps, es giraran contra vosaltres.',
  },
  {
    titol: 'L’última nit',
    text: 'Han forçat les portes. Una cosa enorme, el pacient zero, camina pels passadissos i arrossega tota la ciutat darrere seu. Hi ha pistoles escampades per l’hospital i poques bales. Mateu-lo, o no veurem l’alba.',
    veu: 'L’última nit. Han forçat les portes. El pacient zero camina pels passadissos i arrossega tota la ciutat. Busqueu pistoles. Mateu-lo, o no veurem l’alba.',
  },
];
