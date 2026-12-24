/**
 * App do técnico — a SITUAÇÃO e O QUE PRECISA do equipamento (ponta solta do R4): regras puras.
 *  - um vocabulário só: no app, as palavras do relatório e do escritório (Normal / Atenção / Parado);
 *  - a sugestão pelo checklist é a MESMA regra do relatório (algum Atenção / medição fora = Atenção; senão,
 *    Normal; "Parado" nunca é sugerido);
 *  - a gravação na fila (schema), aplicada na tela na hora, pela regra de quem prevalece (o escritório corrigiu depois
 *    do que o técnico via: fica a do escritório);
 *  - recusada, não trava a atividade nem vale na tela.
 */
import { describe, expect, it } from "vitest";
import {
  MAX_NECESSIDADE, MSG_ESCRITORIO_CORRIGIU, dadosDaSituacao, decidirSituacao, proximaSituacao, situacaoEquipamentoSchema,
  situacaoNaTela, situacaoSugerida, trocaComDefeito,
} from "@/lib/tecnico/situacao-equipamento";
import { ROTULO_SITUACAO } from "@/lib/relatorio-os/situacao";
import { resumoDoAparelho } from "@/lib/tecnico/conclusao-os";
import { operacaoSchema } from "@/lib/tecnico/sync";
import { NAO_TRAVAM, esperaRecusada } from "@/lib/tecnico/offline/trava";
import { travaAtividade } from "@/lib/tecnico/offline/motor";
import { NAO_VALEM_RECUSADAS, estadoDaAtividade } from "@/lib/tecnico/offline/estado";
import type { EquipamentoTela, OperacaoFila, RetratoAtividade } from "@/lib/tecnico/offline/tipos";

const item = (id: string, texto: string, extra: Record<string, unknown> = {}) => ({
  id, texto, tipoResposta: "OK_ATENCAO_NA", unidade: null, ordem: 1, pedirFoto: false, pedirObservacao: false, ativo: true, grandeza: null, valorMin: null, valorMax: null, ...extra,
});
const resp = (status: string | null, extra: Record<string, unknown> = {}) => ({ status, observacao: null, valor: null, unidade: null, audio: false, audioId: null, ...extra });
const vazio = { semResposta: [], semFoto: [], semObservacao: [], formulario: null };
function equip(id: string, respostas: Record<string, unknown>, extra: Partial<EquipamentoTela> = {}): EquipamentoTela {
  return {
    vinculoId: `v-${id}`, feito: true, observacao: null,
    equipamento: { id, titulo: `Split ${id}`, descricao: "Split Hi-Wall", fabricante: "Marca Demo", tag: null, numeroSerie: null, local: "Sala 1", unidade: "Matriz", ativo: true, tipo: { id: "te1", nome: "Split" } },
    itens: [item("iFiltro", "Limpeza dos filtros"), item("iDreno", "Dreno e bandeja"), item("iTemp", "Temperatura de insuflamento", { tipoResposta: "MEDICAO", unidade: "°C", valorMin: 8, valorMax: 16 })] as never,
    respostas: respostas as never, fotos: [], formulario: null, faltas: vazio, completo: true, ...extra,
  };
}

