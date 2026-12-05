// @vitest-environment happy-dom
/**
 * Pontas soltas do escritório (05/12), PR 2, navegação e casca, na tela (DOM de verdade):
 *  - N3: "Contas a receber" e "Fluxo de caixa" só aparecem no menu com a ação que a página exige;
 *  - N5: o seletor Operacional/Financeiro leva ao primeiro item que a pessoa vê na vista;
 *  - N6: o aviso de NFS-e do sino leva quem só tem Fiscal às Notas fiscais (a medição exige Medições);
 *  - N10: excluir item da OS, tirar equipamento da atividade e excluir o logo do cliente pedem a
 *    confirmação da casa antes (o PMOC e o "Revogar" do aparelho: pmoc-etapa1-ui e push-ui).
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, createElement, type ReactElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { montarPermissoes, permissoesTotais, type Permissoes } from "@/lib/permissoes";
import { completo, faltasEquipamento, paraPendencia, verificarConclusao } from "@/lib/execucao/pendencias";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
Object.defineProperty(window, "innerWidth", { configurable: true, value: 1440 }); // tela larga: o menu lateral abre
vi.setConfig({ testTimeout: 30_000 });
const nav = vi.hoisted(() => ({ push: vi.fn(), refresh: vi.fn(), pathname: "/dashboard" }));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: nav.push, refresh: nav.refresh, replace: () => {}, back: () => {} }),
  usePathname: () => nav.pathname, useSearchParams: () => new URLSearchParams(),
}));
vi.mock("next-auth/react", () => ({ signOut: () => {}, useSession: () => ({ data: null, update: vi.fn() }) }));
/** A confirmação da casa: o teste decide a resposta e guarda o que foi perguntado */
const conf = vi.hoisted(() => ({ perguntas: [] as any[], sim: true }));
vi.mock("@/components/ui/avisos", async (original) => ({
  ...(await original<object>()),
  toast: vi.fn(),
  confirmar: vi.fn(async (o: any) => { conf.perguntas.push(o); return conf.sim; }),
}));

let root: Root | null = null, caixa: HTMLDivElement;
let respostas: Record<string, { status: number; corpo: unknown }> = {};
const chamadas: { url: string; metodo: string }[] = [];

beforeEach(() => {
  chamadas.length = 0; respostas = {}; conf.perguntas.length = 0; conf.sim = true;
  nav.push.mockClear(); nav.pathname = "/dashboard";
  try { localStorage.clear(); } catch { /* sem armazenamento */ }
  vi.stubGlobal("fetch", vi.fn(async (url: string, init: RequestInit = {}) => {
    const metodo = String(init.method ?? "GET");
    chamadas.push({ url, metodo });
    const chave = Object.keys(respostas).filter((k) => { const [m, u] = k.split(" "); return m === metodo && url.startsWith(u); }).sort((a, b) => b.length - a.length)[0];
    const r = chave ? respostas[chave] : { status: 200, corpo: metodo === "GET" ? [] : {} };
    return new Response(JSON.stringify(r.corpo), { status: r.status, headers: { "Content-Type": "application/json" } });
  }));
});
afterEach(() => { if (root) act(() => root!.unmount()); caixa?.remove(); root = null; vi.unstubAllGlobals(); });

const esperar = () => act(async () => { for (let i = 0; i < 10; i++) await new Promise((r) => setTimeout(r, 0)); });
const txt = (el: Element | null | undefined) => (el?.textContent ?? "").replace(/\s+/g, " ").trim();
const $ = <T extends Element = HTMLElement>(sel: string) => caixa.querySelector(sel) as T | null;
const $$ = (sel: string) => [...caixa.querySelectorAll(sel)] as HTMLElement[];
const clicar = async (el: Element | null | undefined) => { expect(el, "elemento a clicar").toBeTruthy(); await act(async () => { (el as HTMLElement).click(); }); await esperar(); };
const botao = (t: string) => $$("button").find((b) => txt(b) === t);
const deletes = () => chamadas.filter((c) => c.metodo === "DELETE").map((c) => c.url);

