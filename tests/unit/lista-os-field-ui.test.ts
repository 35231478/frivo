// @vitest-environment happy-dom
/**
 * A lista de OS igual ao Field (fl-01 a fl-04): no alto, Colunas, Filtrar, Atualizar, Exportar e Nova OS; a gaveta
 * Filtros (Todos/Salvos, "Pesquisar filtros…", um cartão por filtro com estrela e seta); as colunas
 * Localização, Endereço, Descrição e Marcadores; o lápis Editar em cada linha. Cada botão com ação de verdade.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { permissoesTotais } from "@/lib/permissoes";
import { periodoOrdens, whereOrdens } from "@/lib/listas/filtros";
import { CHAVE_FILTROS, lerFiltrosFavoritos } from "@/lib/preferencias";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;

const nav = vi.hoisted(() => ({ replace: vi.fn(), push: vi.fn(), refresh: vi.fn(), qs: "" }));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: nav.push, refresh: nav.refresh, replace: nav.replace, back: () => {} }),
  usePathname: () => "/ordens", useSearchParams: () => new URLSearchParams(nav.qs),
}));

let root: Root;
let caixa: HTMLDivElement;
const AGORA = new Date("2026-11-04T01:30:00.000Z");
const chamadas: { url: string; init?: RequestInit }[] = [];
beforeEach(() => {
  nav.replace.mockClear(); nav.refresh.mockClear(); nav.qs = ""; chamadas.length = 0; localStorage.clear();
  vi.useFakeTimers({ toFake: ["Date"] }); vi.setSystemTime(AGORA);
  vi.stubGlobal("fetch", vi.fn(async (url: string, init?: RequestInit) => {
    chamadas.push({ url, init });
    return new Response(JSON.stringify({ valor: null }), { status: 200, headers: { "Content-Type": "application/json" } });
  }));
});
afterEach(() => { act(() => root?.unmount()); caixa?.remove(); vi.useRealTimers(); vi.unstubAllGlobals(); document.body.innerHTML = ""; });

const esperar = () => act(async () => { for (let i = 0; i < 4; i++) await new Promise((r) => setTimeout(r, 0)); });
const $ = <T extends Element = HTMLElement>(sel: string) => document.querySelector(sel) as T | null;
const $$ = (sel: string) => [...document.querySelectorAll(sel)] as HTMLElement[];
const txt = (el: Element | null) => (el?.textContent ?? "").replace(/\s+/g, " ").trim();
const clicar = async (el: Element | null) => { expect(el).not.toBeNull(); await act(async () => { (el as HTMLElement).click(); }); await esperar(); };
const digitar = async (el: HTMLInputElement | null, v: string) => {
  expect(el).not.toBeNull();
  await act(async () => { Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(el, v); el!.dispatchEvent(new Event("input", { bubbles: true })); });
  await esperar();
};
const ultimaUrl = () => String(nav.replace.mock.calls.at(-1)?.[0] ?? "");

const OS1 = {
  id: "os1", numero: "OS-1", chamadoNumero: null, origem: "INTERNA", cliente: "Hospital Santa Clara", clienteLogo: null, unidade: "Bloco B",
  endereco: "Rua A, 10 — Centro, Goiânia/GO", descricao: "Trocar o compressor", marcadores: [{ nome: "Garantia", cor: "#16a34a" }, { nome: "Urgente", cor: "#dc2626" }, { nome: "VIP", cor: "#2563eb" }],
  responsavel: "Ana", atividades: 1, tecnicos: [], status: "ABERTA", estagio: "ABERTA", prioridade: "NORMAL", criadoEm: "2026-11-02T12:00:00.000Z",
  previsaoConclusao: null, prazo: null, prazoProprio: false, prazoSituacao: "SEM_PRAZO", prazoTexto: "Sem prazo", atrasoJustificado: null,
};
const OPCOES = { clientes: [], usuarios: [], tiposOs: [], contratos: [], ufs: ["GO", "SP"], marcadores: [{ value: "m1", label: "Garantia", cor: "#16a34a" }] };

/** Desenha de novo a mesma tela (o endereço muda sem remontar, como na navegação do Next) */
let desenhar: () => void = () => {};
/** Quem está vendo a lista (o padrão é o administrador) */
let papel = "ADMIN";
let perms: ReturnType<typeof permissoesTotais> | null = null;
async function montar(qs = "", ordens: unknown[] = [OS1], extras: Record<string, unknown> = {}) {
  nav.qs = qs;
  if (root) { act(() => root.unmount()); caixa.remove(); }
  const [{ OrdensListaClient }, { PermissoesProvider }, { periodoTela }, { SelecaoMassaProvider }] = await Promise.all([
    import("@/components/ordens/ordens-lista-client"), import("@/components/providers/permissoes-provider"), import("@/lib/periodo"), import("@/components/acoes-massa/selecao"),
  ]);
  const periodo = periodoTela(periodoOrdens(Object.fromEntries(new URLSearchParams(qs).entries()), AGORA));
  caixa = document.createElement("div"); document.body.appendChild(caixa); root = createRoot(caixa);
  desenhar = () => root.render(createElement(PermissoesProvider, { role: papel, permissoes: perms ?? permissoesTotais(), children:
    createElement(SelecaoMassaProvider as any, { entidade: "ordens", idsPagina: (ordens as { id: string }[]).map((o) => o.id), total: ordens.length, children:
      createElement(OrdensListaClient as any, { ordens, total: ordens.length, pagina: 1, porPagina: 50, periodo, opcoes: OPCOES, ...extras }),
    }),
  }));
  await act(async () => { desenhar(); });
  await esperar();
}

