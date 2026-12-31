/**
 * 31/12 — a etiqueta QR lida é de um cadastro INATIVO (o cadastro estava em dobro). REGRAS PURAS do app: reconhecer a
 * leitura pelo retrato (também sem sinal), para onde a etiqueta pode ir, a pergunta com a etiqueta que o ativo já tem,
 * o que o aparelho mostra antes de sincronizar e para onde a leitura no Meu dia leva.
 */
import { describe, expect, it } from "vitest";
import { ativosParaEtiqueta, etiquetaAtual, etiquetaInativaDoQr, perguntaPassar } from "@/lib/tecnico/etiqueta-inativo";
import { equipamentoDoQr, estadoDaAtividade } from "@/lib/tecnico/offline/estado";
import { travaAtividade } from "@/lib/tecnico/offline/motor";
import { destinoDoQr } from "@/lib/tecnico/qr-campo";
import { acoesDaAlteracao } from "@/lib/equipamento/alteracoes-campo";
import type { OperacaoFila, RetratoAtividade } from "@/lib/tecnico/offline/tipos";

const info = (id: string, titulo: string, ambiente: string | null) => ({ id, titulo, descricao: titulo, fabricante: "Marca Fria", tag: null, numeroSerie: null, local: ambiente, unidade: "Matriz", ativo: true, tipo: null, ambiente });
const eq = (id: string, titulo: string, ambiente: string | null, codigo: string | null) => ({ ...info(id, titulo, ambiente), tipoEquipamentoId: null, qr: codigo ? { tokenPublico: `tok-${id}`, codigo } : null });
const INATIVO = { id: "velho", titulo: "Split Salão antigo", local: "Salão", ambiente: "Salão", qr: { tokenPublico: "tok-velho", codigo: "QR-90" } };
function retrato(status = "EM_ANDAMENTO", vinculados = ["novo"]): RetratoAtividade {
  return {
    cartao: {} as never,
    execucao: {
      atividade: { id: "a1", titulo: "Preventiva", status, tipoOs: null }, os: { id: "os1", numero: "OS-1", status: "ABERTA", clienteId: "c1", unidadeId: "un1" }, bloqueada: status === "CONCLUIDA", adicionais: [],
      equipamentos: vinculados.map((v) => ({ vinculoId: `v-${v}`, feito: false, observacao: null, equipamento: info(v, v, null), itens: [], respostas: {}, fotos: [], formulario: null, faltas: { semResposta: [], semFoto: [], semObservacao: [], formulario: null }, completo: false })),
      conclusao: { ok: false, semEquipamento: false, pendencias: [], atendidos: 0, naoAtendidos: 0, mensagem: null },
    },
    equipamentosUnidade: [eq("recepcao", "Split Recepção", "Recepção", null), eq("novo", "Split Salão", " salão ", "QR-10")],
    etiquetasInativas: [INATIVO], checklistsPorTipo: {}, geradoEm: "2026-12-31T12:00:00Z",
  } as unknown as RetratoAtividade;
}
const LINK = "https://app.exemplo.test/qr/tok-velho";
const passar = (para: string, estado = "pendente") => ({
  id: "op1", seq: 1, em: "2026-12-31T12:01:00Z", estado, tentativas: 0, tipo: "passarEtiquetaQr", atividadeId: "a1", dados: { valor: LINK, deEquipamentoId: "velho", paraEquipamentoId: para, etiquetaAtual: null },
}) as unknown as OperacaoFila;

describe("etiqueta de cadastro inativo: reconhecer e escolher", () => {
  it("reconhece pelo link, pelo token e pelo código; a de um ativo não é", () => {
    for (const v of [LINK, "tok-velho", "QR-90"]) expect(etiquetaInativaDoQr(retrato(), undefined, v)?.id).toBe("velho");
    expect(etiquetaInativaDoQr(retrato(), undefined, "QR-10")).toBeNull();
    expect(etiquetaInativaDoQr({ ...retrato(), etiquetasInativas: undefined }, undefined, LINK)).toBeNull(); // retrato antigo no aparelho
  });
  it("os ativos do local, os da mesma sala primeiro (o cadastro em dobro)", () => {
    expect(ativosParaEtiqueta(retrato(), INATIVO as never).map((e) => e.id)).toEqual(["novo", "recepcao"]);
  });
  it("se o ativo já tem etiqueta, a pergunta diz qual é antes de trocar", () => {
    const com = perguntaPassar(INATIVO, "Split Salão", "QR-10");
    expect(com.mensagem).toBe("Split Salão já tem a etiqueta QR-10. Ela sai do equipamento e entra a QR-90.");
    expect(com.confirmarTexto).toBe("Trocar etiqueta");
    expect(perguntaPassar(INATIVO, "Split Recepção", null).mensagem).toBe("A etiqueta QR-90 sai do cadastro inativo Split Salão antigo e passa para Split Recepção.");
  });
});

describe("sem sinal: o que o aparelho mostra depois da troca", () => {
  it("a mesma etiqueta já abre o equipamento novo, com o código novo; recusada, volta a ser do inativo", () => {
    const r = retrato(), x = estadoDaAtividade(r, [passar("novo")]);
    expect(equipamentoDoQr(r, LINK, x)?.id).toBe("novo");
    expect(etiquetaInativaDoQr(r, x.etiquetasPassadas, LINK)).toBeNull();
    expect(etiquetaAtual(r, x.etiquetasPassadas, "novo")?.codigo).toBe("QR-90");
    const y = estadoDaAtividade(r, [passar("novo", "erro")]);
    expect(etiquetaInativaDoQr(r, y.etiquetasPassadas, LINK)?.id).toBe("velho");
    expect(etiquetaAtual(r, y.etiquetasPassadas, "novo")?.codigo).toBe("QR-10");
  });
  it("a troca ou o aviso recusado não prende o serviço da visita", () => {
    expect(travaAtividade({ estado: "erro", tipo: "passarEtiquetaQr" })).toBe(false);
    expect(travaAtividade({ estado: "erro", tipo: "avisarEtiquetaInativa" })).toBe(false);
  });
});

describe("leitura no Meu dia", () => {
  const dia = (r: RetratoAtividade, passadas?: { de: string; para: string; codigo: string }[]) => [{ retrato: r, status: r.execucao.atividade.status, vinculados: ["novo"], passadas }];
  it("com OS aberta no local, abre a OS com a troca; já passada, o equipamento; concluída, a ficha", () => {
    expect(destinoDoQr(LINK, dia(retrato()))).toEqual({ tipo: "inativa", atividadeId: "a1", valor: LINK });
    expect(destinoDoQr(LINK, dia(retrato(), [{ de: "velho", para: "novo", codigo: "QR-90" }]))).toMatchObject({ tipo: "naAtividade", equipamentoId: "novo" });
    expect(destinoDoQr(LINK, dia(retrato("CONCLUIDA")))).toEqual({ tipo: "ficha", valor: LINK });
  });
});

it("no escritório o aviso só se confere: não há valor a voltar", () => {
  expect(acoesDaAlteracao({ campo: "etiquetaQr", origem: "QR_INATIVO", aplicada: false, situacao: "PENDENTE" } as never)).toEqual(["manter"]);
});
