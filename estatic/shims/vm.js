// `vm.runInNewContext` mínim: executa el codi amb les claus del context com a variables.
module.exports = {
  runInNewContext(codi, ctx = {}) {
    // eslint-disable-next-line no-new-func
    return new Function(...Object.keys(ctx), codi)(...Object.values(ctx));
  },
};
