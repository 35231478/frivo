// @vitest-environment happy-dom
/**
 * Leva PORTAL DO CLIENTE PROFISSIONAL — as telas num DOM de verdade (dados fictícios):
 *  - Equipamentos: a tabela compartilhada com nome (não marca + modelo), local/setor, tipo, marca, capacidade, série,
 *    última, próxima e situação; a busca, os filtros por local e tipo, o resumo por situação e o agrupar por local;
 *    a lista compacta do celular; sem QR (só o código da etiqueta emitida); sem equipamento, o estado vazio;
 *  - a navegação: lateral e barra inferior com até 5 itens; com mais, "Mais" abre o resto;
 *  - "Abrir chamado" do equipamento chega com o local e o equipamento já escolhidos.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import type { EquipamentoPortal } from "@/lib/portal/equipamentos";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;

let caminho = "/portal/equipamentos";
vi.mock("next/navigation", () => ({
  useSearchParams: () => new URLSearchParams(),
  usePathname: () => caminho,
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }),
}));
vi.mock("@/app/(portal)/portal/actions", () => ({ portalLogout: vi.fn() }));

let root: Root | undefined; let caixa: HTMLDivElement;
const esperar = async (n = 4) => { for (let i = 0; i < n; i++) await act(async () => { await new Promise((r) => setTimeout(r, 5)); }); };
const $ = <T extends Element = HTMLElement>(sel: string) => caixa.querySelector(sel) as T | null;
const $$ = (sel: string) => [...caixa.querySelectorAll(sel)] as HTMLElement[];
const txt = (el: Element | null | undefined) => (el?.textContent ?? "").replace(/\s+/g, " ").trim();
const clicar = async (el: Element | null | undefined) => { expect(el).toBeTruthy(); await act(async () => { (el as HTMLElement).click(); }); await esperar(); };
async function digitar(el: HTMLInputElement | null, valor: string) {
  expect(el).toBeTruthy();
  const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!;
  await act(async () => { set.call(el, valor); el!.dispatchEvent(new Event("input", { bubbles: true })); });
  await esperar();
}
async function escolher(el: HTMLSelectElement | null, valor: string) {
  expect(el).toBeTruthy();
  const set = Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, "value")!.set!;
  await act(async () => { set.call(el, valor); el!.dispatchEvent(new Event("change", { bubbles: true })); });
  await esperar();
}
async function montar(el: any) {
  caixa = document.createElement("div");
  document.body.appendChild(caixa);
  root = createRoot(caixa);
  await act(async () => { root!.render(el); });
  await esperar();
}
afterEach(async () => { await act(async () => root?.unmount()); root = undefined; caixa?.remove(); try { localStorage.clear(); } catch { /* sem storage */ } });

const equip = (over: Partial<EquipamentoPortal>): EquipamentoPortal => ({
  id: "e", nome: "Equipamento", modelo: null, marca: null, tipo: "Split", capacidade: null, numeroSerie: null, tag: null,
  localId: "u1", local: "Sede", setor: null, etiqueta: null, foto: null, ultima: null, proxima: null, ocorrenciasAbertas: 0, situacao: "EM_DIA", pmoc: null,
  ...over,
});
const LISTA: EquipamentoPortal[] = [
  equip({ id: "a", nome: "Split Recepção", marca: "Frescor", capacidade: "12.000 BTU/h", numeroSerie: "SN-001", localId: "u2", local: "Filial Norte", setor: "Térreo · Recepção",
    tipo: "Split Hi-Wall", ultima: "2027-01-10", proxima: "2027-02-01", situacao: "A_AGENDAR", foto: "/api/portal/equipamentos/a/foto?v=1" }),
  equip({ id: "b", nome: "Cassete Auditório", marca: "Ventis", modelo: "VX-48", tipo: "Cassete", etiqueta: "EQ-0042", situacao: "OCORRENCIA", ocorrenciasAbertas: 1 }),
  equip({ id: "c", nome: "Bebedouro Copa", tipo: "Bebedouro", situacao: "SEM_PROGRAMACAO" }),
];
const linhasTabela = () => $$("[data-tabela-equipamentos-portal] [data-equipamento-portal]").map((l) => l.getAttribute("data-equipamento-portal"));