describe("a sugestão pelo checklist: a mesma regra do relatório", () => {
  it("algum item em Atenção = Atenção; medição fora do esperado também; tudo OK = Normal; Parado nunca", () => {
    expect(situacaoSugerida(equip("q1", { iFiltro: resp("OK"), iDreno: resp("OK") }))).toBe("FUNCIONANDO");
    expect(situacaoSugerida(equip("q1", { iFiltro: resp("OK"), iDreno: resp("ATENCAO", { observacao: "bandeja com lodo" }) }))).toBe("COM_RESTRICAO");
    expect(situacaoSugerida(equip("q1", { iFiltro: resp("OK"), iTemp: resp(null, { valor: 25, unidade: "°C" }) }))).toBe("COM_RESTRICAO");
    expect(situacaoSugerida(equip("q1", { iTemp: resp(null, { valor: 12, unidade: "°C" }) }))).toBe("FUNCIONANDO");
    // nada respondido ainda: o que o relatório mostraria sem escolha (Normal)
    expect(situacaoSugerida(equip("q1", {}))).toBe("FUNCIONANDO");
  });

  it("um jeito só: sem escolha, o resumo do relatório montado no aparelho sai com a situação da sugestão", () => {
    const casos = [
      equip("q1", { iFiltro: resp("OK"), iDreno: resp("OK") }),
      equip("q2", { iDreno: resp("ATENCAO", { observacao: "bandeja com lodo" }) }),
      equip("q3", { iTemp: resp(null, { valor: 30, unidade: "°C" }) }),
    ];
    const resumo = resumoDoAparelho({ equipamentos: casos });
    for (const e of casos) expect(resumo.linhas.find((l) => l.id === e.equipamento.id)!.situacao).toBe(situacaoSugerida(e));
    // escolhida pelo técnico: o resumo usa a escolhida
    const parado = equip("q4", { iFiltro: resp("OK") }, { situacao: "PARADO", necessidade: "troca do compressor" });
    const linha = resumoDoAparelho({ equipamentos: [parado] }).linhas[0];
    expect([linha.situacao, linha.precisa]).toEqual(["PARADO", "troca do compressor"]);
  });

  it("na tela: sem escolha, a sugestão aparece marcada como sugestão; escolhida, vale a escolhida", () => {
    const e = equip("q1", { iDreno: resp("ATENCAO") });
    expect(situacaoNaTela(e)).toEqual({ escolhida: null, sugerida: "COM_RESTRICAO", marcada: "COM_RESTRICAO", sugestao: true });
    expect(situacaoNaTela({ ...e, situacao: "FUNCIONANDO" })).toEqual({ escolhida: "FUNCIONANDO", sugerida: "COM_RESTRICAO", marcada: "FUNCIONANDO", sugestao: false });
    // valor antigo/errado no retrato = não informada
    expect(situacaoNaTela({ ...e, situacao: "QUEBRADO" as never }).sugestao).toBe(true);
  });

  it("um vocabulário só: o app usa os nomes do relatório e do escritório (Normal / Atenção / Parado); o valor gravado não muda", async () => {
    expect(ROTULO_SITUACAO).toEqual({ FUNCIONANDO: "Normal", COM_RESTRICAO: "Atenção", PARADO: "Parado" });
    // o módulo do app não tem nome próprio para a situação (um jeito só)
    const app = await import("@/lib/tecnico/situacao-equipamento");
    expect(Object.keys(app).filter((k) => k.startsWith("ROTULO"))).toEqual([]);
    expect(situacaoEquipamentoSchema.safeParse({ situacao: "COM_RESTRICAO", antes: { situacao: null, necessidade: null } }).success).toBe(true);
    expect(situacaoEquipamentoSchema.safeParse({ situacao: "Atenção", antes: { situacao: null, necessidade: null } }).success).toBe(false);
  });

  it("tocar escolhe; tocar na escolhida desmarca (volta à sugestão)", () => {
    expect(proximaSituacao(null, "PARADO")).toBe("PARADO");
    expect(proximaSituacao("PARADO", "FUNCIONANDO")).toBe("FUNCIONANDO");
    expect(proximaSituacao("PARADO", "PARADO")).toBeNull();
  });
});

describe("a gravação na fila", () => {
  const ID = "6f1c2b3a-4d5e-4f60-8a7b-9c0d1e2f3a4b";
  it("o schema: a situação e/ou o que precisa, com o que o técnico via; nada para gravar ou valor inválido é recusado", () => {
    expect(situacaoEquipamentoSchema.safeParse({ situacao: "PARADO", antes: { situacao: null, necessidade: null } }).success).toBe(true);
    expect(situacaoEquipamentoSchema.safeParse({ situacao: null, antes: { situacao: "PARADO", necessidade: null } }).success).toBe(true);
    expect(situacaoEquipamentoSchema.safeParse({ necessidade: "troca do capacitor", antes: { situacao: null, necessidade: null } }).success).toBe(true);
    expect(situacaoEquipamentoSchema.safeParse({ antes: { situacao: null, necessidade: null } }).error?.issues[0].message).toBe("Nada para gravar.");
    expect(situacaoEquipamentoSchema.safeParse({ situacao: "QUEBRADO", antes: { situacao: null, necessidade: null } }).success).toBe(false);
    expect(situacaoEquipamentoSchema.safeParse({ situacao: "PARADO" }).success).toBe(false); // sem o "antes"
    expect(situacaoEquipamentoSchema.safeParse({ necessidade: "x".repeat(MAX_NECESSIDADE + 1), antes: { situacao: null, necessidade: null } }).success).toBe(false);
    expect(situacaoEquipamentoSchema.safeParse({ situacao: "PARADO", antes: { situacao: null, necessidade: null }, feito: true }).success).toBe(false);
  });

  it("é uma operação da fila do equipamento (com o equipamento, como a observação)", () => {
    const op = { id: ID, tipo: "situacaoEquipamento", atividadeId: "a1", equipamentoId: "q1", dados: { situacao: "COM_RESTRICAO", antes: { situacao: null, necessidade: null } } };
    expect(operacaoSchema.safeParse(op).success).toBe(true);
    const { equipamentoId: _e, ...semEquip } = op;
    expect(operacaoSchema.safeParse(semEquip).success).toBe(false);
  });

  it("dadosDaSituacao leva o que a tela mostrava (o `antes`) e corta o texto no limite", () => {
    const e = { situacao: "COM_RESTRICAO" as const, necessidade: "  limpar dreno " };
    expect(dadosDaSituacao(e, { situacao: "PARADO" })).toEqual({ situacao: "PARADO", antes: { situacao: "COM_RESTRICAO", necessidade: "limpar dreno" } });
    expect(dadosDaSituacao({}, { necessidade: ` ${"a".repeat(400)}` }).necessidade).toHaveLength(MAX_NECESSIDADE);
  });
});

