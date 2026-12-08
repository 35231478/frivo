/**
 * Auditoria 05/12 (docs/auditoria-pontas-soltas-app-05-12.md), PR 2 — o que ATRAPALHA na execução, regras puras:
 *  - A15: o equipamento marcado como não atendido não é mais o "próximo" (o botão principal vai para o Concluir);
 *  - A17: equipamento tirado da OS pelo escritório com gravações deste aparelho por subir;
 *  - A23: concluída só no aparelho = legenda só leitura até o servidor dizer como a OS ficou;
 *  - A26: a faixa diz quem concluiu (outro técnico × este aparelho);
 *  - A27: os limites do servidor (fotos e medição) num lugar só, que o app confere antes da fila.
 */
import { describe, expect, it } from "vitest";
import { concluidaSoNoAparelho, equipamentosForaDaOs, estadoDaAtividade, naoAtendido, podeEditarLegenda, proximoEquipamento } from "@/lib/tecnico/offline/estado";
import { acaoPrincipalDaOs } from "@/lib/tecnico/acao-os";
import { faixaSomenteLeitura, origemDaConclusao } from "@/lib/tecnico/somente-leitura";
import { MAX_FOTOS_EQUIPAMENTO_ATIVIDADE, MSG_LIMITE_FOTOS_EQUIPAMENTO, VALOR_MAX_MEDICAO } from "@/lib/checklist/tipo";
import type { OperacaoFila, RetratoAtividade } from "@/lib/tecnico/offline/tipos";

const vazio = { semResposta: [], semFoto: [], semObservacao: [], formulario: null };
const ok = (id: string) => ({ id, texto: `Item ${id}`, tipoResposta: "OK_ATENCAO_NA", unidade: null, ordem: 1, pedirFoto: false, pedirObservacao: false, ativo: true, grandeza: null, valorMin: null, valorMax: null });
const equip = (id: string) => ({ id, titulo: `Split ${id}`, descricao: null, fabricante: null, tag: null, numeroSerie: null, local: null, unidade: null, ativo: true, tipo: { id: "te1", nome: "Split" }, garantiaAte: null });
const vinculo = (id: string, extra: Record<string, unknown> = {}) =>
  ({ vinculoId: `v-${id}`, feito: false, observacao: null, equipamento: equip(id), itens: [ok("i1")], respostas: {}, fotos: [], formulario: null, faltas: vazio, completo: false, ...extra });
function retrato(equipamentos: unknown[], status = "EM_ANDAMENTO", unidade = ["eqA", "eqB", "eqC"]): RetratoAtividade {
  return {
    cartao: { atividadeId: "aA" },
    execucao: {
      atividade: { id: "aA", titulo: "Preventiva", status, tipoOs: null }, os: { id: "osA", numero: "OS-1", status: "ABERTA", clienteId: "c1", unidadeId: "u1" },
      bloqueada: status === "CONCLUIDA", adicionais: [], avisos: {}, materiais: [], comentarios: [], fotosServico: [],
      equipamentos, conclusao: { ok: false, semEquipamento: false, pendencias: [], atendidos: 0, naoAtendidos: 0, mensagem: null, dispensa: null },
    },
    equipamentosUnidade: unidade.map((id) => ({ ...equip(id), tipoEquipamentoId: "te1", qr: null })), checklistsPorTipo: { te1: [ok("i1")] }, geradoEm: new Date().toISOString(),
  } as unknown as RetratoAtividade;
}
let seq = 0;
const naFila = (o: Record<string, unknown>, estado: OperacaoFila["estado"] = "pendente") =>
  ({ id: `op${++seq}`, seq, atividadeId: "aA", criadoEm: new Date().toISOString(), estado, tentativas: 0, ...o }) as unknown as OperacaoFila;

describe("A15: o não atendido sai do 'próximo'", () => {
  it("marcado como não atendido (com o motivo) não é mais 'a fazer': o próximo pula ele, e no fim o botão é Concluir", () => {
    const r = retrato([vinculo("eqA"), vinculo("eqB")]);
    const x = estadoDaAtividade(r, [naFila({ tipo: "equipamento", equipamentoId: "eqA", dados: { feito: false, observacao: "Casa de máquinas trancada" } })]);
    const eqA = x.equipamentos[0];
    expect(naoAtendido(eqA)).toBe(true);
    expect(eqA).toMatchObject({ feito: false, observacao: "Casa de máquinas trancada" }); // o motivo não o volta para "atendido"
    expect(proximoEquipamento(x, null)).toBe("eqB");
    // o outro também marcado: nada a fazer — o principal deixa de ser "Próximo equipamento"
    const y = estadoDaAtividade(r, [
      naFila({ tipo: "equipamento", equipamentoId: "eqA", dados: { feito: false, observacao: "Trancada" } }),
      naFila({ tipo: "equipamento", equipamentoId: "eqB", dados: { feito: false, observacao: "Cliente pediu para não mexer" } }),
    ]);
    expect(proximoEquipamento(y, null)).toBeNull();
    expect(acaoPrincipalDaOs({ previa: false, aCaminho: false, avisarCliente: false, aguardandoPedido: false, encerrada: false, naoConcluida: false, pausada: false, aConferir: 0, proximoEquipamento: proximoEquipamento(y, null), podeConcluir: y.conclusao.ok }).tipo).toBe("concluir");
  });

  it("o nunca tocado continua 'a fazer' (e o próximo); salvar a observação sozinha (sem 'não atendido') marca atendido, como sempre", () => {
    const r = retrato([vinculo("eqA"), vinculo("eqB")]);
    const x = estadoDaAtividade(r, []);
    expect(naoAtendido(x.equipamentos[0])).toBe(false);
    expect(proximoEquipamento(x, null)).toBe("eqA");
    const y = estadoDaAtividade(r, [naFila({ tipo: "equipamento", equipamentoId: "eqA", dados: { observacao: "Filtro trocado" } })]);
    expect(y.equipamentos[0].feito).toBe(true);
  });
});

