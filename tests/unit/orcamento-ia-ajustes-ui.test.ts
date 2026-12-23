// @vitest-environment happy-dom
/**
 * FRIVO IA, Fase 3 (itens 6 e 7) — a aba "Ajustes" do "Elaborar com a IA", num DOM de verdade:
 *  - o pedido vira PRÉVIA: cada linha que muda (antes → depois), o que fica como está e por quê, o total antes → depois;
 *  - aplicar e descartar só na prévia; desfazer pede confirmação; preço de tabela pede o motivo e manda junto;
 *  - versões: guardar com nome e restaurar com confirmação; a margem que fecha mostra a base e "Poucos dados";
 *  - quem só vê não pede, não aplica, não desfaz e não restaura; orçamento enviado não recebe pedido;
 *  - os textos não falam de IA, não têm "você" nem exclamação e não passam de 110 caracteres.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;

const refresh = vi.fn();
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: () => {}, refresh, replace: () => {}, back: () => {} }),
  usePathname: () => "/orcamentos/o1", useSearchParams: () => new URLSearchParams(),
}));

let root: Root;
let caixa: HTMLDivElement;
let respostas: Record<string, { status: number; corpo: unknown }>;
const chamadas: { url: string; metodo: string; corpo: any }[] = [];

const lado = (descricao: string, q: number, v: number) => ({ descricao, quantidade: q, valorUnitario: v, total: q * v });
const PREVIA = {
  entendido: "Troca a condensadora Marca A pela Marca B.", nomeVersao: null, naoDa: null, margemUsada: null, baseHistorico: null,
  mudancas: [
    { ref: "M1", acao: "TROCAR", antes: lado("Condensadora 24.000 Marca A", 2, 3500), depois: lado("Condensadora 24.000 Marca B", 2, 3300) },
    { ref: "S2", acao: "REMOVER", antes: lado("Ponto elétrico dedicado", 2, 350), depois: null },
  ],
  mantidas: [{ ref: "P2", descricao: "Suporte de condensadora", motivo: "Preço da tabela do cliente" }],
  totalAntes: 9660, totalDepois: 8560,
};
const ESTADO = {
  disponivel: true, rascunho: true,
  ajustes: [
    { id: "a2", pedido: "Trocar as condensadoras por outra marca", status: "PROPOSTO", criadoEm: "2026-12-22T13:00:00Z", aplicadoEm: null, previa: PREVIA, podeDesfazer: false },
    { id: "a1", pedido: "Margem 30%", status: "APLICADO", criadoEm: "2026-12-22T12:00:00Z", aplicadoEm: "2026-12-22T12:01:00Z", podeDesfazer: true,
      previa: { ...PREVIA, entendido: "Margem de 30%.", margemUsada: 30, baseHistorico: null, mudancas: [{ ref: "P1", acao: "MARGEM", antes: lado("Disjuntor bipolar 25 A", 2, 80), depois: lado("Disjuntor bipolar 25 A", 2, 57.14) }], mantidas: [] } },
  ],
  versoes: [
    { id: "v2", numero: 2, nome: "Sem elétrica", origem: "PEDIDO", totalGeral: 8960, criadoEm: "2026-12-22T12:30:00Z", criadoPor: "Marina" },
    { id: "v1", numero: 1, nome: "Antes de: Margem 30%", origem: "AJUSTE", totalGeral: 9660, criadoEm: "2026-12-22T12:01:00Z", criadoPor: "Marina" },
  ],
  margemQueFecha: [
    { grupo: "cliente", rotulo: "Clínica Exemplo", base: 3, frase: "Poucos dados: 3 orçamentos decididos (mínimo 8, com 4 aprovados).", fecha: null },
    { grupo: "tipo", rotulo: "Instalação", base: 14, frase: "Aprovados fecharam entre 24% e 29% (mediana 27%), em 14 orçamentos.", fecha: { baixa: 24, mediana: 27, alta: 29 } },
  ],
};

beforeEach(() => {
  chamadas.length = 0;
  refresh.mockClear();
  respostas = { "GET /api/orcamentos/o1/ia/ajustes": { status: 200, corpo: ESTADO } };
  vi.stubGlobal("confirm", vi.fn(() => true));
  vi.stubGlobal("fetch", vi.fn(async (url: string, init: RequestInit = {}) => {
    const corpo = init.body ? JSON.parse(String(init.body)) : null;
    const metodo = String(init.method ?? "GET");
    chamadas.push({ url, metodo, corpo });
    const r = respostas[`${metodo} ${url}`] ?? { status: 200, corpo: {} };
    return new Response(JSON.stringify(r.corpo), { status: r.status, headers: { "Content-Type": "application/json" } });
  }));
});
afterEach(() => { act(() => root?.unmount()); caixa?.remove(); vi.unstubAllGlobals(); document.body.innerHTML = ""; });

async function montar(podeEditar = true) {
  const { AjustesDoOrcamento } = await import("@/components/orcamento/ajustes-do-orcamento");
  caixa = document.createElement("div");
  document.body.appendChild(caixa);
  root = createRoot(caixa);
  await act(async () => { root.render(createElement(AjustesDoOrcamento, { orcamentoId: "o1", podeEditar })); });
  await esperar();
}
const esperar = () => act(async () => { for (let i = 0; i < 4; i++) await new Promise((r) => setTimeout(r, 0)); });
const $ = <T extends Element = HTMLElement>(sel: string) => document.querySelector(sel) as T | null;
const $$ = <T extends Element = HTMLElement>(sel: string) => [...document.querySelectorAll(sel)] as T[];
const clicar = async (el: Element | null | undefined) => { expect(el).toBeTruthy(); await act(async () => { (el as HTMLElement).click(); }); await esperar(); };
async function digitar(el: Element | null, v: string) {
  expect(el).toBeTruthy();
  const proto = el instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
  await act(async () => {
    Object.getOwnPropertyDescriptor(proto, "value")!.set!.call(el, v);
    el!.dispatchEvent(new Event("input", { bubbles: true }));
  });
}

describe("aba Ajustes do orçamento", () => {
  it("mostra a prévia antes de aplicar: o que muda, o que fica e o total; versões e margem que fecha com a base", async () => {
    await montar();
    const previa = $("[data-ajuste-ia='PROPOSTO']")!;
    expect($$("[data-mudanca-ajuste]").length).toBe(3);
    expect([...previa.querySelectorAll("[data-mudanca-ajuste]")].map((m) => m.getAttribute("data-mudanca-ajuste"))).toEqual(["TROCAR", "REMOVER"]);
    expect(previa.textContent).toContain("Condensadora 24.000 Marca A");
    expect(previa.textContent).toContain("Condensadora 24.000 Marca B");
    expect(previa.textContent).toContain("Sai do orçamento");
    expect(previa.querySelector("[data-mantidas-ajuste]")!.textContent).toBe("P2 Suporte de condensadora: Preço da tabela do cliente");
    expect(previa.querySelector("[data-total-ajuste]")!.textContent!.replace(/\s/g, " ")).toMatch(/9\.660,00.*8\.560,00.*−R\$ 1\.100,00/);
    expect(previa.querySelector("[data-aplicar-ajuste]")).toBeTruthy();
    expect(previa.querySelector("[data-desfazer-ajuste]")).toBeNull();
    // o aplicado mostra a margem usada e o desfazer, sem aplicar de novo
    const aplicado = $("[data-ajuste-ia='APLICADO']")!;
    expect(aplicado.querySelector("[data-margem-usada]")!.textContent).toBe("Margem de 30% sobre o preço");
    expect(aplicado.querySelector("[data-aplicar-ajuste]")).toBeNull();
    expect(aplicado.querySelector("[data-desfazer-ajuste]")).toBeTruthy();
    expect($$("[data-versao]").map((v) => v.getAttribute("data-versao"))).toEqual(["2", "1"]);
    expect($$("[data-grupo-margem]").map((g) => [g.getAttribute("data-grupo-margem"), g.getAttribute("data-suficiente")])).toEqual([["cliente", "nao"], ["tipo", "sim"]]);
    expect($("[data-margem-que-fecha]")!.textContent).toContain("em 14 orçamentos");
  });

  it("pedir: manda o texto, a prévia entra no topo; erro aparece sem falar de IA", async () => {
    await montar();
    respostas["POST /api/orcamentos/o1/ia/ajustes"] = { status: 200, corpo: { ajuste: { ...ESTADO.ajustes[0], id: "a3", pedido: "Versão sem elétrica" } } };
    await digitar($("[data-pedido-campo-ajuste]"), "Versão sem elétrica");
    await clicar($("[data-pedir-ajuste]"));
    expect(chamadas.find((c) => c.metodo === "POST")).toMatchObject({ url: "/api/orcamentos/o1/ia/ajustes", corpo: { pedido: "Versão sem elétrica" } });
    expect($$("[data-pedido-ajuste]")[0].textContent).toBe("Versão sem elétrica");

    respostas["POST /api/orcamentos/o1/ia/ajustes"] = { status: 422, corpo: { erro: "Ajustar a margem pede a permissão de ver custo e margem." } };
    await clicar($$("[data-exemplos-ajuste] button").find((b) => b.textContent === "Margem 30%"));
    expect($("[data-erro-ajuste]")!.textContent).toContain("pede a permissão de ver custo e margem");
  });

  it("aplicar, descartar e desfazer (com confirmação); preço de tabela pede o motivo e manda junto", async () => {
    await montar();
    respostas["POST /api/orcamentos/o1/ia/ajustes/a2"] = { status: 409, corpo: { erro: "Preço diferente da tabela do cliente. Informe o motivo.", precoTabela: true } };
    await clicar($("[data-aplicar-ajuste]"));
    expect($("[data-motivo-ajuste]")).toBeTruthy();
    respostas["POST /api/orcamentos/o1/ia/ajustes/a2"] = { status: 200, corpo: { ok: true } };
    await digitar($("[data-motivo-ajuste]"), "Negociado com o comprador");
    await clicar($("[data-aplicar-ajuste]"));
    expect(chamadas.filter((c) => c.url === "/api/orcamentos/o1/ia/ajustes/a2").at(-1)!.corpo).toEqual({ acao: "aplicar", motivoPrecoTabela: "Negociado com o comprador" });
    expect(refresh).toHaveBeenCalled();

    await clicar($("[data-descartar-ajuste]"));
    expect(chamadas.at(-2)!.corpo).toEqual({ acao: "descartar" });

    (globalThis.confirm as any).mockReturnValueOnce(false);
    const antes = chamadas.length;
    await clicar($("[data-desfazer-ajuste]"));
    expect(chamadas.length).toBe(antes); // cancelou: nada vai ao servidor
    await clicar($("[data-desfazer-ajuste]"));
    expect(chamadas.find((c) => c.url === "/api/orcamentos/o1/ia/ajustes/a1")!.corpo).toEqual({ acao: "desfazer" });
  });

  it("versões: guardar com nome e restaurar com confirmação", async () => {
    await montar();
    await clicar($("[data-guardar-versao]"));
    await digitar($("[data-nome-versao]"), "Proposta enxuta");
    await clicar($$("button").find((b) => b.textContent === "Guardar"));
    expect(chamadas.find((c) => c.url === "/api/orcamentos/o1/ia/versoes")!.corpo).toEqual({ nome: "Proposta enxuta" });
    await clicar($("[data-versao='1'] [data-restaurar-versao]"));
    expect(globalThis.confirm).toHaveBeenCalledWith('As linhas voltam a ser as de "Antes de: Margem 30%". A versão de agora fica guardada.');
    expect(chamadas.some((c) => c.url === "/api/orcamentos/o1/ia/versoes/v1" && c.metodo === "POST")).toBe(true);
  });

  it("quem só vê e orçamento enviado: sem pedir, aplicar, desfazer nem restaurar", async () => {
    await montar(false);
    expect($("[data-pedido-campo-ajuste]")).toBeNull();
    expect($("[data-aplicar-ajuste]")).toBeNull();
    expect($("[data-desfazer-ajuste]")).toBeNull();
    expect($("[data-restaurar-versao]")).toBeNull();
    expect($("[data-guardar-versao]")).toBeNull();
    expect($$("[data-ajuste-ia]")).toHaveLength(2); // vê o histórico
    act(() => root.unmount());

    respostas["GET /api/orcamentos/o1/ia/ajustes"] = { status: 200, corpo: { ...ESTADO, rascunho: false } };
    await montar(true);
    expect($("[data-ajuste-so-rascunho]")!.textContent).toBe("Só orçamento em rascunho recebe ajuste.");
    expect($<HTMLButtonElement>("[data-pedir-ajuste]")!.disabled).toBe(true);
    expect($("[data-aplicar-ajuste]")).toBeNull();
    expect($("[data-restaurar-versao]")).toBeNull();
  });

  it("despoluição: sem IA, sem 'você', sem exclamação e nenhum texto de 110 caracteres ou mais", async () => {
    await montar();
    await clicar($("[data-guardar-versao]"));
    const tudo = $("[data-ajustes-ia]")!;
    const texto = tudo.textContent!;
    expect(texto).not.toMatch(/\bIA\b|Anthropic|chave|você|!/i);
    for (const t of tudo.querySelectorAll("p, button, a, li, label, h3")) {
      if (t.closest("[role=tooltip]")) continue;
      // as linhas (li) juntam descrição de item; o limite vale para o texto fixo de cada uma
      expect(t.textContent!.length, t.textContent!).toBeLessThan(110);
    }
  });
});
