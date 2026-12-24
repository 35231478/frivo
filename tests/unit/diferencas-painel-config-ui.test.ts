// @vitest-environment happy-dom
/** Diferenças do Conta Azul, linhas 290 a 313, na tela: painel, cabeçalho, Configurações e Dados da empresa */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { CNAES } from "@/lib/fiscal/cnae";
import { ladoVisivel, lerPreferenciaPainel } from "@/lib/dashboard/preferencia-painel";
import { ieIsenta } from "@/lib/empresa/inscricao-estadual";
import { AJUSTE_INICIAL, arrastarLogo, recorteDaLogo, saidaDaLogo, semRecorte } from "@/lib/empresa/recorte-logo";
import { planilhasDaCentral } from "@/lib/importacao/central";
import { ENTIDADES_IMPORTACAO } from "@/lib/importacao/entidades";
import { PRESETS, permissoesTotais, permissoesVazias } from "@/lib/permissoes";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: () => {}, refresh: () => {}, replace: () => {} }), usePathname: () => "/financeiro", useSearchParams: () => new URLSearchParams() }));

let root: Root; let caixa: HTMLDivElement; let chamadas: { url: string; metodo: string; corpo: unknown }[];
const $ = (sel: string) => document.body.querySelector(sel) as HTMLElement | null;
const flush = async () => { for (let i = 0; i < 6; i++) await act(async () => { await new Promise((r) => setTimeout(r, 0)); }); };
async function clicar(sel: string) { const el = $(sel); expect(el, sel).toBeTruthy(); await act(async () => el!.click()); await flush(); }
async function montar(el: React.ReactElement) { caixa = document.createElement("div"); document.body.appendChild(caixa); root = createRoot(caixa); await act(async () => root.render(el)); await flush(); }
beforeEach(() => {
  chamadas = [];
  globalThis.fetch = vi.fn(async (url: any, init: any) => {
    chamadas.push({ url: String(url), metodo: init?.method ?? "GET", corpo: init?.body ? JSON.parse(init.body) : null });
    return new Response(JSON.stringify(String(url) === "/api/cnaes" ? CNAES : {}), { status: 200, headers: { "Content-Type": "application/json" } });
  }) as any;
});
afterEach(async () => { await act(async () => root?.unmount()); caixa?.remove(); });

describe("Painel financeiro", () => {
  it("291: escolher um lado mostra só ele e guarda na conta", async () => {
    const { LadosReceberPagar } = await import("@/components/dashboard/receber-pagar");
    await montar(createElement(LadosReceberPagar, { inicial: "ambos", receber: createElement("i", { id: "r" }), pagar: createElement("i", { id: "p" }) }));
    expect([!!$("#r"), !!$("#p")]).toEqual([true, true]);
    await clicar('[data-acao="lado-painel"]');
    await clicar('[data-item="lado-pagar"]');
    expect([!!$("#r"), !!$("#p")]).toEqual([false, true]);
    expect(chamadas).toEqual([{ url: "/api/preferencias/painel", metodo: "PUT", corpo: { lado: "pagar" } }]);
  });
  it("291: sem acesso ao receber não há seletor, e a escolha antiga não esconde o pagar", async () => {
    expect(ladoVisivel("receber", false)).toBe("ambos");
    expect(ladoVisivel(undefined, true)).toBe("ambos");
    expect(lerPreferenciaPainel({ lado: "x" })).toEqual({});
    const { LadosReceberPagar } = await import("@/components/dashboard/receber-pagar");
    await montar(createElement(LadosReceberPagar, { inicial: "ambos", receber: null, pagar: createElement("i", { id: "p" }) }));
    expect([!!$('[data-acao="lado-painel"]'), !!$("#p")]).toEqual([false, true]);
  });
  it("293 e 294: o cartão com relatório tem o menu do canto; sem permissão, não", async () => {
    const { Painel } = await import("@/components/dashboard/ui");
    await montar(createElement(Painel, { id: "fluxo", titulo: "Fluxo", menu: [{ id: "rel", rotulo: "Ver relatório", href: "/financeiro/fluxo-caixa" }], children: null }));
    await clicar('[data-menu-painel="fluxo"]');
    expect($('[data-item="rel"]')!.getAttribute("href")).toBe("/financeiro/fluxo-caixa");
    await act(async () => root.render(createElement(Painel, { id: "fluxo", titulo: "Fluxo", children: null })));
    expect($('[data-menu-painel="fluxo"]')).toBeNull();
  });
});

