/** Relógio parado num instante (RELOGIO_FIXO, ISO), para rodar um script de demonstração sempre com o mesmo "hoje" */
const fixo = new Date(process.env.RELOGIO_FIXO).getTime();
if (!Number.isNaN(fixo)) {
  const Real = Date;
  const inicio = Real.now();
  const agora = () => fixo + (Real.now() - inicio);
  globalThis.Date = class extends Real {
    constructor(...a) { if (a.length) super(...a); else super(agora()); }
    static now() { return agora(); }
  };
}
