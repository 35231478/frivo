// @vitest-environment happy-dom
/**
 * O topo comum dos relatórios (diferenças do Conta Azul, linhas 116 a 123), num DOM de verdade: a volta e "Acessar outro
 * relatório" embaixo do título, a estrela com o id do catálogo, o Atualizar ao lado do período e a tela cheia (Esc sai);
 * e cada relatório do catálogo com o topo e com as tabelas dentro do que o CSS prende.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { readFileSync, readdirSync } from "node:fs";
import path from "node:path";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
const nav = vi.hoisted(() => ({ push: vi.fn(), refresh: vi.fn() }));
const rota = vi.hoisted(() => ({ caminho: "/financeiro/relatorios/baixas" }));
vi.mock("next/navigation", () => ({ useRouter: () => nav, usePathname: () => rota.caminho, useSearchParams: () => new URLSearchParams() }));
const RAIZ = path.resolve(__dirname, "../..");

let caixa: HTMLDivElement; let root: Root;
const $ = <T extends Element = HTMLElement>(sel: string) => document.body.querySelector(sel) as T | null;
beforeEach(async () => {
  nav.refresh.mockClear();
  vi.stubGlobal("fetch", vi.fn(async () => new Response("{}", { status: 200 })));
  const { CabecalhoRelatorio } = await import("@/components/relatorios/cabecalho-relatorio");
  const { BarraPeriodo } = await import("@/components/listagem/periodo-cards");
  const periodoDoMes = { tipo: "mes" as const, mes: "2026-12", de: null, ate: null, ref: null, dias: null, rotulo: "Dezembro de 2026" } as any;
  caixa = document.createElement("div");
  document.body.appendChild(caixa);
  root = createRoot(caixa);
  await act(async () => {
    root.render(createElement("div", { "data-quadro": "" },
      createElement(CabecalhoRelatorio, { id: "baixas", icone: null, titulo: "Recebimentos e pagamentos", sub: "Uma linha.", acoes: createElement("button", { "data-exportar": "" }) }),
      createElement(BarraPeriodo, { atualizar: true, periodo: periodoDoMes, navegar: () => {} })));
  });
});
afterEach(() => { act(() => root.unmount()); caixa.remove(); vi.unstubAllGlobals(); });
const clicar = (el: Element | null) => act(async () => { (el as HTMLElement).click(); });

describe("o topo do relatório", () => {
  it("título, estrela do catálogo, volta e Acessar outro relatório, com os botões que o relatório já tinha", () => {
    expect($("h1")?.textContent).toBe("Recebimentos e pagamentos");
    expect($('[data-favoritar-relatorio="baixas"]')).toBeTruthy();
    expect($("[data-voltar-relatorios]")?.getAttribute("href")).toBe("/financeiro/relatorios");
    expect($("[data-acessar-outro]")).toBeTruthy();
    expect($("[data-cabecalho-relatorio] [data-exportar]")).toBeTruthy();
  });

  it("24/12: a volta leva só a tela que o perfil abre (o Supervisor, sem financeiro, vai aos Relatórios do operacional)", async () => {
    const { CabecalhoRelatorio } = await import("@/components/relatorios/cabecalho-relatorio");
    const { PermissoesProvider } = await import("@/components/providers/permissoes-provider");
    const { montarPermissoes, PRESETS } = await import("@/lib/permissoes");
    const voltas = async (permissoes: any) => {
      await act(async () => { root.render(createElement(PermissoesProvider, { role: "OPERADOR", permissoes, children: createElement(CabecalhoRelatorio, { id: "giro-abc", icone: null, titulo: "Giro e curva ABC" }) })); });
      return ["[data-voltar-celular]", "[data-voltar-relatorios]"].map((s) => $(s)?.getAttribute("href") ?? null);
    };
    expect(await voltas(PRESETS.SUPERVISOR)).toEqual(["/relatorios", "/relatorios"]);
    expect(await voltas(PRESETS.FINANCEIRO)).toEqual(["/financeiro/relatorios", "/financeiro/relatorios"]);
    expect(await voltas(montarPermissoes({ estoque: ["visualizar"] }))).toEqual(["/estoque", "/estoque"]);
    expect(await voltas(montarPermissoes({ ordens: ["visualizar"] }))).toEqual([null, null]);
  });

  it("no celular, só a volta, o título e os três pontos; os três pontos mostram e recolhem os outros botões", async () => {
    const mais = $("[data-mais-do-relatorio]")!;
    const recolhido = () => $("[data-acoes-relatorio]")!.className.includes("max-md:hidden");
    expect($("[data-voltar-celular]")?.getAttribute("href")).toBe("/financeiro/relatorios");
    expect([mais.getAttribute("aria-expanded"), recolhido()]).toEqual(["false", true]);
    await clicar(mais);
    expect([mais.getAttribute("aria-expanded"), recolhido()]).toEqual(["true", false]);
    await clicar(mais);
    expect(recolhido()).toBe(true);
  });

  it("Atualizar, ao lado do período, pede os dados de novo", async () => {
    expect($("[data-periodo] [data-atualizar-relatorio]")).toBeTruthy();
    await clicar($("[data-atualizar-relatorio]"));
    expect(nav.refresh).toHaveBeenCalledTimes(1);
  });

  it("a tela cheia é do quadro inteiro; o Esc e o botão saem", async () => {
    await clicar($("[data-tela-cheia]"));
    expect($('[data-cabecalho-relatorio="tela-cheia"]')).toBeTruthy();
    expect([$("[data-quadro]")?.getAttribute("role"), $("[data-quadro]")?.getAttribute("aria-label")]).toEqual(["dialog", "Recebimentos e pagamentos"]);
    await act(async () => { window.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true })); });
    expect($('[data-cabecalho-relatorio="pagina"]')).toBeTruthy();
    expect($("[data-quadro]")?.hasAttribute("role")).toBe(false);
    await clicar($("[data-tela-cheia]"));
    await clicar($("[data-tela-cheia]"));
    expect($('[data-cabecalho-relatorio="pagina"]')).toBeTruthy();
  });
});

describe("a volta segue o que a pessoa abre", () => {
  const voltaDe = async (permissoes: object) => {
    const { PermissoesProvider } = await import("@/components/providers/permissoes-provider");
    const { CabecalhoRelatorio } = await import("@/components/relatorios/cabecalho-relatorio");
    const { montarPermissoes } = await import("@/lib/permissoes");
    await act(async () => { root.render(createElement(PermissoesProvider, { role: "OPERADOR", permissoes: montarPermissoes(permissoes as any), children: createElement(CabecalhoRelatorio, { id: "giro-abc", icone: null, titulo: "Giro" }) })); });
    const a = $("[data-voltar-relatorios]");
    // No celular, a seta ao lado do título leva ao mesmo lugar
    expect($("[data-voltar-celular]")?.getAttribute("href") ?? null).toBe(a?.getAttribute("href") ?? null);
    return [a?.getAttribute("href") ?? null, a?.textContent?.trim() ?? null, !!$("[data-acessar-outro]")];
  };
  it("Financeiro volta a Relatórios; o almoxarife, à Situação de estoque; sem nenhum dos dois, sem link", async () => {
    expect(await voltaDe({ financeiro: ["visualizar"], estoque: ["visualizar"] })).toEqual(["/financeiro/relatorios", "Relatórios", true]);
    expect(await voltaDe({ estoque: ["visualizar"] })).toEqual(["/estoque", "Situação de estoque", false]);
    expect(await voltaDe({ ordens: ["visualizar"] })).toEqual([null, null, false]);
  });
  it("na Situação dos orçamentos, quem vende volta à lista de orçamentos; quem tem o Financeiro, a Relatórios", async () => {
    rota.caminho = "/financeiro/relatorios/situacao-orcamentos";
    expect(await voltaDe({ orcamentos: ["visualizar"], estoque: ["visualizar"] })).toEqual(["/orcamentos", "Orçamentos", false]);
    expect(await voltaDe({ orcamentos: ["visualizar"], financeiro: ["visualizar"] })).toEqual(["/financeiro/relatorios", "Relatórios", true]);
    rota.caminho = "/financeiro/relatorios/baixas";
  });
});

describe("todo relatório do catálogo com o topo", () => {
  const ler = (f: string) => readFileSync(path.join(RAIZ, f), "utf8");
  const telas = ["components/financeiro", "components/estoque"].flatMap((d) => readdirSync(path.join(RAIZ, d)).filter((f) => f.endsWith(".tsx")).map((f) => [`${d}/${f}`, ler(`${d}/${f}`)] as const));
  const comTopo = telas.filter(([, s]) => s.includes("<CabecalhoRelatorio"));

  it("os relatórios da página têm o topo comum, a moldura ou o quadro da Relação de contas", () => {
    const fontes = telas.map(([, s]) => s).join("\n");
    const ids = ["fluxo-diario", "inadimplentes", "analise-categorias", "categorias-mensal", "analise-centros", "lancamentos-centros", "posicao-contas", "retencoes",
      "impostos-notas", "margem", "vendas-clientes", "vendas-vendedores", "vendas-relacao", "situacao-contratos", "situacao-orcamentos", "compras-categorias", "movimentacoes-estoque", "faturamento-contratos", "posicao-estoque"];
    for (const id of ids) expect(fontes, id).toContain(`<CabecalhoRelatorio id="${id}"`);
    // Uma tela, dois relatórios
    for (const par of ['"servicos-prestados" : "produtos-vendidos"', '"baixas-pagar" : "baixas"', '"visao-caixa-centro" : "dre-centro-custo"', '"curva-abc" : "giro-abc"']) expect(fontes).toContain(par);
    expect(fontes).toContain("id={`compras-${p.visao}`}");
    expect(comTopo.length).toBe(24);
  });

  it("os do operacional e o Custo de pessoal também: aberto pela página Relatórios, o topo é o dos relatórios", () => {
    for (const [f, id] of [["app/(dashboard)/financeiro/custo-pessoal/page.tsx", "custo-pessoal"], ["components/contratos/relatorio-contratos-client.tsx", "manutencoes"],
      ["components/relatorios-operacional/relatorios-client.tsx", "cumprimento-prazos"]] as const) {
      expect(ler(f), id).toContain(`<CabecalhoRelatorio id="${id}"`);
      expect(ler(f), id).toMatch(/<AtualizarRelatorio \/>|data-atualizar/);
    }
  });

  it("Manutenções: pelos Relatórios, o topo comum e o Atualizar; por Contratos, a seta de volta para Contratos", async () => {
    const { RelatorioContratosClient } = await import("@/components/contratos/relatorio-contratos-client");
    const tela = (deRelatorios: boolean) => act(async () => { root.render(createElement(RelatorioContratosClient, { key: String(deRelatorios), mes: 12, ano: 2026, itens: [], tecnicos: [], clientes: [], deRelatorios })); });
    await tela(true);
    expect($("h1")?.textContent).toBe("Manutenções de contratos");
    for (const s of ["[data-favoritar-relatorio=manutencoes]", "[data-voltar-relatorios]", "[data-acessar-outro]", "[data-tela-cheia]", "[data-barra-manutencoes] [data-atualizar-relatorio]"]) expect($(s), s).toBeTruthy();
    expect($("[data-voltar-manutencoes]")).toBeNull();
    await tela(false);
    expect($("[data-voltar-manutencoes]")?.getAttribute("href")).toBe("/contratos");
    expect($("[data-cabecalho-relatorio]")).toBeNull();
  });

  it("cada tabela fica direto numa caixa que rola, que é o que o CSS prende; e o Atualizar está em todas", () => {
    for (const [f, s] of comTopo) {
      const linhas = s.split("\n");
      linhas.forEach((l, i) => { if (/<table /.test(l)) expect(linhas[i - 1], `${f}:${i + 1}`).toMatch(/overflow-x-auto|\.rolagem/); });
      expect(s, f).toMatch(/<BarraPeriodo atualizar |<AtualizarRelatorio \/>/);
    }
    const css = ler("app/globals.css");
    expect(css).toContain(':has(> [data-cabecalho-relatorio]) :is(.overflow-x-auto, [data-rolagem-relatorio]) > table > thead');
  });
});

describe("02/01: o topo compacto", () => {
  it("os links dividem a linha com o texto do título; sem a opção, continuam embaixo", async () => {
    const { CabecalhoRelatorio } = await import("@/components/relatorios/cabecalho-relatorio");
    const linha = async (extra: Record<string, unknown>) => {
      await act(async () => { root.render(createElement(CabecalhoRelatorio, { id: "baixas", icone: null, titulo: "Baixas", sub: "Uma linha.", ...extra } as any)); });
      const links = $("[data-acessar-outro]")!.closest(".text-sm.flex-wrap")!;
      return { texto: links.parentElement!.textContent, emLinha: links.parentElement!.className.includes("md:flex") };
    };
    expect(await linha({})).toMatchObject({ emLinha: false });
    const compacto = await linha({ compacto: true });
    expect(compacto.emLinha).toBe(true);
    expect(compacto.texto).toContain("Uma linha.");
    expect(compacto.texto).toContain("Acessar outro relatório");
  });
});
