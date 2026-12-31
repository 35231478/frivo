// @vitest-environment happy-dom
/**
 * Equipe da preventiva do contrato (30/12): a regra de quem vale (item, plano, contrato) e as telas num DOM de verdade.
 * O plano em branco mostra "Do contrato: Equipe X" sem copiar o valor; a Nova OS e o aceite da solicitação já vêm com a
 * equipe e o veículo dela, e a escolha da pessoa fica. O banco está em contrato-equipe-preventiva-pg.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, createElement, useState } from "react";
import { createRoot, type Root } from "react-dom/client";
import { contratoNoTipo, executorDoItem } from "@/lib/pmoc-executor";
import { nomeDaEquipePreventiva } from "@/lib/contratos/equipe-preventiva";
import { LinhaDoContrato, useEquipeDoContrato } from "@/components/os/equipe-do-contrato";
import { VALOR_EXECUCAO_VAZIO, type OpcoesExecucao, type ValorExecucao } from "@/components/os/seletor-execucao";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;

describe("quem executa: o item, depois o plano, depois o contrato", () => {
  const plano = { tecnicoPadraoId: null, equipePadraoId: "eqPlano" }, contrato = { equipePreventivaId: "eqContrato", tecnicoPreventivaId: null };
  it("cada camada só vale com a de cima em branco", () => {
    expect(executorDoItem({ tecnicoId: "tItem" }, plano, contrato)).toEqual({ tecnicoId: "tItem", equipeId: null, origem: "ITEM" });
    expect(executorDoItem({}, plano, contrato)).toEqual({ tecnicoId: null, equipeId: "eqPlano", origem: "PLANO" });
    expect(executorDoItem({}, {}, contrato)).toEqual({ tecnicoId: null, equipeId: "eqContrato", origem: "CONTRATO" });
    expect(executorDoItem({}, {}, { tecnicoPreventivaId: "tRita" })).toEqual({ tecnicoId: "tRita", equipeId: null, origem: "CONTRATO" });
    expect(executorDoItem({}, {}, null)).toBeNull();
    expect(executorDoItem({}, {}, { equipePreventivaId: null, tecnicoPreventivaId: null })).toBeNull();
  });
  it("o tipo de OS desligado não herda; vazio herda, porque está num cronograma", () => {
    expect(contratoNoTipo(contrato, { usarEquipeContrato: false })).toBeNull();
    expect(contratoNoTipo(contrato, { usarEquipeContrato: null })).toBe(contrato);
    expect(contratoNoTipo(contrato, { usarEquipeContrato: true })).toBe(contrato);
  });
  it("o nome: a equipe com o rótulo, o colaborador pelo nome", () => {
    expect(nomeDaEquipePreventiva({ equipePreventiva: { nome: "Norte" } })).toBe("Equipe Norte");
    expect(nomeDaEquipePreventiva({ tecnicoPreventiva: { nome: "Rita Campos (fictícia)" } })).toBe("Rita Campos (fictícia)");
    expect(nomeDaEquipePreventiva(null)).toBeNull();
  });
});

describe("a OS já vem com a equipe do contrato", () => {
  let root: Root; let caixa: HTMLDivElement;
  let atual: ValorExecucao; let mudar: (p: { contratoId?: string; tipoOsId?: string; valor?: ValorExecucao }) => void;
  let respostas: Record<string, unknown>;
  const comp = [{ id: "toPrev" }];
  const opcoes = {
    carregando: false,
    tecnicos: [{ id: "tLia", nome: "Lia", competencias: comp }, { id: "tBeto", nome: "Beto", competencias: comp }, { id: "tRita", nome: "Rita", competencias: [...comp, { id: "toCorr" }] }],
    equipes: [{ id: "eqNorte", nome: "Norte", cor: "#000000", liderId: "tLia", membroIds: ["tLia", "tBeto"] }, { id: "eqSul", nome: "Sul", cor: "#000000", liderId: "tRita", membroIds: ["tRita"] }],
    veiculos: [{ id: "v1", placa: "AAA0A00", modelo: "Furgão", status: "ATIVO", equipeId: "eqNorte" }],
  } as unknown as OpcoesExecucao;
  function Tela({ valor = VALOR_EXECUCAO_VAZIO }: { valor?: ValorExecucao }) {
    const [contratoId, setContrato] = useState("k1"), [tipoOsId, setTipo] = useState("toPrev"), [v, setV] = useState(valor);
    atual = v;
    mudar = (p) => { if (p.contratoId !== undefined) setContrato(p.contratoId); if (p.tipoOsId !== undefined) setTipo(p.tipoOsId); if (p.valor) setV(p.valor); };
    return createElement(LinhaDoContrato, { texto: useEquipeDoContrato({ contratoId, tipoOsId, opcoes, valor: v, aplicar: setV }) });
  }
  const esperar = async () => { for (let i = 0; i < 4; i++) await act(async () => { await new Promise((r) => setTimeout(r, 0)); }); };
  const montar = async (valor?: ValorExecucao) => { await act(async () => { root.render(createElement(Tela, { valor })); }); await esperar(); };
  const linha = () => caixa.querySelector("[data-equipe-do-contrato]")?.textContent ?? null;
  const NORTE = { tipo: "equipe", id: "eqNorte", nome: "Equipe Norte" };

  beforeEach(() => {
    respostas = { "k1|toPrev": NORTE, "k2|toPrev": { tipo: "equipe", id: "eqSul", nome: "Equipe Sul" } };
    vi.stubGlobal("fetch", vi.fn(async (u: string) => {
      const q = new URL(u, "http://x").searchParams;
      return new Response(JSON.stringify({ equipe: respostas[`${q.get("contratoId")}|${q.get("tipoOsId")}`] ?? null }), { headers: { "content-type": "application/json" } });
    }));
    caixa = document.createElement("div"); document.body.appendChild(caixa); root = createRoot(caixa);
  });
  afterEach(() => { act(() => root.unmount()); caixa.remove(); vi.unstubAllGlobals(); });

  it("vem com a equipe, as pessoas e o veículo, e diz de onde veio", async () => {
    await montar();
    expect(atual).toMatchObject({ equipeId: "eqNorte", responsavelId: "tLia", veiculoId: "v1" });
    expect(new Set(atual.tecnicoIds)).toEqual(new Set(["tLia", "tBeto"]));
    expect(linha()).toBe("Do contrato: Equipe Norte");
  });
  it("trocar o contrato acompanha; a corretiva volta a ficar livre", async () => {
    await montar();
    await act(async () => mudar({ contratoId: "k2" })); await esperar();
    expect(atual.equipeId).toBe("eqSul");
    await act(async () => mudar({ tipoOsId: "toCorr" })); await esperar();
    expect(atual).toEqual(VALOR_EXECUCAO_VAZIO);
    expect(linha()).toBeNull();
  });
  it("a escolha da pessoa fica: a de antes e a feita depois", async () => {
    const rita: ValorExecucao = { ...VALOR_EXECUCAO_VAZIO, tecnicoIds: ["tRita"], responsavelId: "tRita" };
    await montar(rita);
    expect(atual).toEqual(rita);
    expect(linha()).toBeNull();
    await act(async () => mudar({ contratoId: "k2" })); await esperar();
    expect(atual).toEqual(rita);
  });
  it("esvaziou o que veio do contrato: não volta sozinho", async () => {
    await montar();
    await act(async () => mudar({ valor: VALOR_EXECUCAO_VAZIO })); await esperar();
    expect(atual).toEqual(VALOR_EXECUCAO_VAZIO);
  });
  it("equipe sem ninguém apto no tipo: a OS fica livre e a linha diz o motivo", async () => {
    respostas["k1|toCorr"] = NORTE;
    await montar();
    await act(async () => mudar({ tipoOsId: "toCorr" })); await esperar();
    expect(atual).toEqual(VALOR_EXECUCAO_VAZIO);
    expect(linha()).toBe("Do contrato: Equipe Norte, sem colaborador apto neste tipo de OS.");
  });
});
