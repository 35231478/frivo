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
import { entraNaTroca } from "@/lib/executor-futuras-server";
import { nomeDaEquipePreventiva, type EquipesDoContrato } from "@/lib/contratos/equipe-preventiva";
import { LinhaDoContrato, useEquipeDoContrato } from "@/components/os/equipe-do-contrato";
import { SeletorExecucao, VALOR_EXECUCAO_VAZIO, type OpcoesExecucao, type ValorExecucao } from "@/components/os/seletor-execucao";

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
  it("a reserva só acompanha a equipe do contrato", () => {
    const comReserva = { ...contrato, equipeReservaId: "eqReserva" }, reserva = { tecnicoId: null, equipeId: "eqReserva" };
    expect(executorDoItem({}, {}, comReserva)).toEqual({ tecnicoId: null, equipeId: "eqContrato", reserva, origem: "CONTRATO" });
    expect(executorDoItem({}, plano, comReserva)).not.toHaveProperty("reserva");
    expect(executorDoItem({ tecnicoId: "tItem" }, {}, comReserva)).not.toHaveProperty("reserva");
    expect(executorDoItem({}, {}, { equipeReservaId: "eqReserva" })).toBeNull();
  });
  it("a OS que estava com a reserva acompanha a troca; a escolhida à mão fica", () => {
    const de = { tecnicoId: null, equipeId: "eqContrato", reserva: { tecnicoId: null, equipeId: "eqReserva" } }, para = { tecnicoId: null, equipeId: "eqNova" };
    expect(entraNaTroca({ tecnicoId: "t1", equipeId: "eqReserva" }, de, para)).toBe(true);
    expect(entraNaTroca({ tecnicoId: "t1", equipeId: "eqOutra" }, de, para)).toBe(false);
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
  let respostas: Record<string, Partial<EquipesDoContrato>>;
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
    const { texto, doContrato } = useEquipeDoContrato({ contratoId, tipoOsId, opcoes, valor: v, aplicar: setV });
    return createElement("div", null, createElement(SeletorExecucao, { opcoes, tipoOsId, valor: v, onChange: setV, doContrato }), createElement(LinhaDoContrato, { texto }));
  }
  const esperar = async () => { for (let i = 0; i < 4; i++) await act(async () => { await new Promise((r) => setTimeout(r, 0)); }); };
  const montar = async (valor?: ValorExecucao) => { await act(async () => { root.render(createElement(Tela, { valor })); }); await esperar(); };
  const linha = () => caixa.querySelector("[data-equipe-do-contrato]")?.textContent ?? null;
  const NORTE = { tipo: "equipe", id: "eqNorte", nome: "Equipe Norte", ativa: true } as const, SUL = { tipo: "equipe", id: "eqSul", nome: "Equipe Sul", ativa: true } as const;
  const abrirLista = async () => { await act(async () => (caixa.querySelector("[data-busca-executor] button") as HTMLButtonElement).click()); return [...document.querySelectorAll("[role=option]")]; };

  beforeEach(() => {
    respostas = { k1: { equipe: NORTE, tipos: ["toPrev"] }, k2: { equipe: SUL, tipos: ["toPrev"] } };
    vi.stubGlobal("fetch", vi.fn(async (u: string) => {
      const q = new URL(u, "http://x").searchParams;
      return new Response(JSON.stringify({ equipe: null, reserva: null, tipos: [], ...respostas[q.get("contratoId") ?? ""] }), { headers: { "content-type": "application/json" } });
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
    respostas.k1 = { equipe: NORTE, tipos: ["toPrev", "toCorr"] };
    await montar();
    await act(async () => mudar({ tipoOsId: "toCorr" })); await esperar();
    expect(atual).toEqual(VALOR_EXECUCAO_VAZIO);
    expect(linha()).toBe("Do contrato: Equipe Norte, sem colaborador apto neste tipo de OS.");
  });
  it("a titular não pode: vem a reserva, e a linha diz por quê", async () => {
    respostas.k1 = { equipe: NORTE, reserva: SUL, tipos: ["toCorr", "toPrev"] };
    await montar();
    expect(atual.equipeId).toBe("eqNorte");
    await act(async () => mudar({ tipoOsId: "toCorr" })); await esperar();
    expect(atual).toMatchObject({ equipeId: "eqSul", responsavelId: "tRita" });
    expect(linha()).toBe("Reserva do contrato: Equipe Sul. Equipe Norte: sem colaborador apto neste tipo de OS.");
  });
  it("na corretiva as duas ficam no topo com a etiqueta, sem marcar nada, e avisam quem não tem a habilidade", async () => {
    respostas.k1 = { equipe: NORTE, reserva: SUL, tipos: ["toPrev"] };
    await montar();
    await act(async () => mudar({ tipoOsId: "toCorr" })); await esperar();
    expect(atual).toEqual(VALOR_EXECUCAO_VAZIO);
    expect(linha()).toBeNull();
    const l = await abrirLista();
    expect(l.slice(0, 2).map((o) => [o.getAttribute("data-opcao-equipe"), o.querySelector("[data-etiqueta-contrato]")?.textContent, !!o.querySelector("[data-sem-apto]"), o.getAttribute("aria-selected")]))
      .toEqual([["eqNorte", "Equipe do contrato", true, "false"], ["eqSul", "Reserva do contrato", false, "false"]]);
    expect(l.filter((o) => o.getAttribute("data-opcao-equipe") === "eqNorte")).toHaveLength(1);
    await act(async () => (l[0] as HTMLElement).click());
    expect(caixa.querySelector("[data-fora-equipe]")?.textContent).toContain("Lia, Beto");
  });
  it("o colaborador do contrato sem a habilidade aparece no topo com o aviso, mesmo fora da lista", async () => {
    respostas.k1 = { equipe: { tipo: "tecnico", id: "tBeto", nome: "Beto", ativa: true }, tipos: [] };
    await montar();
    await act(async () => mudar({ tipoOsId: "toCorr" })); await esperar();
    const [primeiro] = await abrirLista();
    expect(primeiro.getAttribute("data-opcao-colaborador")).toBe("tBeto");
    expect(primeiro.textContent).toContain("Sem habilitação neste tipo de OS");
    await act(async () => (primeiro as HTMLElement).click());
    expect(caixa.querySelector("[data-sem-competencia]")?.textContent).toContain("Beto");
  });
});
