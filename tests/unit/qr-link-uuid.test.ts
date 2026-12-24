/** 24/12: a etiqueta de outro sistema, já colada no aparelho (link que termina num UUID), abre o equipamento com esse token. Dados fictícios. */
import { describe, expect, it } from "vitest";
import { destinoDoQr, lerValorQr, qrConfere, tokenDoLink } from "@/lib/tecnico/qr-campo";
import { equipamentoDoQr, estadoDaAtividade } from "@/lib/tecnico/offline/estado";
import { ehQrFrivo } from "@/lib/tecnico/leitor-etiqueta";
import { identificar, pareceEtiqueta } from "@/lib/tecnico/camera-rapida";
import { urlQrDoVeiculo } from "@/lib/veiculos/qrcode";
import type { OperacaoFila, RetratoAtividade } from "@/lib/tecnico/offline/tipos";

const UUID = "0a1b2c3d-1111-4222-8333-444455556666", OUTRO = "0a1b2c3d-1111-4222-8333-000000000000";
const LINK = `https://etiquetas.exemplo.test/qrcode-publico/#/${UUID}`;
const info = (id: string) => ({ id, titulo: `Split ${id}`, descricao: "", fabricante: "", tag: null, numeroSerie: null, local: null, unidade: null, ativo: true, tipo: null });
const retrato = (vinculados: string[]) => ({
  cartao: {}, checklistsPorTipo: {}, geradoEm: "2026-11-12T12:00:00Z",
  execucao: {
    atividade: { id: "a1", titulo: "Preventiva", status: "EM_ANDAMENTO", tipoOs: null }, os: { id: "os1", numero: "OS-1", status: "ABERTA", clienteId: "c1", unidadeId: "un1" }, bloqueada: false, adicionais: [],
    equipamentos: vinculados.map((v) => ({ vinculoId: v, feito: false, observacao: null, equipamento: info(v), itens: [], respostas: {}, fotos: [], formulario: null, faltas: { semResposta: [], semFoto: [], semObservacao: [], formulario: null }, completo: false })),
    conclusao: { ok: false, semEquipamento: false, pendencias: [], atendidos: 0, naoAtendidos: 0, mensagem: null },
  },
  equipamentosUnidade: [{ ...info("eqA"), tipoEquipamentoId: null, qr: { tokenPublico: UUID, codigo: "QR-1" } }, { ...info("eqB"), tipoEquipamentoId: null, qr: { tokenPublico: "tok-b", codigo: "QR-2" } }],
}) as unknown as RetratoAtividade;

describe("link que termina num UUID: o UUID é o token", () => {
  it("em qualquer link, com barra no fim, espaços ou maiúsculas", () => {
    for (const v of [LINK, ` ${LINK}/ `, LINK.toUpperCase(), `http://outro.exemplo.test/e/${UUID}`, `outro.exemplo.test/${UUID}`, `https://outro.exemplo.test/ver?id=${UUID}`]) expect(lerValorQr(v).token, v).toBe(UUID);
    expect(lerValorQr(` ${LINK} `).codigo).toBe(LINK);
  });

  it("o que já valia segue igual: link /qr/, código digitado, token puro e QR do veículo", () => {
    expect(lerValorQr("https://app.exemplo.test/qr/AbC123?x=1").token).toBe("AbC123");
    expect(lerValorQr(`https://app.exemplo.test/qr/tok-1#/${UUID}`).token).toBe("tok-1");
    for (const v of ["QR-2026-0003", "2277", "tok-puro", UUID]) expect(lerValorQr(v)).toEqual({ token: v, codigo: v });
    const veiculo = urlQrDoVeiculo("https://app.exemplo.test", UUID);
    expect(tokenDoLink(veiculo)).toBeNull();
    expect(destinoDoQr(veiculo, [])).toEqual({ tipo: "veiculo", veiculoId: UUID });
  });

  it("UUID no meio do link, incompleto ou colado noutro texto não é token", () => {
    for (const v of [`https://x.test/${UUID}/fotos`, `https://x.test/${UUID.slice(0, -1)}`, `https://x.test/a${UUID}`, "https://x.test/manual", `SN${UUID}`]) expect(tokenDoLink(v), v).toBeNull();
  });
});

describe("no aparelho, sem sinal", () => {
  it("Meu dia: abre o equipamento dentro da OS, oferece incluir, ou segue para a ficha", () => {
    const dia = (v: string[]) => [{ retrato: retrato(v), status: "EM_ANDAMENTO", vinculados: v }];
    expect(destinoDoQr(LINK, dia(["eqA"]))).toMatchObject({ tipo: "naAtividade", atividadeId: "a1", equipamentoId: "eqA" });
    expect(destinoDoQr(LINK, dia([]))).toMatchObject({ tipo: "naUnidade", equipamentoId: "eqA" });
    expect(destinoDoQr(LINK.replace(UUID, OUTRO), dia(["eqA"]))).toMatchObject({ tipo: "ficha" });
    expect(qrConfere({ tokenPublico: UUID, codigo: "QR-1" }, LINK)).toBe(true);
  });

  it("dentro da OS e no cadastro: acha o equipamento da unidade; a leitura na fila já aparece vinculada", () => {
    expect(equipamentoDoQr(retrato([]), LINK)?.id).toBe("eqA");
    expect(equipamentoDoQr(retrato([]), LINK.replace(UUID, OUTRO))).toBeNull();
    const op = { seq: 1, id: "op1", tipo: "scan", atividadeId: "a1", valor: LINK, estado: "pendente", criadoEm: 1 } as unknown as OperacaoFila;
    expect(estadoDaAtividade(retrato([]), [op]).equipamentos.map((e) => [e.equipamento.id, e.feito])).toEqual([["eqA", true]]);
  });

  it("Ler etiqueta: a que o aparelho não conhece vai ao servidor, não vira nº de série", () => {
    expect(ehQrFrivo(LINK)).toBe(true);
    expect(ehQrFrivo("https://fabricante.exemplo.test/manual")).toBe(false);
    expect(ehQrFrivo(UUID)).toBe(false);
  });

  it("câmera rápida: a etiqueta fotografada identifica o equipamento", () => {
    expect(pareceEtiqueta(LINK)).toBe(true);
    const r = retrato([]), resolver = (v: string) => equipamentoDoQr(r, v)?.id ?? null;
    expect(identificar({ qrs: [LINK] }, resolver)).toEqual({ estado: "identificado", equipamentoId: "eqA" });
    const nova = LINK.replace(UUID, OUTRO);
    expect(identificar({ qrs: [nova] }, resolver)).toMatchObject({ motivo: "etiqueta-desconhecida", etiqueta: nova });
  });
});