async function montar(el: ReactElement, permissoes: Permissoes = permissoesTotais(), role = "OPERADOR") {
  const { PermissoesProvider } = await import("@/components/providers/permissoes-provider");
  if (root) { act(() => root!.unmount()); caixa.remove(); }
  caixa = document.createElement("div"); document.body.appendChild(caixa); root = createRoot(caixa);
  await act(async () => { root!.render(createElement(PermissoesProvider, { role, permissoes, children: el })); });
  await esperar();
}
const sessao = (permissoes: Permissoes, role = "OPERADOR") =>
  ({ user: { id: "u1", name: "Ana Teste", email: "ana@exemplo.com", empresaId: "e1", empresaNome: "Clima Fictício", role, permissoes, perfilNome: "Perfil" } }) as any;

/* ═════════════════ N3 e N5: o menu lateral ═════════════════ */
describe("menu lateral", () => {
  async function menu(permissoes: Permissoes, role = "OPERADOR") {
    const { Sidebar } = await import("@/components/layout/sidebar");
    await montar(createElement(Sidebar, { session: sessao(permissoes, role) }), permissoes, role);
  }
  const vistaAtiva = () => $$("button[aria-pressed='true']").map((b) => txt(b));
  /** Todos os links da vista atual, com cada grupo do acordeão aberto */
  async function linksDaVista() {
    const achados = new Set($$("nav a").map((a) => a.getAttribute("href")!));
    for (const g of $$("nav button[aria-expanded]")) {
      if (g.getAttribute("aria-expanded") !== "true") await clicar(g);
      $$("nav a").forEach((a) => achados.add(a.getAttribute("href")!));
    }
    return [...achados];
  }

  it("N3: só com Financeiro › Visualizar, sem 'Contas a receber' nem 'Fluxo de caixa'; com as ações, os dois aparecem", async () => {
    await menu(montarPermissoes({ ordens: ["visualizar"], financeiro: ["visualizar"] }));
    await clicar(botao("Financeiro"));
    const so = await linksDaVista();
    expect(so).toContain("/financeiro");
    expect(so).not.toContain("/financeiro/contas-receber");
    expect(so).not.toContain("/financeiro/fluxo-caixa");

    await menu(montarPermissoes({ ordens: ["visualizar"], financeiro: ["visualizar", "contasReceber", "fluxoCaixa"] }));
    await clicar(botao("Financeiro"));
    expect(await linksDaVista()).toEqual(expect.arrayContaining(["/financeiro", "/financeiro/contas-receber", "/financeiro/fluxo-caixa"]));
  });

  it("N5: com Compras e sem o Financeiro, 'Financeiro' leva a Pedidos de compra e a vista fica no Financeiro", async () => {
    await menu(montarPermissoes({ ordens: ["visualizar"], compras: ["visualizar"] }));
    await clicar(botao("Financeiro"));
    expect(nav.push).toHaveBeenLastCalledWith("/compras/pedidos");
    expect(nav.push).not.toHaveBeenCalledWith("/financeiro");
    // Chegou na página (rota das duas vistas): o menu continua no Financeiro
    nav.pathname = "/compras/pedidos";
    const { Sidebar } = await import("@/components/layout/sidebar");
    const perms = montarPermissoes({ ordens: ["visualizar"], compras: ["visualizar"] });
    const { PermissoesProvider } = await import("@/components/providers/permissoes-provider");
    await act(async () => { root!.render(createElement(PermissoesProvider, { role: "OPERADOR", permissoes: perms, children: createElement(Sidebar, { session: sessao(perms) }) })); });
    await esperar();
    expect(vistaAtiva()).toEqual(["Financeiro"]);
    await clicar(botao("Operacional"));
    expect(nav.push).toHaveBeenLastCalledWith("/dashboard");
  });

  it("N5: com tudo, os destinos continuam o Dashboard financeiro e o Dashboard", async () => {
    await menu(permissoesTotais(), "ADMIN");
    await clicar(botao("Financeiro"));
    expect(nav.push).toHaveBeenLastCalledWith("/financeiro");
    await clicar(botao("Operacional"));
    expect(nav.push).toHaveBeenLastCalledWith("/dashboard");
  });
});