describe("Equipamentos do portal", () => {
  it("a tabela mostra o nome, a situação e as colunas pedidas; o modelo só quando é código; sem QR; etiqueta como texto", async () => {
    const { EquipamentosPortal } = await import("@/components/portal/equipamentos-portal");
    await montar(createElement(EquipamentosPortal, { equipamentos: LISTA, empresaNome: "Clima Fictício" }));
    expect(linhasTabela()).toEqual(["a", "b", "c"]);
    const cab = $$("[data-tabela-equipamentos-portal] th").map(txt).join("|");
    for (const c of ["Equipamento", "Local", "Tipo", "Marca", "Capacidade", "Última", "Próxima", "Situação"]) expect(cab).toContain(c);
    // a série começa escondida (cabe em 1366 px sem rolar) e vale na busca
    expect(cab).not.toContain("série");
    const a = $("[data-tabela-equipamentos-portal] [data-equipamento-portal='a']")!;
    expect(txt(a.querySelector("[data-nome-equipamento]"))).toBe("Split Recepção");
    expect(txt(a)).toContain("Filial Norte");
    expect(a.querySelector("[data-situacao-equipamento]")!.getAttribute("data-situacao-equipamento")).toBe("A_AGENDAR");
    expect(a.querySelector("img")!.getAttribute("src")).toBe("/api/portal/equipamentos/a/foto?v=1");
    const b = $("[data-tabela-equipamentos-portal] [data-equipamento-portal='b']")!;
    expect(txt(b)).toContain("VX-48");
    expect(txt(b)).toContain("EQ-0042");
    expect(txt(b.querySelector("[data-situacao-equipamento]"))).toBe("Com ocorrência aberta");
    // o nome leva ao detalhe; nenhum QR na tela
    expect(b.querySelector("a[data-nome-equipamento]")!.getAttribute("href")).toBe("/portal/equipamentos/b");
    expect(caixa.innerHTML).not.toMatch(/data:image\/png|qrcode/i);
    // a lista compacta do celular tem os mesmos equipamentos
    expect($$("[data-cartoes-equipamentos] [data-equipamento-portal]").map((l) => l.getAttribute("data-equipamento-portal"))).toEqual(["a", "b", "c"]);
  });

  it("busca, filtros por local e tipo, resumo por situação, limpar e agrupar por local", async () => {
    const { EquipamentosPortal } = await import("@/components/portal/equipamentos-portal");
    await montar(createElement(EquipamentosPortal, { equipamentos: LISTA, empresaNome: "Clima Fictício" }));
    await digitar($<HTMLInputElement>("input[aria-label='Pesquisar equipamento']"), "sn-001");
    expect(linhasTabela()).toEqual(["a"]);
    await digitar($<HTMLInputElement>("input[aria-label='Pesquisar equipamento']"), "auditorio");
    expect(linhasTabela()).toEqual(["b"]);
    await clicar($("[data-limpar-filtros]"));
    expect(linhasTabela()).toEqual(["a", "b", "c"]);

    await escolher($<HTMLSelectElement>("select[aria-label='Local']"), "u1");
    expect(linhasTabela()).toEqual(["b", "c"]);
    await escolher($<HTMLSelectElement>("select[aria-label='Tipo']"), "Bebedouro");
    expect(linhasTabela()).toEqual(["c"]);
    await clicar($("[data-limpar-filtros]"));

    await clicar($("[data-chip='A_AGENDAR']"));
    expect(linhasTabela()).toEqual(["a"]);
    await clicar($("[data-chip='A_AGENDAR']"));
    expect(linhasTabela()).toEqual(["a", "b", "c"]);

    await clicar($("[data-agrupar-local] input"));
    expect($$("[data-grupo-local]").map((g) => [g.getAttribute("data-grupo-local"), txt(g.querySelector("h2"))])).toEqual([["u2", "Filial Norte 1"], ["u1", "Sede 2"]]);
  });

  it("no celular, com mais de um local, o cartão diz o local; filtrado ou agrupado, não repete", async () => {
    sessionStorage.clear(); // o filtro do teste anterior fica guardado
    const { EquipamentosPortal } = await import("@/components/portal/equipamentos-portal");
    await montar(createElement(EquipamentosPortal, { equipamentos: LISTA, empresaNome: "Clima Fictício" }));
    const lojas = () => $$("[data-cartoes-equipamentos] [data-loja-cartao]").map(txt);
    expect(lojas()).toEqual(["Filial Norte", "Sede", "Sede"]);
    // sem setor, a linha do tipo não repete o local
    for (const l of $$("[data-cartoes-equipamentos] [data-local-tipo-cartao]").map(txt)) expect(l).not.toMatch(/Filial Norte|Sede/);
    await clicar($("[data-agrupar-local] input"));
    expect(lojas()).toEqual([]);
    await clicar($("[data-agrupar-local] input"));
    await escolher($<HTMLSelectElement>("select[aria-label='Local']"), "u1");
    expect(lojas()).toEqual([]);
  });

  it("sem equipamento: o estado vazio com o nome da empresa", async () => {
    const { EquipamentosPortal } = await import("@/components/portal/equipamentos-portal");
    await montar(createElement(EquipamentosPortal, { equipamentos: [], empresaNome: "Clima Fictício" }));
    expect(txt($("[data-lista-vazia]"))).toContain("Nenhum equipamento cadastrado");
    expect(txt($("[data-lista-vazia]"))).toContain("Clima Fictício");
  });

  it("a foto sem endereço (ou que falha) vira o marcador, no único componente da foto", async () => {
    const { FotoEquipamento } = await import("@/components/portal/foto-equipamento");
    await montar(createElement(FotoEquipamento, { src: null, nome: "Split" }));
    expect($("img")).toBeNull();
    await act(async () => root!.unmount()); caixa.remove();
    await montar(createElement(FotoEquipamento, { src: "/x.png", nome: "Split" }));
    await act(async () => { $("img")!.dispatchEvent(new Event("error")); });
    expect($("img")).toBeNull();
  });
});

