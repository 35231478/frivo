/**
 * T5 (leva de campo 05/12) — DESVINCULAR equipamento da OS: as regras puras (as mesmas no aparelho e no servidor) e a
 * fila (a operação, a tela sem sinal, a recusa que não trava). Dados fictícios.
 */
import { describe, expect, it } from "vitest";
import {
  MOTIVO_TEXTO, MSG_PREVISTO, aplicarDesvincular, conflitoAoMover, desvincularSchema, destinosParaMover, msgSoResponsavel,
  nadaLancado, oQueExiste, podeDesvincular, textoContagem, textoOQueExiste,
} from "@/lib/tecnico/desvincular";
import { operacaoSchema } from "@/lib/tecnico/sync";
import { NAO_TRAVAM } from "@/lib/tecnico/offline/trava";
import { NAO_VALEM_RECUSADAS, estadoDaAtividade } from "@/lib/tecnico/offline/estado";
import type { EquipamentoTela, ExecucaoTela, OperacaoFila, RetratoAtividade } from "@/lib/tecnico/offline/tipos";

const vazio = { semResposta: [], semFoto: [], semObservacao: [], formulario: null };
const info = (id: string) => ({ id, titulo: `Split ${id}`, descricao: "Split", fabricante: "Marca", tag: null, numeroSerie: null, local: "Sala", unidade: "Matriz", ativo: true, tipo: null, garantiaAte: null });
const resp = (status: string | null = "OK") => ({ status, observacao: null, valor: null, unidade: null, audio: false, audioId: null });
const foto = (n: number) => ({ id: `f${n}`, clientId: null, itemId: null, momento: null, pendente: false });
function equip(id: string, extra: Partial<EquipamentoTela> = {}): EquipamentoTela {
  return { vinculoId: `v-${id}`, feito: false, observacao: null, equipamento: info(id), itens: [], respostas: {}, fotos: [], formulario: null, faltas: vazio, completo: false, ...extra } as unknown as EquipamentoTela;
}
const exec = (equipamentos: EquipamentoTela[], extra: Partial<ExecucaoTela> = {}) => ({
  atividade: { id: "a1", titulo: "Preventiva", status: "EM_ANDAMENTO", tipoOs: null }, bloqueada: false, equipamentos, materiais: [], fotosServico: [], ...extra,
}) as unknown as ExecucaoTela;
const emCampo = (porMim = true, colegas: string[] = []) => ({ emCampo: true, porMim, colegas });

describe("T5: a operação e o que existe", () => {
  it("a operação: mover exige o destino (e outro); desvincular e apagar, não", () => {
    expect(desvincularSchema.safeParse({ equipamentoId: "q1", modo: "desvincular" }).success).toBe(true);
    expect(desvincularSchema.safeParse({ equipamentoId: "q1", modo: "apagar" }).success).toBe(true);
    expect(desvincularSchema.safeParse({ equipamentoId: "q1", modo: "mover" }).success).toBe(false);
    expect(desvincularSchema.safeParse({ equipamentoId: "q1", modo: "mover", destinoId: "q1" }).success).toBe(false);
    expect(desvincularSchema.safeParse({ equipamentoId: "q1", modo: "apagar", destinoId: "q2" }).success).toBe(false);
    expect(desvincularSchema.safeParse({ equipamentoId: "q1", modo: "sumir" }).success).toBe(false);
    // Na fila do app, como as outras operações
    const op = { id: "11111111-1111-4111-8111-111111111111", tipo: "desvincularEquipamento", atividadeId: "a1", dados: { equipamentoId: "q1", modo: "mover", destinoId: "q2" } };
    expect(operacaoSchema.safeParse(op).success).toBe(true);
    expect(operacaoSchema.safeParse({ ...op, dados: { equipamentoId: "q1", modo: "mover" } }).success).toBe(false);
  });

  it("o que existe: \"7 fotos e 3 respostas neste equipamento\" (resposta vazia não conta; formulário e material contam)", () => {
    const e = equip("q1", {
      fotos: Array.from({ length: 7 }, (_, i) => foto(i)) as never,
      respostas: { i1: resp("OK"), i2: resp("ATENCAO"), i3: resp(null), i4: { ...resp(null), observacao: "Ruído" } } as never,
    });
    expect(oQueExiste(e)).toEqual({ fotos: 7, respostas: 3, materiais: 0, observacao: false });
    expect(textoOQueExiste(oQueExiste(e))).toBe("7 fotos e 3 respostas neste equipamento");
    const tudo = { fotos: 1, respostas: 1, materiais: 2, observacao: true };
    expect(textoOQueExiste(tudo)).toBe("1 foto, 1 resposta, 2 materiais e 1 observação neste equipamento");
    expect(textoContagem(tudo)).toBe("1 foto, 1 resposta, 2 materiais e 1 observação");
    const comForm = equip("q2", { formulario: { id: "fm", respostas: { c1: { resposta: "220 V", arquivoUrl: null }, c2: { resposta: " ", arquivoUrl: null } } } as never });
    expect(oQueExiste(comForm, [{ equipamentoId: "q2" }, { equipamentoId: "q9" }])).toEqual({ fotos: 0, respostas: 1, materiais: 1, observacao: false });
    expect(nadaLancado(oQueExiste(equip("q3")))).toBe(true);
    expect(nadaLancado(oQueExiste(equip("q3", { observacao: "Sem acesso" })))).toBe(false);
  });
});