/* ═════════════════ N6: o sino ═════════════════ */
describe("N6: avisos de NFS-e no sino", () => {
  const ALERTAS = {
    total: 4, totalGeral: 4, lidos: [],
    nfseRejeitadas: 1, nfseRejeitadaMedicaoId: "med1",
    nfseAguardando: 2, nfseAguardandoMedicaoId: "med2",
    nfseAutorizadas: 1, nfseAutorizadaMedicaoId: "med3",
  };
  async function sino(permissoes: Permissoes) {
    respostas["GET /api/alertas"] = { status: 200, corpo: ALERTAS };
    const { Header } = await import("@/components/layout/header");
    await montar(createElement(Header, { session: sessao(permissoes) }), permissoes);
    await clicar($("button[title='Alertas']"));
    const link = (rotulo: string) => $$("[data-sino-menu] a").find((a) => txt(a).startsWith(rotulo))?.getAttribute("href");
    return { rejeitadas: link("NFS-e não aceitas"), aguardando: link("NFS-e aguardando a prefeitura"), autorizadas: link("NFS-e autorizadas") };
  }

  it("só Fiscal: as Notas fiscais, no grupo do aviso e em todo o período", async () => {
    expect(await sino(montarPermissoes({ financeiro: ["visualizar", "fiscal"] }))).toEqual({
      rejeitadas: "/financeiro/notas-fiscais?situacao=falha&periodo=todos",
      aguardando: "/financeiro/notas-fiscais?situacao=transmissao&periodo=todos",
      autorizadas: "/financeiro/notas-fiscais?situacao=emitidas&periodo=todos",
    });
  });

  it("Fiscal e Medições: a medição da nota, como antes", async () => {
    expect(await sino(montarPermissoes({ financeiro: ["visualizar", "fiscal", "medicoes"] }))).toEqual({
      rejeitadas: "/financeiro/medicoes/med1", aguardando: "/financeiro/medicoes/med2", autorizadas: "/financeiro/medicoes/med3",
    });
  });
});

