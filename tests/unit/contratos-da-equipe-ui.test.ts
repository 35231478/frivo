// @vitest-environment happy-dom
/**
 * OS CONTRATOS DE CADA EQUIPE, na tela: as colunas da lista de Equipes, a gaveta (Dados e Contratos, com o total), Adicionar
 * e Passar para outra equipe com a caixa das OS futuras, a linha "Sem equipe" e a inativação que pede o destino.
 * Se a contagem das OS futuras falha, nada passa: o contrato não muda sem as OS e sem aviso.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, createElement, type ReactElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { montarPermissoes, permissoesTotais, type Permissoes } from "@/lib/permissoes";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
vi.setConfig({ testTimeout: 30_000 });
const refresh = vi.hoisted(() => vi.fn());
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), refresh, replace: vi.fn(), back: vi.fn() }), usePathname: () => "/equipes", useSearchParams: () => new URLSearchParams() }));

let root: Root | null = null, pedidos: any[], falharContagem = false, impactos: any[];
const esperar = (ms = 0) => act(async () => { for (let i = 0; i < 6; i++) await new Promise((r) => setTimeout(r, ms / 6)); });
const txt = (el: Element | null | undefined) => (el?.textContent ?? "").replace(/\s+/g, " ").trim();
const $ = (sel: string) => document.querySelector(sel) as HTMLElement | null;
const $$ = (sel: string) => [...document.querySelectorAll(sel)] as HTMLElement[];
const clicar = async (el: Element | null) => { expect(el, "elemento a clicar").toBeTruthy(); await act(async () => { (el as HTMLElement).click(); }); await esperar(); };
const escolher = async (el: Element | null, valor: string) => { await act(async () => { (el as HTMLSelectElement).value = valor; el!.dispatchEvent(new Event("change", { bubbles: true })); }); await esperar(330); };
async function montar(el: ReactElement, permissoes: Permissoes = permissoesTotais()) {
  const { PermissoesProvider } = await import("@/components/providers/permissoes-provider");
  root = createRoot(document.body.appendChild(document.createElement("div")));
  await act(async () => { root!.render(createElement(PermissoesProvider, { role: "OPERADOR", permissoes, children: el })); });
  await esperar();
}
const c = (id: string, extra: object = {}) => ({ id, numero: id.toUpperCase(), nome: null, cliente: `Cliente ${id} (fictício)`, equipe: "Equipe Norte", locais: ["Sede", "Anexo"], equipamentos: 3, proximaVisita: "2027-01-05", visitasNoMes: 2, ...extra });

const CARGA = [
  { mes: "2027-01", jornada: 9600, visitas: 3, equipamentos: 8, minutos: 2160, semDuracao: 0 },
  { mes: "2027-02", jornada: 8640, visitas: 2, equipamentos: 5, minutos: 0, semDuracao: 2 },
  { mes: "2027-03", jornada: 9600, visitas: 0, equipamentos: 0, minutos: 0, semDuracao: 0 },
];
beforeEach(() => {
  pedidos = []; falharContagem = false; refresh.mockClear();
  impactos = [{ bloqueio: "Esta equipe tem 1 contrato. Escolha para qual equipe ele vai antes de inativar.", avisos: [], contratosDaEquipe: ["ct1"] }, { bloqueio: null, avisos: [] }];
  vi.stubGlobal("fetch", vi.fn(async (entrada: string, init?: RequestInit) => {
    const url = String(entrada), corpo = init?.body ? JSON.parse(String(init.body)) : null;
    if (corpo) pedidos.push(corpo);
    if (url.endsWith("/mover")) {
      if (corpo.simular) return falharContagem ? Response.json({}, { status: 500 }) : Response.json(corpo.levarAtrasadas ? { atrasadas: 2, futuras: 5 } : { n: 4 });
      return Response.json({ contratos: corpo.contratoIds.length, os: corpo.levarFuturas ? 4 : 0, ...(corpo.levarAtrasadas && { visitas: { atrasadas: 2, futuras: 5 } }), ficaram: [] });
    }
    if (url.endsWith("/contratos/ocupacao")) { pedidos.pop(); return Response.json({ ocupacao: [{ nome: "Equipe Norte", meses: [{ mes: "2027-01", antes: 60, depois: 35 }] }, { nome: "Equipe Sul", meses: [{ mes: "2027-01", antes: 90, depois: 115 }] }] }); }
    if (url.includes("/equipe-sugerida")) return Response.json({ sugestao: { equipeId: "s", nome: "Equipe Sul", visitas: 1 } });
    if (url.includes("/impacto")) return Response.json(impactos.length > 1 ? impactos.shift() : impactos[0]);
    if (url.includes("adicionar=1")) return Response.json({ itens: [c("ct8", { equipe: null }), c("ct9", { equipe: "Equipe Sul" })], total: 2 });
    if (url.includes("/sem-equipe/contratos")) return Response.json({ contratos: [c("ct7", { equipe: null, sugestao: { equipeId: "s", nome: "Equipe Sul", visitas: 12 } }), c("ct6", { equipe: null, sugestao: null })] });
    if (url.includes("/contratos")) return Response.json({ contratos: [c("ct1"), c("ct2", { locais: ["Loja"], equipamentos: 1, visitasNoMes: 1, proximaVisita: null })], carga: CARGA });
    if (url.includes("/api/equipes?resumo=1")) return Response.json([{ id: "n", nome: "Norte" }, { id: "s", nome: "Sul" }]);
    if (url === "/api/tecnicos") return Response.json([{ id: "bia", nome: "Bia Alves (fictícia)" }, { id: "caio", nome: "Caio Reis (fictício)" }]);
    return Response.json([]);
  }));
});
afterEach(async () => { await act(async () => root?.unmount()); vi.unstubAllGlobals(); document.body.innerHTML = ""; });

const e = (id: string, extra: object = {}) => ({ id, nome: `Equipe ${id}`, cor: "#0EA5E9", ativa: true, foto: null, lider: "Leo", membros: ["Bia", "Leo"], veiculos: ["AAA1A11"], criadoEm: "2026-12-01T12:00:00.000Z", observacoes: "Atende o centro", contratos: 2, visitas: 3, ...extra });
async function lista(extra: object = {}, permissoes?: Permissoes) {
  const { EquipesListaClient } = await import("@/app/(dashboard)/equipes/equipes-lista-client");
  await montar(createElement(EquipesListaClient, { itens: [e("n")], total: 1, filtros: { q: "", status: "todas", ordem: "nome", dir: "asc", pagina: 1, porPagina: 50 } as any, resumo: { ativas: 1, inativas: 0 }, podeGerenciar: true, veContratos: true, veVisitas: true, semEquipe: 5, podeMover: true, ...extra } as any), permissoes);
}
const equipes = () => $('[data-gaveta-equipe="n"]');

describe("Lista de Equipes", () => {
  it("colunas Contratos e Visitas no mês; clicar na equipe abre Dados, e no número abre Contratos com o total", async () => {
    await lista();
    expect(txt($("thead"))).toContain("Contratos"); expect(txt($("thead"))).toContain("Visitas no mês");
    await clicar($('tr[data-equipe-id="n"] [data-abrir-equipe]'));
    expect(txt(equipes())).toContain("Atende o centro");
    await clicar($('tr[data-equipe-id="n"] [data-abrir-contratos]'));
    await esperar();
    expect(txt($('[data-contrato-da-equipe="ct1"]'))).toContain("Cliente ct1 (fictício)");
    expect(txt($('[data-contrato-da-equipe="ct1"]'))).toContain("05/01/2027");
    const total = txt($("[data-total-contratos]"));
    expect(total).toContain("Total: 2 contratos"); expect(total).toContain("Locais: 3"); expect(total).toContain("Equipamentos: 4"); expect(total).toContain("Visitas no mês: 3");
  });
  it("Sem equipe: N contratos abre a mesma gaveta com eles; quem não vê contratos não vê nada disso", async () => {
    await lista();
    expect(txt($("[data-contratos-sem-equipe]"))).toBe("Sem equipe: 5 contratos");
    await clicar($("[data-contratos-sem-equipe]")); await esperar();
    expect($('[data-gaveta-equipe="sem-equipe"] [data-contrato-da-equipe="ct7"]')).toBeTruthy();
    expect($("[data-adicionar-contratos]")).toBeNull();
    await act(async () => root!.unmount()); document.body.innerHTML = "";
    await lista({ veContratos: false, veVisitas: false, semEquipe: 0, podeMover: false });
    expect(txt($("thead"))).not.toContain("Contratos"); expect($("[data-contratos-sem-equipe]")).toBeNull();
  });
  it("sem permissão de mover: a lista aparece, sem caixas nem botões", async () => {
    await lista({ podeMover: false });
    await clicar($('tr[data-equipe-id="n"] [data-abrir-contratos]')); await esperar();
    expect($('[data-contrato-da-equipe="ct1"]')).toBeTruthy();
    expect($$('[data-aba-contratos] input[type="checkbox"], [data-passar-marcados], [data-adicionar-contratos]')).toEqual([]);
  });
});

describe("Carga", () => {
  it("na lista, a ocupação do mês; na aba Contratos, mês a mês, e sem duração só visitas e equipamentos", async () => {
    await lista({ itens: [e("n", { ocupacao: 23 }), e("s", { ocupacao: null })] });
    expect(txt($("thead"))).toContain("Ocupação do mês");
    expect($$("tr [data-ocupacao]").map(txt)).toEqual(["23%"]);
    // No celular, só quem tem visita no mês
    expect($$("[data-contratos-cartao]").map(txt).filter((t) => t.includes("ocupação"))).toHaveLength(1);
    await clicar($('tr[data-equipe-id="n"] [data-abrir-contratos]')); await esperar();
    expect($$("[data-mes-carga]").map(txt)).toEqual(["Janeiro23%3 visitas, 8 equipamentos36h de 160h", "Fevereiro2 visitas, 5 equipamentos2 visitas sem duração", "MarçoSem visitas"]);
  });
  it("a equipe que passou todos os contratos ainda vê a carga das visitas que fez; sem visita, só o aviso", async () => {
    for (const [carga, meses] of [[CARGA, 3], [CARGA.map((m) => ({ ...m, visitas: 0 })), 0]] as const) {
      const antes = globalThis.fetch;
      vi.stubGlobal("fetch", vi.fn(async (url: string, init?: RequestInit) => (String(url).endsWith("/n/contratos") ? Response.json({ contratos: [], carga }) : antes(url, init))));
      await lista(); await clicar($('tr[data-equipe-id="n"] [data-abrir-contratos]')); await esperar();
      expect([$$("[data-mes-carga]").length, txt($("[data-sem-contratos]")).includes("Nenhum contrato nesta equipe.")]).toEqual([meses, true]);
      await act(async () => root!.unmount()); document.body.innerHTML = "";
    }
  });
  it("antes de passar, como fica a ocupação das duas; sem levar as visitas, o quadro some", async () => {
    await lista(); await clicar($('tr[data-equipe-id="n"] [data-abrir-contratos]')); await esperar();
    await clicar($("[data-marcar-todos]")); await clicar($("[data-passar-marcados]"));
    expect($("[data-como-fica]")).toBeNull();
    await escolher($("[data-equipe-destino]"), "s"); await esperar(330);
    expect($$("[data-fica]").map(txt)).toEqual(["Equipe Norte60% → 35%", "Equipe Sul90% → 115%"]);
    await clicar($("[data-caixa-futuras] input"));
    expect($("[data-como-fica]")).toBeNull();
  });
});

describe("Passar e adicionar", () => {
  const abrirContratos = async () => { await lista(); await clicar($('tr[data-equipe-id="n"] [data-abrir-contratos]')); await esperar(); };
  it("passar os marcados: a caixa vem marcada com o N, e o pedido leva as OS futuras", async () => {
    await abrirContratos();
    expect(($("[data-passar-marcados]") as HTMLButtonElement).disabled).toBe(true);
    await clicar($("[data-marcar-todos]")); await clicar($("[data-passar-marcados]"));
    expect($$("[data-equipe-destino] option").map(txt)).toEqual(["Selecione a equipe", "Sul", "Sem equipe"]);
    await escolher($("[data-equipe-destino]"), "s");
    expect(txt($("[data-caixa-futuras]"))).toContain("Levar também as 4 OS futuras");
    expect(($("[data-caixa-futuras] input") as HTMLInputElement).checked).toBe(true);
    await clicar($("[data-confirmar-passar]"));
    expect(pedidos.at(-1)).toEqual({ contratoIds: ["ct1", "ct2"], para: "s", levarFuturas: true });
    expect(refresh).toHaveBeenCalled();
  });
  it("a contagem falhou: avisa, não deixa passar, e tentar de novo libera", async () => {
    falharContagem = true;
    await abrirContratos();
    await clicar($("[data-marcar-todos]")); await clicar($("[data-passar-marcados]"));
    await escolher($("[data-equipe-destino]"), "s");
    expect(txt($("[data-passar-contratos]"))).toContain("as OS futuras");
    expect(($("[data-confirmar-passar]") as HTMLButtonElement).disabled).toBe(true);
    falharContagem = false;
    await clicar($$("[data-passar-contratos] button").find((b) => /tentar de novo/i.test(txt(b)))!); await esperar(330);
    expect(($("[data-confirmar-passar]") as HTMLButtonElement).disabled).toBe(false);
    expect(txt($("[data-caixa-futuras]"))).toContain("4 OS futuras");
  });
  it("adicionar vários, com a equipe atual à vista; desmarcada, a caixa não leva as OS", async () => {
    await abrirContratos();
    await clicar($("[data-adicionar-contratos]")); await esperar(30);
    expect($$("[data-equipe-atual]").map(txt)).toEqual(["Sem equipe", "Equipe Sul"]);
    for (const i of $$("[data-opcao-contrato] input")) await clicar(i);
    await esperar(330);
    await clicar($("[data-caixa-futuras] input"));
    await clicar($("[data-confirmar-adicionar]"));
    expect(pedidos.at(-1)).toEqual({ contratoIds: ["ct8", "ct9"], para: "n", levarFuturas: false });
  });
});

describe("Sugestão para o contrato sem equipe", () => {
  it("na gaveta: o número de visitas, e Usar grava com um clique e leva as visitas futuras", async () => {
    await lista();
    await clicar($("[data-contratos-sem-equipe]")); await esperar();
    expect($$("[data-sugestao-equipe]")).toHaveLength(1);
    expect(txt($("[data-sugestao-equipe]"))).toContain("Sugestão: Equipe Sul, 12 visitas em 12 meses");
    await clicar($("[data-usar-sugestao]"));
    expect(pedidos.at(-1)).toEqual({ contratoIds: ["ct7"], para: "s", levarFuturas: true });
  });
  it("no formulário só preenche; na ficha, quem não gerencia equipes vê sem o botão", async () => {
    const { SugestaoDoCliente } = await import("@/components/equipes/sugestao-de-equipe");
    const escolhida = vi.fn();
    await montar(createElement(SugestaoDoCliente, { clienteId: "c1", onEscolher: escolhida })); await esperar();
    expect(txt($("[data-sugestao-equipe]"))).toContain("1 visita em 12 meses");
    await clicar($("[data-usar-sugestao]"));
    expect([escolhida.mock.calls, pedidos]).toEqual([[["s"]], []]);
    await act(async () => root!.unmount()); document.body.innerHTML = "";
    await montar(createElement(SugestaoDoCliente, { clienteId: "c1", contratoId: "ct1" }), montarPermissoes({ contratos: ["visualizar", "editar"] })); await esperar();
    expect($("[data-sugestao-equipe]")).toBeTruthy(); expect($("[data-usar-sugestao]")).toBeNull();
  });
});

describe("Inativar equipe com contratos", () => {
  const inativar = async (permissoes?: Permissoes) => {
    const { InativarRegistro } = await import("@/components/ui/inativar-registro");
    await montar(createElement(InativarRegistro, { url: "/api/equipes/n", modulo: "equipes", entidade: "equipe", nome: "Norte", ativo: true, feminino: true } as any), permissoes);
    await clicar($("[data-inativar-registro]")); await esperar();
  };
  it("pede o destino, passa e libera o Inativar", async () => {
    await inativar();
    expect(txt(document.body)).toContain("Escolha para qual equipe ele vai antes de inativar.");
    await escolher($("[data-equipe-destino]"), "s");
    // Antes de passar: quantas atrasadas e quantas futuras
    expect(txt($("[data-caixa-futuras]"))).toContain("Levar também 2 visitas atrasadas e 5 futuras");
    await clicar($("[data-confirmar-passar]")); await esperar();
    expect(pedidos.at(-1)).toEqual({ contratoIds: ["ct1"], para: "s", levarFuturas: true, levarAtrasadas: true });
    expect($("[data-passar-contratos]")).toBeNull();
    expect(txt(document.body)).not.toContain("antes de inativar");
  });
  it("o colaborador: pede quem assume, equipe ou outro colaborador, no Inativar e no Demitir", async () => {
    const doColaborador = [{ bloqueio: "Este colaborador atende as preventivas de 1 contrato. Escolha quem assume antes de inativar.", avisos: ["Aviso"], contratosDaEquipe: ["ct1"] }, { bloqueio: null, avisos: [] }];
    impactos = [...doColaborador];
    const { InativarRegistro } = await import("@/components/ui/inativar-registro");
    await montar(createElement(InativarRegistro, { url: "/api/tecnicos/bia", modulo: "equipes", entidade: "colaborador", nome: "Bia", ativo: true } as any));
    await clicar($("[data-inativar-registro]")); await esperar();
    expect($$("[data-equipe-destino] option").map(txt)).toEqual(["Selecione a equipe ou o colaborador", "Norte", "Sul", "Caio Reis (fictício)", "Sem equipe"]);
    await escolher($("[data-equipe-destino]"), "t:caio");
    await clicar($("[data-confirmar-passar]")); await esperar();
    expect(pedidos.at(-1)).toEqual({ contratoIds: ["ct1"], para: "t:caio", levarFuturas: true, levarAtrasadas: true });
    expect($("[data-passar-contratos]")).toBeNull();
    await act(async () => root!.unmount()); document.body.innerHTML = "";

    impactos = [...doColaborador];
    const { CabecalhoColaborador } = await import("@/components/colaborador/cabecalho-colaborador");
    await montar(createElement(CabecalhoColaborador, { id: "bia", nome: "Bia", ativo: true, dataDemissao: null, motivoDemissao: null } as any));
    await clicar($("[data-demitir-colaborador]")); await esperar();
    expect(txt($("[data-modal-demitir] [data-bloqueio]"))).toContain("Escolha quem assume");
    expect(($("[data-confirmar-demitir]") as HTMLButtonElement).disabled).toBe(true);
    await escolher($("[data-equipe-destino]"), "s");
    await clicar($("[data-confirmar-passar]")); await esperar();
    expect($("[data-modal-demitir] [data-bloqueio]")).toBeNull();
  });
  it("quem não edita contratos vê o motivo, sem o seletor", async () => {
    await inativar(montarPermissoes({ equipes: ["visualizar", "gerenciar", "excluir"] }));
    expect(txt(document.body)).toContain("Esta equipe tem 1 contrato.");
    expect($("[data-passar-contratos]")).toBeNull();
  });
});