describe("Configurações", () => {
  async function cabecalho(role: string, permissoes: any, desligados: string[] = [], extra: Record<string, unknown> = {}) {
    const [{ MenuPessoa }, { PermissoesProvider }, { ModulosProvider }] = await Promise.all([import("@/components/layout/menu-pessoa"), import("@/components/providers/permissoes-provider"), import("@/components/providers/modulos-provider")]);
    await montar(createElement(PermissoesProvider, { role, permissoes, children: createElement(ModulosProvider, { desligados, children: createElement(MenuPessoa, { nome: "Ana", email: "ana@x.com", empresaNome: "Clima Fictícia", ...extra }) }) }));
    await clicar('[data-acao="menu-pessoa"]');
  }
  const itens = () => [...document.querySelectorAll("[data-item-gaveta-config]")].map((e) => (e as HTMLElement).dataset.itemGavetaConfig);
  it("297: o link fica embaixo do nome da empresa e abre a gaveta; \"e plano\" só para quem abre Plano e faturamento", async () => {
    await cabecalho("ADMIN", permissoesTotais(), [], { planoAparece: true });
    expect($("[data-empresa-topo]")!.textContent).toBe("Clima FictíciaConfigurações e plano");
    expect($('[data-item="configuracoes"]')!.textContent).toBe("Configurações e plano");
    await clicar('[data-acao="configuracoes-topo"]');
    expect($('[data-item-gaveta-config="assinatura"]')!.getAttribute("href")).toBe("/configuracoes/assinatura");
    // Empresa sem assinatura, e quem não é administrador: nem o rótulo nem o item
    for (const [role, extra] of [["ADMIN", {}], ["OPERADOR", { planoAparece: true }]] as const) {
      await act(async () => root.unmount()); caixa.remove();
      await cabecalho(role, permissoesTotais(), [], extra);
      expect($('[data-acao="configuracoes-topo"]')!.textContent).toBe("Configurações");
      await clicar('[data-acao="configuracoes-topo"]');
      expect(itens()).not.toContain("assinatura");
    }
  });
  it("298: abre em três blocos de links, e Mais configurações troca a lista na mesma gaveta", async () => {
    await cabecalho("ADMIN", permissoesTotais());
    await clicar('[data-acao="configuracoes-topo"]');
    expect($("[data-gaveta-atalhos-config]")!.dataset.gavetaAtalhosConfig).toBe("blocos");
    expect([...document.querySelectorAll("[data-bloco-gaveta-config]")].map((b) => [...b.querySelectorAll("a")].map((a) => a.textContent!.trim()))).toEqual([
      ["Dados da empresa", "Usuários", "Perfis de acesso"],
      ["Dados fiscais (NFS-e)", "NF-e de produto", "Numeração de documentos", "Integrações bancárias"],
      ["Orçamentos e propostas", "E-mails automáticos", "Locais de estoque"],
    ]);
    await clicar("[data-mais-configuracoes]");
    expect([document.querySelectorAll('[role="dialog"]').length, document.querySelectorAll("[data-grupo-gaveta-config]").length]).toEqual([1, 6]);
    expect($('[data-item-gaveta-config="importar-dados"]')!.getAttribute("href")).toContain("secao=importar-dados");
    await clicar("[data-voltar-gaveta-config]");
    expect($("[data-mais-configuracoes]")).toBeTruthy();
  });
  it("298: cada link segue a permissão e o módulo; sem nenhum dos mais usados, a gaveta já abre com todas", async () => {
    await cabecalho("ADMIN", permissoesTotais(), ["fiscal", "orcamentos"]);
    await clicar('[data-acao="configuracoes-topo"]');
    const fechados = ["dados-fiscais", "nfe-produto", "orcamento"];
    expect(itens()).toContain("empresa");
    expect(itens().filter((i) => fechados.includes(i!))).toEqual([]);
    await clicar("[data-mais-configuracoes]");
    expect(itens().filter((i) => fechados.includes(i!))).toEqual([]);
    await act(async () => root.unmount()); caixa.remove();
    const soConferir = { ...permissoesVazias(), equipamentos: { visualizar: true, editar: true } };
    await cabecalho("OPERADOR", soConferir);
    await clicar('[data-acao="configuracoes-topo"]');
    expect($("[data-gaveta-atalhos-config]")!.dataset.gavetaAtalhosConfig).toBe("todas");
    expect(itens()).toEqual(["conferir-cadastro"]);
    expect($("[data-voltar-gaveta-config]")).toBeNull();
  });
  it("297: o contador consulta e não configura: sem o link e sem Configurações", async () => {
    await cabecalho("OPERADOR", PRESETS.CONTADOR, [], { contador: true });
    expect([!!$('[data-acao="configuracoes-topo"]'), !!$('[data-item="configuracoes"]'), !!$('[data-item="perfil"]')]).toEqual([false, false, true]);
  });
  it("298: a pesquisa da gaveta acha pela palavra do dia a dia, como a da página", async () => {
    await cabecalho("ADMIN", permissoesTotais());
    await clicar('[data-item="configuracoes"]');
    const busca = $('[data-gaveta-atalhos-config] input') as HTMLInputElement;
    await act(async () => { Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(busca, "logotipo"); busca.dispatchEvent(new Event("input", { bubbles: true })); });
    await flush();
    expect($("[data-item-gaveta-config]")).toBeTruthy();
    expect($("[data-grupo-gaveta-config]")).toBeNull();
  });
  it("297: quem não abre configuração nenhuma só vê o perfil", async () => {
    await cabecalho("OPERADOR", permissoesVazias());
    expect([!!$('[data-acao="configuracoes-topo"]'), !!$('[data-item="configuracoes"]'), !!$('[data-item="perfil"]')]).toEqual([false, false, true]);
  });
  it("299: Importar dados reúne todas as planilhas do sistema, sem repetir, e respeita permissão e módulo", () => {
    const todas = planilhasDaCentral(() => true, () => true).flatMap((g) => g.planilhas.map((p) => p.entidade));
    expect([...todas].sort()).toEqual([...ENTIDADES_IMPORTACAO].sort());
    expect(planilhasDaCentral(() => true, () => true).some((g) => g.titulo === "Outros")).toBe(false);
    expect(planilhasDaCentral(() => false, () => true)).toEqual([]);
    expect(planilhasDaCentral(() => true, (m) => m !== "veiculos").flatMap((g) => g.planilhas).some((p) => p.entidade === "veiculos")).toBe(false);
  });
});

