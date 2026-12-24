// @vitest-environment happy-dom
/** RELATÓRIOS DO OPERACIONAL: os filtros à vista, com mais de um colaborador e mais de um tipo de OS, como no Field. */
import { act, createElement, useState } from "react";
import { createRoot } from "react-dom/client";
import { describe, expect, it } from "vitest";
import { BotaoEscolhas, textoDasEscolhas, useEscolhas } from "@/components/relatorios-operacional/filtros-a-vista";
import { lerFiltros } from "@/lib/relatorios-operacional/abas";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
const HOJE = new Date("2026-12-24T12:00:00Z");
const OPCOES = [{ value: "t1", label: "Marta Fictícia" }, { value: "t2", label: "Carlos Fictício" }, { value: "t3", label: "José Fictício" }];

describe("Filtros à vista dos relatórios", () => {
  it("o endereço guarda as escolhas separadas por vírgula; o link antigo, de uma só, continua valendo", () => {
    expect(lerFiltros({ tecnicoId: "t1", tipoOsId: "prev,sem,prev," }, HOJE)).toMatchObject({ tecnicoIds: ["t1"], tipoOsIds: ["prev", "sem"] });
    expect(lerFiltros({}, HOJE)).toMatchObject({ tecnicoIds: [], tipoOsIds: [] });
    expect(lerFiltros({ tecnicoId: Array.from({ length: 80 }, (_, i) => `t${i}`).join(",") }, HOJE).tecnicoIds).toHaveLength(50);
  });

  it("o texto do botão: o nome de um, a quantidade de vários", () => {
    expect([textoDasEscolhas(OPCOES, ""), textoDasEscolhas(OPCOES, "t2"), textoDasEscolhas(OPCOES, "t1,t2"), textoDasEscolhas(OPCOES, "fora")]).toEqual([null, "Carlos Fictício", "2 selecionados", "1 selecionado"]);
  });

  it("dois cliques antes de o relatório carregar: as duas escolhas ficam; terminada a carga, vale o endereço", async () => {
    const enviados: Record<string, string | null>[] = [];
    let e: ReturnType<typeof useEscolhas>, setPendente: (v: boolean) => void;
    const Tela = () => { const [p, setP] = useState(false); setPendente = setP; e = useEscolhas(() => "", (m) => { enviados.push(m); setP(true); }, p); return null; };
    const raiz = createRoot(document.createElement("div"));
    await act(async () => raiz.render(createElement(Tela)));
    await act(async () => e!.escolher({ tecnicoId: "t1" }));
    expect(e!.valor("tecnicoId")).toBe("t1");
    await act(async () => e!.escolher({ tipoOsId: "prev" }));
    expect(enviados[1]).toEqual({ tecnicoId: "t1", tipoOsId: "prev" });
    await act(async () => setPendente!(false));
    expect(e!.valor("tecnicoId")).toBe("");
    await act(async () => raiz.unmount());
  });

  it("abre, marca dois, pesquisa sem acento, fecha no Esc e tira o filtro no X", async () => {
    let atual = "";
    const Tela = () => { const [v, setV] = useState(""); atual = v; return createElement(BotaoEscolhas, { filtro: { id: "tecnicoId", label: "Colaboradores", vazio: "Todos os colaboradores", opcoes: OPCOES, varias: true }, valor: v, onChange: (x) => setV(x ?? "") }); };
    const caixa = document.body.appendChild(document.createElement("div"));
    const raiz = createRoot(caixa);
    await act(async () => raiz.render(createElement(Tela)));
    const clicar = (sel: string) => act(async () => (caixa.querySelector(sel) as HTMLElement).click());
    expect(caixa.textContent).toBe("Todos os colaboradores");
    await clicar("button[aria-haspopup]");
    await clicar('[data-escolha="t1"]');
    await clicar('[data-escolha="t3"]');
    expect(atual).toBe("t1,t3");
    const busca = caixa.querySelector('input[type="search"]') as HTMLInputElement;
    await act(async () => { Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(busca, "jose"); busca.dispatchEvent(new Event("input", { bubbles: true })); });
    expect([...caixa.querySelectorAll("[data-escolha]")].map((x) => x.getAttribute("data-escolha"))).toEqual(["t3"]);
    await act(async () => { document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" })); });
    expect(caixa.querySelector("[data-escolhas-abertas]")).toBeNull();
    expect(caixa.textContent).toBe("2 selecionados");
    await clicar('[aria-label="Tirar o filtro Colaboradores"]');
    expect([atual, caixa.textContent]).toEqual(["", "Todos os colaboradores"]);
    await act(async () => raiz.unmount());
  });
});