describe("quem prevalece: o que o técnico via × o que está gravado", () => {
  const antes = { situacao: null, necessidade: null };
  it("grava quando o valor ainda é o que o técnico via", () => {
    expect(decidirSituacao({ situacao: null, necessidade: null }, { situacao: "PARADO", antes })).toEqual({ grava: { situacao: "PARADO" }, mantidos: [] });
    expect(decidirSituacao({ situacao: "PARADO", necessidade: " " }, { necessidade: " troca ", antes: { situacao: "PARADO", necessidade: null } }))
      .toEqual({ grava: { necessidade: "troca" }, mantidos: [] });
    // desmarcar e apagar o texto também gravam (null)
    expect(decidirSituacao({ situacao: "PARADO", necessidade: "troca" }, { situacao: null, necessidade: "", antes: { situacao: "PARADO", necessidade: "troca" } }))
      .toEqual({ grava: { situacao: null, necessidade: null }, mantidos: [] });
  });
  it("o escritório corrigiu depois: o campo fica como o escritório deixou (os outros gravam)", () => {
    expect(decidirSituacao({ situacao: "COM_RESTRICAO", necessidade: null }, { situacao: "PARADO", necessidade: "troca", antes }))
      .toEqual({ grava: { necessidade: "troca" }, mantidos: ["situacao"] });
  });
  it("o mesmo valor que já está lá não muda nada (nem conta como conflito)", () => {
    expect(decidirSituacao({ situacao: "PARADO", necessidade: null }, { situacao: "PARADO", antes })).toEqual({ grava: {}, mantidos: [] });
  });
  it("o aviso ao técnico quando vale a do escritório", () => {
    expect(MSG_ESCRITORIO_CORRIGIU).toBe("A situação deste equipamento foi corrigida pelo escritório: vale a do escritório.");
  });
});