describe("T5: quem pode (no aparelho)", () => {
  const x = exec([]);
  const ligado = { ligado: true, lider: false };
  it("vinculado em campo por ele: pode; o previsto, nunca pelo app (o motivo leva ao não atendido)", () => {
    expect(podeDesvincular(x, equip("q1", { desvinculo: emCampo() }), ligado)).toEqual({ pode: true, colegas: [], precisaResponsavel: false });
    expect(podeDesvincular(x, equip("q1", { desvinculo: { emCampo: false, porMim: false, colegas: [] } }), { ligado: true, lider: true })).toEqual({ pode: false, motivo: "previsto" });
    // Retrato antigo (sem o sinal): previsto, por segurança
    expect(podeDesvincular(x, equip("q1"), ligado)).toEqual({ pode: false, motivo: "previsto" });
    expect(MOTIVO_TEXTO.previsto).toBe(MSG_PREVISTO);
  });
  it("vinculado por outro: só o responsável; o vinculado agora no aparelho (ainda sem sinal) é dele", () => {
    expect(podeDesvincular(x, equip("q1", { desvinculo: emCampo(false) }), ligado)).toEqual({ pode: false, motivo: "outro" });
    expect(podeDesvincular(x, equip("q1", { desvinculo: emCampo(false) }), { ligado: true, lider: true })).toMatchObject({ pode: true });
    expect(podeDesvincular(x, equip("q1", { vinculoId: null, pendente: true } as never), ligado)).toMatchObject({ pode: true });
  });
  it("colega com fotos ou respostas: o aviso, e só o responsável confirma", () => {
    expect(podeDesvincular(x, equip("q1", { desvinculo: emCampo(true, ["Carlos"]) }), ligado)).toEqual({ pode: true, colegas: ["Carlos"], precisaResponsavel: true });
    expect(podeDesvincular(x, equip("q1", { desvinculo: emCampo(true, ["Carlos"]) }), { ligado: true, lider: true })).toEqual({ pode: true, colegas: ["Carlos"], precisaResponsavel: false });
    expect(msgSoResponsavel(["Carlos"])).toBe("Carlos lançou neste equipamento: só o responsável pela OS desvincula.");
    expect(msgSoResponsavel(["Carlos", "Ana"])).toBe("Carlos e Ana lançaram neste equipamento: só o responsável pela OS desvincula.");
  });
  it("a empresa desligou ou a OS está concluída: não", () => {
    expect(podeDesvincular(x, equip("q1", { desvinculo: emCampo() }), { ligado: false, lider: true })).toEqual({ pode: false, motivo: "desligado" });
    expect(podeDesvincular(exec([], { bloqueada: true }), equip("q1", { desvinculo: emCampo() }), ligado)).toEqual({ pode: false, motivo: "bloqueada" });
  });
});

