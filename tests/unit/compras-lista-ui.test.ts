// @vitest-environment happy-dom
/**
 * COMPRAS como no Conta Azul: os botões do topo, a busca no período, a faixa por tipo de movimento, a barra da seleção
 * sempre à vista com Excluir, o ícone de enviar e o Ações de cada linha, e o pedido recorrente na mesma lista.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { periodoTela, lerPeriodo } from "@/lib/periodo";
import { permissoesTotais } from "@/lib/permissoes";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;

const nav = vi.hoisted(() => ({ replace: vi.fn(), push: vi.fn(), refresh: vi.fn(), qs: "" }));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: nav.push, refresh: nav.refresh, replace: nav.replace, back: () => {}, prefetch: () => {} }),
  usePathname: () => "/compras/pedidos", useSearchParams: () => new URLSearchParams(nav.qs),
}));
vi.mock("next-auth/react", () => ({ useSession: () => ({ data: { user: { id: "u1", role: "ADMIN", permissoes: permissoesTotais() } }, status: "authenticated" }) }));

let root: Root, caixa: HTMLDivElement;
const chamadas: { url: string; metodo: string }[] = [];
let recusa: Record<string, string> = {};
beforeEach(() => {
  nav.replace.mockClear(); nav.push.mockClear(); nav.qs = ""; localStorage.clear(); chamadas.length = 0; recusa = {};
  vi.stubGlobal("fetch", vi.fn(async (url: string, o?: RequestInit) => {
    chamadas.push({ url: String(url), metodo: o?.method ?? "GET" });
    const erro = Object.entries(recusa).find(([id]) => String(url).endsWith(id))?.[1];
    return new Response(JSON.stringify(erro ? { erro } : { valor: null, ok: true }), { status: erro ? 409 : 200, headers: { "Content-Type": "application/json" } });
  }));
});
afterEach(() => { act(() => root?.unmount()); caixa?.remove(); vi.unstubAllGlobals(); document.body.innerHTML = ""; });

const esperar = () => act(async () => { for (let i = 0; i < 8; i++) await new Promise((r) => setTimeout(r, 0)); });
const $ = (sel: string) => document.querySelector(sel) as HTMLElement | null;
const $$ = (sel: string) => [...document.querySelectorAll(sel)] as HTMLElement[];
const txt = (el: Element | null | undefined) => (el?.textContent ?? "").replace(/\s+/g, " ").trim();
const clicar = async (el: Element | null | undefined) => { expect(el).toBeTruthy(); await act(async () => { (el as HTMLElement).click(); }); await esperar(); };
const ultimaUrl = () => String(nav.replace.mock.calls.at(-1)?.[0] ?? "");

const linha = (n: number, d: Record<string, unknown> = {}) => ({
  id: `c${n}`, numero: `PCI-${n}`, status: "SOLICITADO", statusEm: "2026-12-01T12:00:00Z", movimento: "PEDIDO", tipoCompra: "PRODUTO", data: "2026-12-01", previsao: "2026-12-10",
  notas: [], fornecedor: { nome: "Frigelar", email: "v@f.com", telefone: null }, valor: 1234.5, itens: "Filtro (2 un)", origem: null, motivo: "Reposição", comprador: null, tokenPublico: "t",
  podeAlterar: true, podeReceber: true, podeEnviar: true, podeDuplicar: true, podeExcluir: true, ...d,
});
const regra = { id: "r1", nome: "Filtros do mês", fornecedor: { id: "f1", nome: "Frigelar" }, compradorId: null, motivo: null, observacao: null, frequencia: "MENSAL", intervalo: 1, proximaEm: "2027-01-05", fimEm: null, ativo: true, itens: [{ descricao: "Filtro", quantidade: 2, unidade: "un", valorEstimado: 10 }] };
const FAIXAS = { COTACAO: 0, RECORRENTE: 1, PEDIDO: 1, COMPRA: 1, CANCELADA: 0, TODOS: 3 };

async function montar(props: Record<string, unknown> = {}) {
  const { ListaCompras } = await import("@/components/compras/lista-compras");
  const { AvisosProvider } = await import("@/components/ui/avisos").then((m: any) => ({ AvisosProvider: m.Avisos ?? m.AvisosHost ?? m.HostAvisos ?? null }));
  caixa = document.createElement("div"); document.body.appendChild(caixa); root = createRoot(caixa);
  const tela = createElement(ListaCompras, {
    linhas: [linha(1), linha(2, { movimento: "COMPRA", status: "CONCLUIDO", podeReceber: false, notas: [{ id: "n1", numero: "4571", serie: "1" }, { id: "s1", numero: "6622", serie: "5", servico: true }] })], regras: [regra], faixas: FAIXAS, faixa: "TODOS",
    total: 3, pagina: 1, porPagina: 25, periodo: periodoTela(lerPeriodo({ mes: "2026-12" }, new Date("2026-12-23T12:00:00Z"))), q: "", hoje: "2026-12-23",
    compradores: [{ id: "u1", nome: "Rui" }], podeCriar: true, podeImportar: true, verRecebidas: true, ...props,
  } as any);
  await act(async () => { root.render(AvisosProvider ? createElement("div", null, tela, createElement(AvisosProvider as any)) : tela); });
  await esperar();
}
const abrirMenu = async (el: Element | null | undefined) => { await clicar(el); return $$("[role=menuitem]").map(txt); };

describe("Compras: o alto da lista", () => {
  it("Nova compra abre Compra, Pedido e Cotação; Gerar compra pela nota tem os dois caminhos", async () => {
    await montar();
    expect(txt($("[data-cabecalho-lista] h1"))).toBe("Compras");
    expect($("[data-nova-compra]")?.getAttribute("href")).toBe("/compras/pedidos/novo?movimento=COMPRA");
    const topo = $("[data-cabecalho-lista]")!;
    await clicar(topo.querySelector("[data-novo-opcoes], [data-novo-mais]") ?? [...topo.querySelectorAll("button")].find((b) => /Nova compra/.test(b.getAttribute("aria-label") ?? "")));
    expect($$("[role=menuitem]").map((m) => [txt(m), m.getAttribute("href")])).toEqual([
      ["Compra", "/compras/pedidos/novo?movimento=COMPRA"], ["Pedido de compra", "/compras/pedidos/novo?movimento=PEDIDO"], ["Cotação de compra", "/compras/pedidos/novo?movimento=COTACAO"]]);
    await act(async () => { document.body.dispatchEvent(new MouseEvent("mousedown", { bubbles: true })); }); await esperar();
    await clicar([...topo.querySelectorAll("button")].find((b) => txt(b) === "Gerar compra pela nota"));
    expect($$("[role=menuitem]").map(txt)).toEqual(expect.arrayContaining(["Importar automaticamente", "Importar XML manualmente"]));
  });

  it("sem Compras › gerenciar e sem Estoque: nem Nova compra, nem nota, nem seleção", async () => {
    await montar({ podeCriar: false, podeImportar: false, linhas: [linha(1, { podeAlterar: false, podeReceber: false, podeEnviar: false, podeDuplicar: false, podeExcluir: false })] });
    expect($("[data-nova-compra]")).toBeNull();
    expect(document.body.textContent).not.toContain("Gerar compra pela nota");
    expect($("[data-excluir-marcadas]")).toBeNull();
    expect($("[data-linha='c1'] [data-enviar-linha]")).toBeNull();
  });

  it("a faixa filtra pelo movimento e Todos limpa", async () => {
    await montar();
    const parte = (r: string) => $$("[data-lista-compras] button").find((b) => txt(b).startsWith(r));
    await clicar(parte("Pedido recorrente"));
    expect(ultimaUrl()).toContain("mov=recorrente");
    await clicar(parte("Todos"));
    expect(ultimaUrl()).not.toContain("mov=");
  });
});

describe("Compras: a tabela", () => {
  it("as colunas do Conta Azul e as linhas, com o recorrente primeiro", async () => {
    await montar();
    const t = $("[data-tabela-pedidos]")!;
    const cab = [...t.querySelectorAll("thead th")].map(txt).filter(Boolean);
    expect(cab).toEqual(["Selecionar a página", "Nº do pedido", "Compra", "Previsão", "Nº da NF", "Fornecedor", "Tipo", "Valor (R$)", "Tipo de movimento", "Enviar", "Ações"]);
    expect([...t.querySelectorAll("tbody tr")].map((r) => r.getAttribute("data-recorrente") ?? r.getAttribute("data-linha"))).toEqual(["r1", "c1", "c2"]);
    expect(txt($("[data-linha='c1'] [data-valor]"))).toBe("1.234,50");
    expect(txt($("[data-linha='c2'] [data-notas]"))).toBe("NF-e 4571-1, Série 5 / NFS-e 6622");
    expect($$("[data-tabela-pedidos] [data-movimento-linha]").map(txt)).toEqual(["Pedido recorrente", "Pedido de compra", "Compra"]);
  });

  it("Ações da linha: Editar, Receber, Clonar e Excluir; da compra recebida, sem Receber", async () => {
    await montar();
    expect(await abrirMenu($("[data-linha='c1'] [aria-label='Ações de PCI-1']"))).toEqual(["Editar", "Receber", "Clonar", "Excluir"]);
    expect($("[data-item='receber']")?.getAttribute("href")).toBe("/compras/pedidos/c1?receber=1");
    await clicar($("[data-linha='c1'] [aria-label='Ações de PCI-1']"));
    expect(await abrirMenu($("[data-linha='c2'] [aria-label='Ações de PCI-2']"))).toEqual(["Editar", "Clonar", "Excluir"]);
  });

  it("o recorrente tem Editar, Clonar e Excluir; Clonar abre a cópia e Excluir pergunta e apaga só a regra", async () => {
    await montar();
    const acoes = () => $("[data-recorrente='r1'] [aria-label='Ações de Filtros do mês']");
    expect(await abrirMenu(acoes())).toEqual(["Editar", "Clonar", "Gerar pedido agora", "Pausar", "Excluir"]);
    await clicar($("[data-item='clonar']"));
    expect(($("[data-editor-recorrencia='novo'] [data-campo-recorrencia='nome']") as HTMLInputElement).value).toBe("Filtros do mês (cópia)");
    await clicar($$("[data-editor-recorrencia] button").find((b) => txt(b) === "Cancelar"));
    await abrirMenu(acoes());
    await clicar($("[data-excluir-recorrente]"));
    expect(document.body.textContent).toContain("Os pedidos já gerados continuam na lista.");
    await clicar($$("button").find((b) => txt(b) === "Excluir" && !b.hasAttribute("data-excluir-marcadas")));
    expect(chamadas).toContainEqual({ url: "/api/compras/recorrentes/r1", metodo: "DELETE" });
  });

  it("enviar: E-mail vale; WhatsApp sem telefone fica desligado com o motivo", async () => {
    await montar();
    await clicar($("[data-linha='c1'] [data-enviar-linha]"));
    expect($("[data-item='enviar-whatsapp']")?.hasAttribute("data-desabilitado")).toBe(true);
    await clicar($("[data-item='enviar-email']"));
    expect(chamadas).toContainEqual({ url: "/api/pedidos-compra/c1/enviar", metodo: "POST" });
  });

  it("sem filtro, nada fica embaixo da barra; no celular os seis quadros ficam à vista, três por linha", async () => {
    await montar();
    const barra = $("[data-barra-filtros]")!;
    expect(barra.firstElementChild!.contains($("[data-limpar-filtros]"))).toBe(true);
    expect(barra.children[1].classList.contains("hidden")).toBe(true);
    expect($$("[data-faixa-quantidade] [data-card]").map((b) => b.dataset.card)).toEqual(["COTACAO", "RECORRENTE", "PEDIDO", "COMPRA", "CANCELADA", "TODOS"]);
    expect($("[data-faixa-quantidade] [data-cards]")!.className).toContain("max-md:grid-cols-3");
  });

  it("a barra da seleção está sempre à vista; Excluir liga com algo marcado", async () => {
    await montar();
    expect(document.body.textContent).toContain("0 registros selecionados");
    const excluir = () => $("[data-excluir-marcadas]") as HTMLButtonElement;
    expect(excluir().disabled || excluir().getAttribute("aria-disabled") === "true").toBe(true);
    await clicar($("[data-linha='c1'] input[type=checkbox]"));
    expect(document.body.textContent).toContain("1 registro selecionado");
    expect(excluir().disabled || excluir().getAttribute("aria-disabled") === "true").toBe(false);
    await clicar($("[data-recorrente='r1'] input[type=checkbox]"));
    expect(document.body.textContent).toContain("2 registros selecionados");
  });

  it("mês sem compra oferece todo o período", async () => {
    await montar({ linhas: [], regras: [], total: 0 });
    expect(document.body.textContent).toContain("Nenhuma compra em dezembro");
    await clicar($("[data-ver-todo-periodo]"));
    expect(ultimaUrl()).toContain("periodo=todos");
  });

  it("a nota sem pedido: sem número, a NF-e abre a nota, e não entra na seleção", async () => {
    await montar({ linhas: [linha(9, { id: "nf9", numero: "", avulsa: true, movimento: "COMPRA", status: "CONCLUIDO", notas: [{ id: "nf9", numero: "8821", serie: "1" }], podeAlterar: false, podeReceber: false, podeEnviar: false, podeDuplicar: false, podeExcluir: false })] });
    const l = $("[data-linha=nf9]")!;
    expect([...l.querySelectorAll("a")].map((a) => [txt(a), a.getAttribute("href")])).toContainEqual(["NF-e 8821-1", "/estoque/notas/nf9"]);
    expect(l.querySelector("input[type=checkbox]")).toBeNull();
    expect(txt($("[data-cartao=nf9]"))).toContain("NF-e 8821-1");
    expect(document.querySelector('[href="/compras/pedidos/nf9"]')).toBeNull();
  });

  it("a nota sem pedido é compra: Editar, Clonar e Excluir nas Ações, com as da nota; Excluir desfaz o lançamento (633)", async () => {
    const nota = (k: string, d: Record<string, unknown> = {}) => linha(9, { id: k, numero: "", avulsa: true, podeDevolver: true, movimento: "COMPRA", status: "CONCLUIDO", notas: [{ id: k, numero: "8821", serie: "1" }], podeReceber: false, podeEnviar: false, ...d });
    await montar({ regras: [], linhas: [nota("nf9"), nota("nf8", { podeDevolver: false, podeAlterar: false, podeDuplicar: false, podeExcluir: false })] });
    for (const onde of ["[data-linha=nf9]", "[data-cartao=nf9]"]) {
      await clicar($(`${onde} [aria-label="Ações da NF-e 8821-1"]`));
      expect([...document.querySelectorAll("[role=menuitem]")].map((i) => [txt(i), i.getAttribute("href")])).toEqual([
        ["Editar", "/compras/pedidos/novo?nota=nf9"], ["Clonar", "/compras/pedidos/novo?clonarNota=nf9"],
        ["Abrir a nota", "/estoque/notas/nf9"], ["Devolver ao fornecedor", "/estoque/notas/nf9?devolver=1"],
        ["Baixar PDF", "/api/compras/notas/nf9/danfe"], ["Baixar XML", "/api/compras/notas/nf9/xml"], ["Excluir", null],
      ]);
      await clicar($(`${onde} [aria-label="Ações da NF-e 8821-1"]`));
    }
    // Sem caixa de marcar (linha 745, como era): a nota só se exclui uma a uma, no Ações
    expect($("[data-linha=nf9] input[type=checkbox]")).toBeNull();
    expect($("[data-cartao=nf9] input[type=checkbox]")).toBeNull();
    const pagina = $("thead input[type=checkbox]") as HTMLInputElement | null;
    if (pagina && !pagina.disabled) await clicar(pagina);
    expect(document.body.textContent).toContain("0 registros selecionados");
    await clicar($("[data-linha=nf9] [aria-label='Ações da NF-e 8821-1']"));
    await clicar($("[data-item='excluir']"));
    expect(document.body.textContent).toContain("Excluir NF-e 8821-1?");
    expect(document.body.textContent).toContain("A nota volta a ficar por lançar em Notas de compras.");
    await clicar($$("button").find((b) => txt(b) === "Excluir" && !b.hasAttribute("data-excluir-marcadas")));
    expect(chamadas).toContainEqual({ url: "/api/compras/notas/nf9/lancar", metodo: "DELETE" });
    // Quem não gerencia compras continua só com as ações da nota
    expect(await abrirMenu($('[data-linha=nf8] [aria-label="Ações da NF-e 8821-1"]'))).toEqual(["Abrir a nota", "Baixar PDF", "Baixar XML"]);
  });
});
