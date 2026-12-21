// ROBÔ DE VARREDURA — relógio simulado do servidor (só a suíte de rotinas: tests/robo/rotinas.mjs).
// Carregado com --require antes do Next, quando ROBO_RELOGIO traz um instante (ISO, ex.: 2027-01-01T02:30:00Z): o
// `Date` do processo passa a começar nesse instante e anda junto com o relógio de verdade. O que sai do banco com o
// relógio do Postgres (now() no SQL) não muda; o que o código calcula em JavaScript (hoje, competência, vencido) muda.
"use strict";

const alvo = process.env.ROBO_RELOGIO ? Date.parse(process.env.ROBO_RELOGIO) : NaN;
if (Number.isFinite(alvo)) {
  const DataReal = Date;
  const deslocamento = alvo - DataReal.now();
  class DataSimulada extends DataReal {
    constructor(...args) {
      if (args.length === 0) super(DataReal.now() + deslocamento);
      else super(...args);
    }
    static now() { return DataReal.now() + deslocamento; }
    // a data criada por dentro do Node (fs.Stats, primordials) é do Date de verdade e continua sendo "uma Date"
    static [Symbol.hasInstance](x) { return x instanceof DataReal; }
  }
  // `Date()` chamado sem `new` devolve o texto da data: também simulado
  // UTC e parse como propriedades próprias: no servidor do Next a herança estática da classe não chegava (Date.UTC
  // "is not a function" no faturar-contratos)
  for (const k of ["UTC", "parse"]) Object.defineProperty(DataSimulada, k, { value: DataReal[k], writable: true, configurable: true });
  const DataFuncao = new Proxy(DataSimulada, {
    apply: () => new DataSimulada().toString(),
    get: (alvo, k, recebedor) => (k in alvo ? Reflect.get(alvo, k, recebedor) : DataReal[k]),
  });
  globalThis.Date = DataFuncao;
}