describe("Dados da empresa", () => {
  it("305: a lista da CNAE está completa e o campo acha pelo número e pelo nome", async () => {
    expect([CNAES.length, new Set(CNAES.map((c) => c.codigo)).size, new Set(CNAES.map((c) => c.codigo.slice(0, 2))).size]).toEqual([1332, 1332, 87]);
    expect(CNAES.every((c) => /^\d{7}$/.test(c.codigo) && c.descricao.length > 3)).toBe(true);
    const { CampoCnae } = await import("@/components/fiscal/campo-cnae");
    const mudou = vi.fn();
    await montar(createElement(CampoCnae, { value: "4322-3/02", onChange: mudou }));
    expect($("[data-valor-escolhido]")!.textContent).toMatch(/^4322-3\/02 .*ar condicionado/);
    await clicar("[data-busca-select]");
    const busca = $("[data-campo-busca]") as HTMLInputElement;
    const digitar = async (t: string) => { await act(async () => { Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(busca, t); busca.dispatchEvent(new Event("input", { bubbles: true })); }); await flush(); };
    await digitar("4321500");
    expect([...document.querySelectorAll("[data-opcao]")].map((o) => (o as HTMLElement).dataset.opcao)).toEqual(["4321500"]);
    await digitar("instalacao e manutencao eletrica");
    await clicar('[data-opcao="4321500"]');
    expect(mudou).toHaveBeenCalledWith("4321-5/00");
  });
  it("306: a caixa grava Isento e, desmarcada, devolve o número", async () => {
    expect(["Isento", "ISENTA", " isento de IE", "123", "", null].map(ieIsenta)).toEqual([true, true, true, false, false, false]);
    const { CampoInscricaoEstadual } = await import("@/components/config/campo-inscricao-estadual");
    const { useState } = await import("react");
    function Tela() { const [v, setV] = useState("123.456"); return createElement("div", { "data-v": v }, createElement(CampoInscricaoEstadual, { value: v, onChange: setV })); }
    await montar(createElement(Tela));
    await clicar("[data-ie-isenta]");
    expect([$("[data-v]")!.dataset.v, ($("[data-v] input") as HTMLInputElement).disabled]).toEqual(["Isento", true]);
    await clicar("[data-ie-isenta]");
    expect($("[data-v]")!.dataset.v).toBe("123.456");
  });
  it("308: o recorte fica dentro da imagem, arrasta e não amplia", () => {
    expect(recorteDaLogo(1000, 400, AJUSTE_INICIAL)).toEqual({ x: 0, y: 0, w: 1000, h: 400 });
    expect(recorteDaLogo(1000, 400, { ...AJUSTE_INICIAL, formato: "quadrado" })).toEqual({ x: 300, y: 0, w: 400, h: 400 });
    expect(recorteDaLogo(1000, 400, { formato: "original", zoom: 2, x: 0, y: 1 })).toEqual({ x: 0, y: 200, w: 500, h: 200 });
    // Arrastar 100 px para a esquerda num quadro de 200 px que mostra 400 px da imagem: anda 200 px, preso ao limite
    const a = arrastarLogo(1000, 400, { ...AJUSTE_INICIAL, formato: "quadrado" }, -100, 0, 200);
    expect(recorteDaLogo(1000, 400, a).x).toBe(500);
    expect(recorteDaLogo(1000, 400, arrastarLogo(1000, 400, a, -900, 0, 200)).x).toBe(600);
    expect(saidaDaLogo({ w: 3000, h: 1500 })).toEqual({ w: 1200, h: 600 });
    expect(saidaDaLogo({ w: 300, h: 150 })).toEqual({ w: 300, h: 150 });
    expect([semRecorte(1000, 400, AJUSTE_INICIAL), semRecorte(1000, 400, { ...AJUSTE_INICIAL, formato: "quadrado" }), semRecorte(400, 400, { ...AJUSTE_INICIAL, zoom: 1.2 })]).toEqual([true, false, false]);
  });
});