describe("no aparelho: aplicada na tela na hora (sem sinal), pela mesma regra", () => {
  const retrato = (situacao: EquipamentoTela["situacao"] = undefined): RetratoAtividade => ({
    cartao: {} as never, equipamentosUnidade: [], checklistsPorTipo: {}, geradoEm: "2026-12-06T12:00:00.000Z",
    execucao: {
      atividade: { id: "a1", titulo: "Preventiva", status: "EM_ANDAMENTO", tipoOs: null }, os: { id: "o1", numero: "OS-1", status: "ABERTA", clienteId: "c1", unidadeId: null },
      bloqueada: false, adicionais: [], conclusao: { ok: true, semEquipamento: false, pendencias: [], atendidos: 1, naoAtendidos: 0, mensagem: null, dispensa: null } as never,
      equipamentos: [equip("q1", { iDreno: resp("ATENCAO") }, { feito: false, completo: false, ...(situacao && { situacao }) })],
    },
  });
  let seq = 0;
  const opSit = (dados: Record<string, unknown>, estado: OperacaoFila["estado"] = "pendente"): OperacaoFila =>
    ({ id: `op${++seq}`, seq, tipo: "situacaoEquipamento", atividadeId: "a1", equipamentoId: "q1", dados, criadoEm: "2026-12-06T12:01:00.000Z", estado, tentativas: 0 }) as never;
  const q1 = (r: RetratoAtividade, fila: OperacaoFila[]) => estadoDaAtividade(r, fila).equipamentos[0];

  it("a escolha vale já; escolhas seguidas valem em ordem; não marca o equipamento como atendido", () => {
    const fila = [opSit({ situacao: "PARADO", antes: { situacao: null, necessidade: null } }), opSit({ necessidade: "troca do compressor", antes: { situacao: "PARADO", necessidade: null } })];
    const e = q1(retrato(), fila);
    expect([e.situacao, e.necessidade, e.feito]).toEqual(["PARADO", "troca do compressor", false]);
    const e2 = q1(retrato(), [...fila, opSit({ situacao: null, antes: { situacao: "PARADO", necessidade: "troca do compressor" } })]);
    expect([e2.situacao, e2.necessidade]).toEqual([null, "troca do compressor"]);
    expect(situacaoNaTela(e2)).toMatchObject({ sugestao: true, marcada: "COM_RESTRICAO" });
  });

  it("o retrato novo trouxe a correção do escritório: a escolha antiga da fila não passa por cima", () => {
    const e = q1(retrato("FUNCIONANDO"), [opSit({ situacao: "PARADO", antes: { situacao: null, necessidade: null } })]);
    expect(e.situacao).toBe("FUNCIONANDO");
  });

  it("recusada pelo servidor: não vale na tela e não trava a atividade (nem a foto, a resposta e o concluir)", () => {
    expect(NAO_VALEM_RECUSADAS.has("situacaoEquipamento")).toBe(true);
    expect(NAO_TRAVAM.has("situacaoEquipamento")).toBe(true);
    expect(travaAtividade({ estado: "erro", tipo: "situacaoEquipamento" })).toBe(false);
    const e = q1(retrato(), [opSit({ situacao: "PARADO", antes: { situacao: null, necessidade: null } }, "erro")]);
    expect(e.situacao ?? null).toBeNull();
    // ela própria espera uma recusa anterior da atividade (como a observação): não sobe por cima de uma resposta recusada
    expect(esperaRecusada("situacaoEquipamento")).toBe(true);
  });
});

describe("o defeito resolvido na visita (corretiva, 24/12)", () => {
  const e = (x: Partial<EquipamentoTela>) => equip("q1", { iFiltro: resp("OK") }, x);
  it("de Parado para Normal: o defeito passa para a observação como resolvido e deixa de ser o que o equipamento precisa", () => {
    expect(trocaComDefeito(e({ situacao: "PARADO", necessidade: "compressor em curto" }), "FUNCIONANDO")).toEqual({ necessidade: null, observacao: "Resolvido: compressor em curto" });
    // a observação já escrita continua, embaixo
    expect(trocaComDefeito(e({ situacao: "COM_RESTRICAO", necessidade: "dreno entupido", observacao: "Cliente avisado" }), "FUNCIONANDO")!.observacao).toBe("Resolvido: dreno entupido\nCliente avisado");
    // a caixa única era a própria observação (P-10)
    expect(trocaComDefeito(e({ situacao: "PARADO", observacao: "fusível queimado" }), "FUNCIONANDO")).toEqual({ necessidade: null, observacao: "Resolvido: fusível queimado" });
  });
  it("toque errado: voltar para Parado devolve o texto; sem defeito escrito, só a situação muda", () => {
    expect(trocaComDefeito(e({ situacao: "FUNCIONANDO", observacao: "Resolvido: dreno entupido\nCliente avisado" }), "PARADO")).toEqual({ necessidade: "dreno entupido", observacao: "Cliente avisado" });
    expect(trocaComDefeito(e({ situacao: "FUNCIONANDO", observacao: "Cliente avisado" }), "PARADO")).toBeNull();
    expect(trocaComDefeito(e({ situacao: "PARADO" }), "FUNCIONANDO")).toBeNull();
    expect(trocaComDefeito(e({ necessidade: "do escritório" }), "FUNCIONANDO")).toBeNull();
  });
  it("a gravação leva os dois juntos: ou valem os dois, ou o escritório já corrigiu", () => {
    const d = dadosDaSituacao(e({ situacao: "PARADO", necessidade: "compressor em curto" }), { situacao: "FUNCIONANDO", necessidade: null });
    expect(situacaoEquipamentoSchema.parse(d)).toEqual({ situacao: "FUNCIONANDO", necessidade: null, antes: { situacao: "PARADO", necessidade: "compressor em curto" } });
  });
});