describe("lista de OS igual ao Field", () => {
  it("equipe da OS (anotação do Edione): com foto, a foto no lugar da bolinha da cor; sem foto, a cor", async () => {
    await montar("", [
      { ...OS1, id: "osF", numero: "OS-2001", equipes: [{ id: "eqN", nome: "Equipe Norte", cor: "#0EA5E9", foto: "/api/equipes/eqN/foto?v=7" }] },
      { ...OS1, id: "osC", numero: "OS-2002", equipes: [{ id: "eqS", nome: "Equipe Sul", cor: "#16a34a", foto: null }] },
    ]);
    const [comFoto, semFoto] = [...document.querySelectorAll("[data-equipes-os]")].slice(-2);
    expect(comFoto.querySelector("img[data-foto-equipe-os]")!.getAttribute("src")).toBe("/api/equipes/eqN/foto?v=7");
    expect(comFoto.textContent).toContain("Equipe Norte");
    expect(semFoto.querySelector("img")).toBeNull();
    expect((semFoto.querySelector("span[aria-hidden]") as HTMLElement).style.backgroundColor).toBeTruthy();
  });

  it("o alto da lista (cabeçalho padrão): busca, Filtrar, Mais ações › Exportar e Nova OS; Colunas na barra da tabela; sem Atualizar", async () => {
    await montar("status=ABERTA");
    const topo = $("[data-cabecalho-lista]")!;
    expect(txt(topo.querySelector("h1"))).toBe("Ordens de serviço");
    expect(topo.querySelector("[data-busca-lista] [data-busca]")).not.toBeNull();
    expect(txt(topo.querySelector("[data-abrir-filtros]"))).toContain("Filtrar");
    expect(topo.querySelector("[data-nova-os]")!.getAttribute("href")).toBe("/ordens/nova");
    expect(topo.querySelector("[data-colunas-menu]")).toBeNull(); // o "Colunas" mora na barra da própria tabela
    expect($("[data-colunas-menu]")).not.toBeNull();
    expect($("[data-atualizar-lista]")).toBeNull();
    await clicar(topo.querySelector("[data-mais-acoes]"));
    expect($("[data-menu-acoes] [data-exportar-lista]")!.getAttribute("href")).toBe("/api/ordens/export?status=ABERTA");
    // o filtro aplicado vira etiqueta com X
    expect(txt($('[data-etiqueta-filtro="status"]'))).toBe("Status: Aberta");
    expect($("[data-mais-filtros]")).toBeNull();
  });

  it("os filtros rápidos viram contadores na barra da tabela (só os que têm contagem), com o período ao lado; ligados, viram etiqueta", async () => {
    const extras = { semAgendamento: 3, orcamentoAFazer: 0, materialConferir: 2, resumoPedido: { quantidade: 4, total: 2050, conferir: 0 } };
    await montar("", [OS1], extras);
    // a mesma faixa no celular e na tabela do desktop: a última é a da tabela
    const barra = $$("[data-contadores-lista]").at(-1)!;
    const ids = [...barra.querySelectorAll("[data-contador]")].map((b) => b.getAttribute("data-contador")!.split("-")[0]);
    expect(ids).toEqual(["pedido", "agenda", "material"]); // sem o "Pedido recebido — conferir" e sem o "Orçamento a fazer" (zero)
    expect(txt(barra.querySelector('[data-contador^="pedido-"]'))).toBe("4Aguardando pedido · R$ 2.050,00");
    expect($$("[data-periodo] [data-mes-rotulo]").length).toBeGreaterThan(0);
    await clicar(barra.querySelector('[data-contador^="agenda-"]'));
    expect(ultimaUrl()).toMatch(/[?&]agenda=/);
    // ligado: a etiqueta com X, e "Limpar filtros" tira o atalho junto com os filtros
    const agenda = new URL(`http://x${ultimaUrl()}`).searchParams.get("agenda")!;
    await montar(`agenda=${agenda}&status=ABERTA`, [OS1], extras);
    expect($$("[data-etiqueta-filtro]").map(txt)).toEqual(["Status: Aberta", "Sem agendamento"]);
    expect($$("[data-periodo]")).toHaveLength(0); // sem agendamento, o período não vale
    await clicar($("[data-limpar-filtros]"));
    expect(ultimaUrl()).toBe("/ordens?");
  });

  it("a busca que chega pelo endereço depois de abrir (filtros lembrados, link) aparece no campo", async () => {
    await montar("");
    const campo = () => $<HTMLInputElement>("[data-busca-lista] [data-busca]")!;
    expect(campo().value).toBe("");
    nav.qs = "busca=Hotel";
    await act(async () => { desenhar(); });
    await esperar();
    expect(campo().value).toBe("Hotel");
  });

  it("colunas novas: Localização à vista; Endereço, Descrição e Marcadores ligam em Colunas; o lápis Editar abre a OS", async () => {
    await montar();
    expect(txt($("[data-localizacao-os]"))).toBe("Bloco B");
    expect($("[data-endereco-os]")).toBeNull();
    await clicar($("[data-colunas-menu]"));
    // Pesquisar coluna e Todas as colunas (como no Field)
    await digitar($<HTMLInputElement>("[data-pesquisar-coluna]"), "ender");
    expect($$("[data-coluna-opcao]").map((b) => b.getAttribute("data-coluna-opcao"))).toEqual(["endereco"]);
    await digitar($<HTMLInputElement>("[data-pesquisar-coluna]"), "xyz");
    expect($("[data-sem-coluna]")).not.toBeNull();
    await digitar($<HTMLInputElement>("[data-pesquisar-coluna]"), "");
    expect($("[data-todas-colunas]")!.getAttribute("aria-checked")).toBe("false");
    await clicar($("[data-todas-colunas]"));
    expect(txt($("[data-endereco-os]"))).toBe("Rua A, 10 — Centro, Goiânia/GO");
    expect(txt($("[data-descricao-os]"))).toBe("Trocar o compressor");
    expect($("[data-marcadores-lista]")!.getAttribute("title")).toBe("Garantia, Urgente, VIP");
    expect(txt($("[data-marcadores-lista]"))).toContain("+1");
    expect($("[data-todas-colunas]")!.getAttribute("aria-checked")).toBe("true");
    // de novo: só as obrigatórias
    await clicar($("[data-todas-colunas]"));
    expect($("[data-localizacao-os]")).toBeNull();
    const editar = $<HTMLAnchorElement>("[data-editar-os-lista]")!;
    expect(editar.getAttribute("href")).toBe("/ordens/os1");
    expect(editar.getAttribute("aria-label")).toBe("Editar a OS-1");
  });

  it("sem ordens.editar (robô de permissões, PERM-01): no lugar do lápis, Abrir a OS", async () => {
    papel = "OPERADOR";
    perms = permissoesTotais();
    perms.ordens.editar = false;
    try {
      await montar();
      expect($("[data-editar-os-lista]")).toBeNull();
      const abrir = $<HTMLAnchorElement>("[data-abrir-os-lista]")!;
      expect(abrir.getAttribute("href")).toBe("/ordens/os1");
      expect(abrir.getAttribute("aria-label")).toBe("Abrir a OS-1");
    } finally { papel = "ADMIN"; perms = null; }
  });

  it("gaveta Filtros: sem aviso fixo (17/12, OP M8: a explicação fica no ⓘ do título), Pesquisar filtros, os filtros do Field primeiro, cada um vale na hora e sai pelo X", async () => {
    await montar();
    await clicar($("[data-abrir-filtros]"));
    expect($("[data-aviso-filtros]")).toBeNull();
    const ordem = $$("[data-cartao-filtro]").map((c) => c.getAttribute("data-cartao-filtro"));
    expect(ordem.slice(0, 9)).toEqual(["numero", "descricao", "tipoOsId", "marcadorId", "abertura", "solicitacao", "status", "clienteId", "marcadorClienteId"]); // a ordem do Field (lote F3; o marcador do cliente é do F4)
    await digitar($<HTMLInputElement>("[data-pesquisar-filtros]"), "estado");
    expect($$("[data-cartao-filtro]").map((c) => c.getAttribute("data-cartao-filtro"))).toEqual(["uf"]);
    await digitar($<HTMLInputElement>("[data-pesquisar-filtros]"), "nada disso");
    expect(txt($("[data-sem-filtro]"))).toContain("Nenhum resultado para “nada disso”.Limpar pesquisa");
    await digitar($<HTMLInputElement>("[data-pesquisar-filtros]"), "");
    await clicar($("[data-filtro-uf=GO]"));
    expect(ultimaUrl()).toBe("/ordens?uf=GO");
    await clicar($("[data-filtro-marcador=Garantia]"));
    expect(ultimaUrl()).toBe("/ordens?marcadorId=m1");
    // recolher e abrir o cartão
    await clicar($("[data-recolher-filtro=cep]"));
    expect($("[data-corpo-filtro=cep]")).toBeNull();
    await clicar($("[data-recolher-filtro=cep]"));
    expect($("[data-corpo-filtro=cep]")).not.toBeNull();
    // com filtro ligado: o X tira só ele; "Limpar filtros" do rodapé tira todos e a busca
    await montar("uf=GO&cep=74000&busca=x");
    expect(txt($("[data-filtros-ativos]"))).toBe("2");
    await clicar($("[data-abrir-filtros]"));
    await clicar($("[data-tirar-filtro=uf]"));
    expect(ultimaUrl()).toBe("/ordens?cep=74000&busca=x");
    await clicar($("[data-limpar-gaveta]"));
    expect(ultimaUrl()).toBe("/ordens?");
    // sem nada ligado, "Limpar filtros" fica apagado e diz por quê
    await montar();
    await clicar($("[data-abrir-filtros]"));
    const limpar = $<HTMLButtonElement>("[data-limpar-gaveta]")!;
    expect(limpar.disabled).toBe(true);
    expect(limpar.title).toBe("Nenhum filtro aplicado");
  });

  it("a estrela guarda o favorito da pessoa (navegador e servidor) e sobe o filtro para o topo", async () => {
    await montar();
    await clicar($("[data-abrir-filtros]"));
    const ordem = () => $$("[data-cartao-filtro]").map((c) => c.getAttribute("data-cartao-filtro"));
    const antes = ordem();
    await clicar($("[data-favoritar-filtro=cep]"));
    expect($("[data-favoritar-filtro=cep]")!.getAttribute("aria-pressed")).toBe("true");
    const put = chamadas.find((c) => c.init?.method === "PUT")!;
    expect(put.url).toBe("/api/preferencias/filtros:ordens");
    expect(JSON.parse(String(put.init!.body))).toEqual({ favoritos: ["cep"] });
    expect(ordem()).toEqual(["cep", ...antes.filter((x) => x !== "cep")]);
    await clicar($("[data-favoritar-filtro=cep]"));
    expect(ordem()).toEqual(antes);
  });

  it("Salvos: sem filtro ligado, o marcador fica apagado e a aba diz que não há nenhum", async () => {
    await montar();
    await clicar($("[data-abrir-filtros]"));
    const salvar = $<HTMLButtonElement>("[data-salvar-filtros]")!;
    expect([salvar.disabled, salvar.title]).toEqual([true, "Nenhum filtro aplicado"]);
    await clicar($$("button").find((b) => txt(b) === "Salvos")!);
    expect(txt($("[data-sem-salvos]"))).toBe("Nenhum filtro salvo.");
  });

  it("Salvos: os filtros ligados vão com nome para o servidor, junto com a estrela; remover tira da lista", async () => {
    await montar("descricao=compressor");
    await clicar($("[data-abrir-filtros]"));
    await clicar($("[data-salvar-filtros]"));
    await digitar($("[data-campo-nome-filtros]"), "Compressores");
    await clicar($("[data-confirmar-salvar-filtros]"));
    const put = chamadas.filter((c) => c.init?.method === "PUT").at(-1)!;
    expect(JSON.parse(String(put.init!.body))).toEqual({ favoritos: [], salvos: [{ nome: "Compressores", params: { descricao: "compressor" } }] });
    expect($$("[data-filtro-salvo]").map((x) => txt(x))).toEqual(["Compressores"]);
    await clicar($("[data-remover-salvo]"));
    expect($("[data-sem-salvos]")).toBeTruthy();
  });

  it("Salvos: o período vai junto (Este mês continua sendo o mês corrente) e o filtro pode ser o de abertura da lista", async () => {
    const { mesAtual, doFiltroSalvo } = await import("@/lib/periodo");
    const { queryDoAbrirCom, chaveLocalFiltros } = await import("@/lib/preferencias");
    const mes = mesAtual();
    await montar(`descricao=compressor&mes=${mes}`);
    await clicar($("[data-abrir-filtros]"));
    await clicar($("[data-salvar-filtros]"));
    await digitar($("[data-campo-nome-filtros]"), "Compressores do mês");
    await clicar($("[data-confirmar-salvar-filtros]"));
    const ultimo = () => JSON.parse(String(chamadas.filter((c) => c.init?.method === "PUT").at(-1)!.init!.body));
    const salvo = { nome: "Compressores do mês", params: { descricao: "compressor", periodo: "mes" } };
    expect(ultimo()).toEqual({ favoritos: [], salvos: [salvo] });
    expect(doFiltroSalvo(salvo.params, new Date("2027-01-10T12:00:00Z"))).toEqual({ descricao: "compressor", mes: "2027-01" });
    const alfinete = () => $("[data-abrir-com]")!;
    expect(alfinete().getAttribute("aria-pressed")).toBe("false");
    await clicar(alfinete());
    expect(ultimo()).toEqual({ favoritos: [], salvos: [salvo], abrirCom: "Compressores do mês" });
    expect(alfinete().getAttribute("aria-pressed")).toBe("true");
    const local = Object.keys(localStorage).find((k) => k.startsWith(chaveLocalFiltros("ordens")))!;
    expect(queryDoAbrirCom(localStorage.getItem(local))).toBe(`descricao=compressor&mes=${mes}`);
    // Removido o filtro, a lista volta a abrir no padrão
    await clicar($("[data-remover-salvo]"));
    expect(ultimo()).toEqual({ favoritos: [], salvos: [] });
  });
});