describe("A17: equipamento que saiu da OS", () => {
  it("as gravações dele por subir aparecem (com o nome da unidade); as já enviadas e as dos que estão na OS, não", () => {
    const r = retrato([vinculo("eqA")]); // o escritório tirou o eqB
    const fila = [
      naFila({ tipo: "resposta", equipamentoId: "eqB", itemId: "i1", dados: { status: "OK" } }),
      naFila({ tipo: "foto", equipamentoId: "eqB", dados: { dataUrl: "data:,", clientId: "cliente-foto-1" } }, "erro"),
      naFila({ tipo: "resposta", equipamentoId: "eqB", itemId: "i1", dados: { status: "OK" } }, "enviada"),
      naFila({ tipo: "resposta", equipamentoId: "eqA", itemId: "i1", dados: { status: "OK" } }),
      naFila({ tipo: "resposta", equipamentoId: "eqZ", itemId: "i1", dados: { status: "OK" }, atividadeId: "outra" }),
    ];
    const x = estadoDaAtividade(r, fila);
    expect(equipamentosForaDaOs(r, x, fila)).toEqual([{ equipamentoId: "eqB", titulo: "Split eqB", gravacoes: 2 }]);
  });

  it("vinculado no aparelho (ainda na fila) está na OS: não é 'fora'", () => {
    const r = retrato([vinculo("eqA")]);
    const fila = [naFila({ tipo: "vincular", equipamentoIds: ["eqC"] }), naFila({ tipo: "resposta", equipamentoId: "eqC", itemId: "i1", dados: { status: "OK" } })];
    expect(equipamentosForaDaOs(r, estadoDaAtividade(r, fila), fila)).toEqual([]);
  });
});

describe("A23: legenda depois de concluir sem sinal", () => {
  it("concluída só no aparelho: legenda só leitura; o servidor já concluiu e a OS segue aberta: a legenda volta", () => {
    const r = retrato([vinculo("eqA")]);
    const x = estadoDaAtividade(r, [naFila({ tipo: "concluir", dados: {} })]);
    expect(concluidaSoNoAparelho(r, x)).toBe(true);
    expect(podeEditarLegenda(r, x)).toBe(false);
    expect(podeEditarLegenda(r, estadoDaAtividade(r, []))).toBe(true);
    const rConcluida = retrato([vinculo("eqA")], "CONCLUIDA");
    expect(podeEditarLegenda(rConcluida, estadoDaAtividade(rConcluida, []))).toBe(true); // D4: enquanto a OS não fecha
    const rOsFechada = retrato([vinculo("eqA")], "CONCLUIDA");
    (rOsFechada.execucao.os as { status: string }).status = "CONCLUIDA";
    expect(podeEditarLegenda(rOsFechada, estadoDaAtividade(rOsFechada, []))).toBe(false);
  });
});

describe("A26: a faixa diz quem concluiu", () => {
  it("concluída neste aparelho: 'no aparelho (a enviar)'; por outro técnico com o que era daqui recusado: o motivo real", () => {
    const daqui = origemDaConclusao([naFila({ tipo: "concluir", dados: {} }), naFila({ tipo: "aceite", dados: {} })], "aA");
    // g2-19: "celular" no lugar de "aparelho"
    expect(faixaSomenteLeitura("CONCLUIDA", 2, daqui)).toEqual({ texto: "Atividade concluída no celular (a enviar). Só leitura.", tom: "ok" });
    const deOutro = origemDaConclusao([naFila({ tipo: "resposta", dados: {} }, "erro"), naFila({ tipo: "foto", dados: {} }, "erro"), naFila({ tipo: "foto", atividadeId: "aX", dados: {} }, "erro")], "aA");
    expect(deOutro).toEqual({ concluiuAqui: false, recusadas: 2 });
    const f = faixaSomenteLeitura("CONCLUIDA", 2, deOutro);
    expect(f.tom).toBe("atencao");
    expect(f.texto).toBe("Atividade concluída por outro técnico ou pelo escritório. 2 gravações deste celular não entraram: veja em Perfil › Sincronização.");
    expect(f.texto).not.toContain("no celular (a enviar)");
    // ainda subindo (nada recusado ainda): não diz que foi este aparelho que concluiu
    expect(faixaSomenteLeitura("CONCLUIDA", 1, origemDaConclusao([naFila({ tipo: "resposta", dados: {} })], "aA")).texto).toBe("Atividade concluída. Só leitura. 1 gravação deste celular a enviar.");
    expect(faixaSomenteLeitura("CONCLUIDA", 0, origemDaConclusao([], "aA")).texto).toBe("Atividade concluída. Só leitura.");
    // sem a origem (quem chama sem fila): como antes
    expect(faixaSomenteLeitura("CONCLUIDA", 1).texto).toBe("Atividade concluída no celular (a enviar). Só leitura.");
  });
});

describe("A27: limites do servidor num lugar só", () => {
  it("o app e o servidor usam os mesmos números", async () => {
    const acoes = await import("@/lib/execucao/acoes");
    expect(acoes.MAX_FOTOS_EQUIPAMENTO).toBe(MAX_FOTOS_EQUIPAMENTO_ATIVIDADE);
    expect(MAX_FOTOS_EQUIPAMENTO_ATIVIDADE).toBe(40);
    expect(VALOR_MAX_MEDICAO).toBe(999_999_999);
    expect(MSG_LIMITE_FOTOS_EQUIPAMENTO).toBe("Limite de 40 fotos por equipamento nesta atividade.");
  });
});