describe("T5: mover e apagar na tela (sem sinal também)", () => {
  const origem = equip("q1", {
    feito: true, observacao: "Filtro sujo", desvinculo: emCampo(),
    respostas: { i1: resp("ATENCAO") } as never, fotos: [foto(1), foto(2)] as never,
  });
  const destino = equip("q2", { observacao: "Dreno ok", respostas: { i2: resp("OK") } as never, fotos: [foto(3)] as never });
  const outroMesmoItem = equip("q3", { respostas: { i1: resp("OK") } as never });
  const x = exec([origem, destino, outroMesmoItem], {
    materiais: [{ clientId: "m1", equipamentoId: "q1" }, { clientId: "m2", equipamentoId: null }] as never,
    fotosServico: [{ clientId: "s1", equipamentoId: "q1" }] as never,
  });

  it("os destinos: os outros da OS, com o conflito marcado (item respondido nos dois)", () => {
    expect(destinosParaMover(x, "q1").map((d) => [d.e.equipamento.id, d.conflito])).toEqual([["q2", false], ["q3", true]]);
    expect(conflitoAoMover(origem, destino)).toBe(false);
  });

  it("mover: respostas, fotos, observação, materiais e fotos do serviço vão juntos; a origem sai", () => {
    const y = aplicarDesvincular(x, { equipamentoId: "q1", modo: "mover", destinoId: "q2" });
    expect(y.equipamentos.map((e) => e.equipamento.id)).toEqual(["q2", "q3"]);
    const d = y.equipamentos[0];
    expect([d.feito, d.observacao, Object.keys(d.respostas).sort(), d.fotos.length]).toEqual([true, "Dreno ok\nFiltro sujo", ["i1", "i2"], 3]);
    expect(y.materiais!.map((m) => m.equipamentoId)).toEqual(["q2", null]);
    expect(y.fotosServico!.map((f) => f.equipamentoId)).toEqual(["q2"]);
    // Para quem não está na OS: a tela fica como está (o servidor recusa)
    expect(aplicarDesvincular(x, { equipamentoId: "q1", modo: "mover", destinoId: "q9" })).toBe(x);
  });

  it("apagar (e desvincular): sai da OS; o material fica, sem o equipamento", () => {
    const y = aplicarDesvincular(x, { equipamentoId: "q1", modo: "apagar" });
    expect(y.equipamentos.map((e) => e.equipamento.id)).toEqual(["q2", "q3"]);
    expect(y.materiais!.map((m) => m.equipamentoId)).toEqual([null, null]);
    expect(aplicarDesvincular(x, { equipamentoId: "q9", modo: "desvincular" })).toBe(x);
  });

  it("na fila: sai da tela na hora (sem sinal); recusado pelo servidor, volta — e não trava o resto da atividade", () => {
    const r = { execucao: x, equipamentosUnidade: [], checklistsPorTipo: {} } as unknown as RetratoAtividade;
    const opFila = (estado: string): OperacaoFila => ({ id: "o1", seq: 1, tipo: "desvincularEquipamento", atividadeId: "a1", criadoEm: "2026-12-05T12:00:00Z", estado, tentativas: 0, dados: { equipamentoId: "q2", modo: "desvincular" } }) as never;
    expect(estadoDaAtividade(r, [opFila("pendente")]).equipamentos.map((e) => e.equipamento.id)).toEqual(["q1", "q3"]);
    expect(estadoDaAtividade(r, [opFila("erro")]).equipamentos.map((e) => e.equipamento.id)).toEqual(["q1", "q2", "q3"]);
    expect(NAO_VALEM_RECUSADAS.has("desvincularEquipamento")).toBe(true);
    expect(NAO_TRAVAM.has("desvincularEquipamento")).toBe(true);
  });
});