describe("filtros novos no servidor e a chave dos favoritos", () => {
  it("descrição, marcador, abertura, estado, localização e CEP viram condições da consulta", () => {
    const w = whereOrdens("e1", { descricao: "compressor", marcadorId: "m1,m2", criadoDe: "2026-11-01", criadoAte: "2026-11-30", uf: "GO,SP", localizacao: "bloco", cep: "74000-100", periodo: "todos" }, AGORA);
    expect(w.descricao).toEqual({ contains: "compressor", mode: "insensitive" });
    expect(w.marcadores).toEqual({ some: { marcadorId: { in: ["m1", "m2"] } } });
    expect(w.criadoEm.gte.toISOString()).toBe("2026-11-01T03:00:00.000Z");
    expect(w.criadoEm.lt.toISOString()).toBe("2026-12-01T03:00:00.000Z");
    expect(w.unidade.estado).toEqual({ in: ["GO", "SP"] });
    expect(w.unidade.nome).toEqual({ contains: "bloco", mode: "insensitive" });
    expect(w.unidade.OR).toEqual([{ cep: { contains: "74000100" } }, { cep: { contains: "74000-100" } }]);
    expect(whereOrdens("e1", {}, AGORA).unidade).toBeUndefined();
  });
  it("a chave filtros:<tela> só aceita ids de texto, sem repetir", () => {
    expect(CHAVE_FILTROS.test("filtros:ordens")).toBe(true);
    expect(CHAVE_FILTROS.test("filtros:../x")).toBe(false);
    expect(lerFiltrosFavoritos({ favoritos: ["cep", "cep", "uf"] })).toEqual({ favoritos: ["cep", "uf"] });
    expect(lerFiltrosFavoritos({ favoritos: [1] })).toEqual({ favoritos: [] });
    expect(lerFiltrosFavoritos(null)).toEqual({ favoritos: [] });
    const comSalvo = { favoritos: ["cep"], salvos: [{ nome: "Goiás", params: { uf: "GO" } }] };
    expect(lerFiltrosFavoritos(comSalvo)).toEqual(comSalvo);
    expect(lerFiltrosFavoritos({ favoritos: ["cep"], salvos: [{ nome: "", params: {} }] })).toEqual({ favoritos: [] });
  });
});