describe("navegação do portal", () => {
  // tela de 1366 px: o menu lateral começa aberto (a regra do recolher está em portal-rodada2-a-ui)
  beforeEach(() => { Object.defineProperty(window, "innerWidth", { configurable: true, value: 1366 }); });
  const BRANDING = { empresaNome: "Clima Fictício", logo: null, cor: "" };
  const TODAS = { verOS: true, abrirChamados: true, verEquipamentos: true, verDocumentos: true, verFinanceiro: true };

  it("cabeçalho com a empresa e o cliente; lateral com todos; barra inferior com 4 + 'Mais' que abre o resto", async () => {
    caminho = "/portal/financeiro";
    const { PortalShell } = await import("@/components/portal/portal-shell");
    await montar(createElement(PortalShell, { contatoNome: "Paula Exemplo", clienteNome: "Hospital Fictício", branding: BRANDING, permissoes: TODAS, obras: true, children: createElement("p") } as any));
    expect(txt($("[data-portal-empresa]"))).toBe("Clima Fictício");
    expect(txt($("[data-portal-cliente]"))).toBe("Hospital Fictício");
    // sem logo, o nome da empresa e "Portal do cliente · ..." aparecem em toda largura
    expect($("[data-portal-empresa]")!.className).not.toContain("hidden");
    expect($("[data-portal-cliente-linha]")!.className).toContain("truncate");
    expect($$("[data-nav-lateral] a").map(txt)).toEqual(["Início", "Chamados", "Equipamentos", "Agenda", "Documentos", "Faturas", "Obras"]);
    expect($$("[data-nav-inferior] a").map(txt)).toEqual(["Início", "Chamados", "Equip.", "Agenda"]);
    // a tela atual está no "Mais": o botão fica marcado
    expect($("[data-nav-mais]")!.className).toContain("text-acento");
    await clicar($("[data-nav-mais]"));
    expect($$("[data-nav-mais-aberto] a").map(txt)).toEqual(["Documentos", "Faturas", "Obras"]);
    expect($("[data-nav-mais-aberto] a[aria-current='page']")!.getAttribute("href")).toBe("/portal/financeiro");
  });

  it("jornada 20/12: com o logo, no celular o logo diz a empresa e a linha mostra o cliente inteiro (até 2 linhas)", async () => {
    caminho = "/portal/dashboard";
    const { PortalShell } = await import("@/components/portal/portal-shell");
    await montar(createElement(PortalShell, { contatoNome: "Carlos", clienteNome: "Colégio Novo Horizonte", branding: { ...BRANDING, logo: "/logo.png" }, permissoes: TODAS, obras: false, children: createElement("p") } as any));
    expect($("[data-portal-empresa]")!.className).toContain("hidden sm:block");
    const linha = $("[data-portal-cliente-linha]")!;
    expect(linha.className).toContain("line-clamp-2");
    expect(linha.className).toContain("sm:truncate");
    expect(linha.querySelector("span")!.className).toBe("hidden sm:inline"); // "Portal do cliente ·" só da tela média para cima
    expect(txt($("[data-portal-cliente]"))).toBe("Colégio Novo Horizonte");
  });
  it("com até 5 itens, todos na barra e sem 'Mais'", async () => {
    caminho = "/portal/dashboard";
    const { PortalShell } = await import("@/components/portal/portal-shell");
    await montar(createElement(PortalShell, { contatoNome: "Paula", clienteNome: "Hospital", branding: BRANDING, permissoes: { verOS: true, verEquipamentos: true }, children: createElement("p") } as any));
    expect($$("[data-nav-inferior] a").map(txt)).toEqual(["Início", "Chamados", "Equip.", "Agenda"]);
    expect($("[data-nav-mais]")).toBeNull();
  });
});

describe("Abrir chamado a partir do equipamento", () => {
  it("o formulário chega com o local e o equipamento escolhidos", async () => {
    const { ChamadoForm } = await import("@/components/portal/chamado-form");
    await montar(createElement(ChamadoForm, {
      unidades: [{ id: "u1", nome: "Sede" }, { id: "u2", nome: "Filial Norte" }],
      equipamentos: [{ id: "a", nome: "Split Recepção", unidadeId: "u2" }, { id: "b", nome: "Cassete Auditório", unidadeId: "u1" }],
      tiposProblema: ["Não gela"], inicial: { unidadeId: "u2", equipamentoId: "a" },
    } as any));
    expect(txt($("[data-unidade]"))).toContain("Filial Norte");
    expect(txt($("[data-equipamento]"))).toContain("Split Recepção");
  });
});
