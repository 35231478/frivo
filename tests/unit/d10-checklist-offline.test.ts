/**
 * D10 — CHECKLIST POR TIPO DE OS SEM SINAL: o aparelho usa o conjunto que o servidor já escolheu para a atividade
 * (o retrato baixado traz, de cada tipo da unidade, os itens do modelo do tipo da OS). Com o estado REAL da fila
 * (lib/tecnico/offline/estado), sem rede:
 *  - o equipamento que o técnico vincula (ou cadastra) sem sinal entra com o checklist CURTO da corretiva;
 *  - "Tudo OK" sem sinal marca só esses itens; a medição não entra;
 *  - na preventiva (outro retrato), o mesmo tipo de equipamento vem com o checklist geral.
 */
import { describe, expect, it } from "vitest";
import { estadoDaAtividade } from "@/lib/tecnico/offline/estado";
import type { OperacaoFila, RetratoAtividade } from "@/lib/tecnico/offline/tipos";

const item = (id: string, texto: string, tipoResposta = "OK_ATENCAO_NA", extra: Record<string, unknown> = {}) =>
  ({ id, texto, tipoResposta, pedirFoto: false, pedirObservacao: false, ativo: true, ordem: 0, unidade: null, grandeza: null, valorMin: null, valorMax: null, ...extra });
const CURTO = [item("c1", "Defeito confirmado"), item("c2", "Teste após o reparo"), item("c3", "Temperatura de insuflamento", "MEDICAO", { unidade: "°C" })];
const GERAL = [item("g1", "Limpeza dos filtros"), item("g2", "Serpentina"), item("g3", "Dreno")];
const equip = (id: string) => ({ id, titulo: `Split ${id}`, descricao: "Split", fabricante: null, tag: null, numeroSerie: null, local: "Salão", unidade: "Loja", ativo: true, tipo: { id: "teHW", nome: "Split" }, garantiaAte: null });

const retrato = (checklist: typeof CURTO): RetratoAtividade => ({
  cartao: {} as never,
  execucao: {
    atividade: { id: "a1", titulo: "Visita", status: "EM_ANDAMENTO", tipoOs: { id: "toCorr", nome: "Corretiva", cor: "#f00" } },
    os: { id: "os1", numero: "OS-1", status: "EM_ANDAMENTO", clienteId: "c1", unidadeId: "un1" },
    bloqueada: false, adicionais: [], equipamentos: [],
    conclusao: { ok: false, semEquipamento: true, pendencias: [], atendidos: 0, naoAtendidos: 0, mensagem: null, dispensa: null },
  },
  equipamentosUnidade: [{ ...equip("eq1"), tipoEquipamentoId: "teHW", qr: null }],
  checklistsPorTipo: { teHW: checklist },
  cadastro: null, avisoCliente: null, geradoEm: new Date().toISOString(),
} as unknown as RetratoAtividade);
let seq = 0;
const op = (o: Record<string, unknown>): OperacaoFila => ({ id: `op${++seq}`, atividadeId: "a1", seq, criadoEm: new Date().toISOString(), estado: "pendente", tentativas: 0, ...o } as unknown as OperacaoFila);

describe("D10 sem sinal: o conjunto do modelo baixado com a atividade", () => {
  it("vinculado sem sinal: o equipamento entra com o checklist CURTO da corretiva; 'Tudo OK' marca só os itens OK/Atenção dele", () => {
    const x = estadoDaAtividade(retrato(CURTO), [op({ tipo: "vincular", equipamentoIds: ["eq1"] }), op({ tipo: "tudoOk", equipamentoId: "eq1" })]);
    const e = x.equipamentos.find((q) => q.equipamento.id === "eq1")!;
    expect(e.itens.map((i) => i.texto)).toEqual(["Defeito confirmado", "Teste após o reparo", "Temperatura de insuflamento"]);
    expect(Object.entries(e.respostas).filter(([, r]) => r.status === "OK").map(([id]) => id)).toEqual(["c1", "c2"]); // a medição não entra
    expect(e.respostas.g1).toBeUndefined();
  });

  it("na preventiva, o mesmo tipo de equipamento vem com o checklist geral", () => {
    const x = estadoDaAtividade(retrato(GERAL), [op({ tipo: "vincular", equipamentoIds: ["eq1"] })]);
    expect(x.equipamentos[0].itens.map((i) => i.texto)).toEqual(["Limpeza dos filtros", "Serpentina", "Dreno"]);
  });
});