/* ═════════════════ N10: confirmação antes de excluir ═════════════════ */
describe("N10: exclusões com a confirmação da casa", () => {
  it("item da OS: pergunta (com as peças que saem junto); 'não' não apaga, 'sim' apaga", async () => {
    const SERVICO = { id: "i1", tipo: "SERVICO", descricao: "Instalação split", quantidade: 1, valorUnitario: 800, valorTotal: 800, executado: false };
    const PECA = { id: "i2", tipo: "PRODUTO", produtoId: "cap", descricao: "Capacitor 35uF", quantidade: 1, valorUnitario: 80, valorTotal: 80, executado: false, materialId: "m9", material: { osItemId: "i1" } };
    const LIVRE = { id: "i3", tipo: "SERVICO", descricao: "Visita técnica", quantidade: 1, valorUnitario: 100, valorTotal: 100, executado: false };
    const { OsOrcamento } = await import("@/components/os/os-orcamento");
    await montar(createElement(OsOrcamento as any, { osId: "os1", itens: [SERVICO, PECA, LIVRE], clienteId: null }));
    const lixeira = (d: string) => $(`button[aria-label="Excluir ${d}"]`);

    conf.sim = false;
    await clicar(lixeira("Visita técnica"));
    expect(conf.perguntas.at(-1)).toMatchObject({ titulo: "Excluir item da OS?", confirmarTexto: "Excluir", perigo: true });
    expect(conf.perguntas.at(-1).mensagem).toBe("Visita técnica sai dos itens desta OS.");
    expect(deletes()).toEqual([]);
    expect(lixeira("Visita técnica")).not.toBeNull();

    await clicar(lixeira("Instalação split"));
    expect(conf.perguntas.at(-1).mensagem).toBe("Instalação split sai dos itens desta OS, com a peça cobrada à parte que veio dele.");
    expect(deletes()).toEqual([]);

    conf.sim = true;
    await clicar(lixeira("Visita técnica"));
    expect(deletes()).toEqual(["/api/ordens/os1/orcamento/i3"]);
    expect(lixeira("Visita técnica")).toBeNull();
  });

  it("equipamento da atividade: pergunta antes de tirar; 'não' não chama o servidor", async () => {
    const BASE = "/api/ordens/os1/atividades/a1";
    const eq: any = {
      vinculoId: "v-eqA", feito: false, observacao: null,
      equipamento: { id: "eqA", titulo: "Split Sala 1", descricao: "Split Sala 1", fabricante: "Marca Fictícia", tag: null, numeroSerie: null, local: "Sala", unidade: "Matriz", ativo: true, tipo: { id: "te1", nome: "Split" } },
      itens: [], respostas: {}, fotos: [], formulario: null,
    };
    eq.faltas = faltasEquipamento(paraPendencia(eq)); eq.completo = completo(eq.faltas);
    respostas[`GET ${BASE}/execucao`] = { status: 200, corpo: {
      atividade: { id: "a1", titulo: "Preventiva", status: "EM_ANDAMENTO", tipoOs: null },
      os: { id: "os1", numero: "OS-0001", status: "EM_ANDAMENTO", clienteId: "c1", unidadeId: "un1" },
      bloqueada: false, equipamentos: [eq], conclusao: verificarConclusao([paraPendencia(eq)]),
    } };
    const { AtividadeEquipamentos } = await import("@/components/os/atividade-equipamentos");
    await montar(createElement(AtividadeEquipamentos, { osId: "os1", atividadeId: "a1", clienteId: "c1", unidadeId: "un1" }));
    const tirar = () => $('[aria-label="Tirar Split Sala 1 da atividade"]');

    conf.sim = false;
    await clicar(tirar());
    expect(conf.perguntas.at(-1)).toMatchObject({ titulo: "Tirar da atividade?", confirmarTexto: "Tirar", perigo: true });
    expect(conf.perguntas.at(-1).mensagem).toContain("Split Sala 1 sai dos equipamentos atendidos nesta atividade.");
    expect(deletes()).toEqual([]);

    conf.sim = true;
    await clicar(tirar());
    expect(deletes()).toEqual([`${BASE}/equipamentos/v-eqA`]);
  });

  it("logo do cliente: pergunta antes de excluir; a falha do servidor aparece na tela", async () => {
    const { LogoUpload } = await import("@/components/forms/logo-upload");
    await montar(createElement(LogoUpload, { clienteId: "c1", logoInicial: "/logo-ficticio.png" }));

    conf.sim = false;
    await clicar(botao("Excluir"));
    expect(conf.perguntas.at(-1)).toMatchObject({ titulo: "Excluir o logo?", confirmarTexto: "Excluir", perigo: true });
    expect(deletes()).toEqual([]);
    expect($("img[alt='Logo']")).not.toBeNull();

    conf.sim = true;
    respostas["DELETE /api/clientes/c1/logo"] = { status: 500, corpo: { erro: "Falha ao excluir o arquivo." } };
    await clicar(botao("Excluir"));
    expect(deletes()).toEqual(["/api/clientes/c1/logo"]);
    expect(txt(caixa)).toContain("Falha ao excluir o arquivo.");
    expect($("img[alt='Logo']")).not.toBeNull();

    respostas["DELETE /api/clientes/c1/logo"] = { status: 200, corpo: { ok: true } };
    await clicar(botao("Excluir"));
    expect($("img[alt='Logo']")).toBeNull();
    expect(txt(caixa)).not.toContain("Falha ao excluir o arquivo.");
  });
});
