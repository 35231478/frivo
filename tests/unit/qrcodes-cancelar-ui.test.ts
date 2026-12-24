// @vitest-environment happy-dom
/**
 * QR CODES (anotações de 02/12) — a tela de verdade (DOM real, API simulada) e as regras puras da lista:
 *  - a seleção é a das ações em massa: a barra mostra só o que o perfil pode (visualizar: Imprimir; + Relatórios ›
 *    Exportar: Exportar; gerenciar: Inativar, Reativar e Cancelar etiqueta);
 *  - antes de confirmar, a CONTAGEM do que será afetado (vinculadas, já inativas, já canceladas…);
 *  - motivo OBRIGATÓRIO nas duas ações; Cancelar é irreversível: pede digitar a quantidade mesmo para uma;
 *  - o resultado vem item a item; canceladas só no filtro "Canceladas", com motivo/quem/quando e sem ações;
 *  - a barra genérica, sem a prévia, continua como era nas outras listas.
 *
 *   npx vitest run tests/unit/qrcodes-cancelar-ui
 */
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { act, createElement, type ReactElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { montarPermissoes, type Permissoes } from "@/lib/permissoes";
import { filtrarQrcodes, previaAcaoQr, type LinhaQr } from "@/lib/qrcodes/lista";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
vi.setConfig({ testTimeout: 30_000 });

const nav = vi.hoisted(() => ({ push: vi.fn(), refresh: vi.fn(), sp: new URLSearchParams() }));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: nav.push, refresh: nav.refresh, replace: () => {}, back: () => {} }),
  usePathname: () => "/qrcodes", useSearchParams: () => nav.sp,
}));

let root: Root, caixa: HTMLDivElement;
let respostas: Record<string, { status: number; corpo: unknown }>;
const chamadas: { url: string; metodo: string; corpo: any }[] = [];

const esperar = () => act(async () => { for (let i = 0; i < 10; i++) await new Promise((r) => setTimeout(r, 0)); });
const txt = (el: Element | null | undefined) => (el?.textContent ?? "").replace(/\s+/g, " ").trim();
const $ = <T extends Element = HTMLElement>(sel: string, dentro: ParentNode = document) => dentro.querySelector(sel) as T | null;
const $$ = (sel: string, dentro: ParentNode = document) => [...dentro.querySelectorAll(sel)] as HTMLElement[];
const clicar = async (el: Element | null | undefined) => { expect(el, "elemento a clicar").toBeTruthy(); await act(async () => { (el as HTMLElement).click(); }); await esperar(); };
async function digitar(el: Element | null | undefined, v: string) {
  expect(el, "campo a preencher").toBeTruthy();
  const proto = el instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
  await act(async () => { Object.getOwnPropertyDescriptor(proto, "value")!.set!.call(el, v); el!.dispatchEvent(new Event("input", { bubbles: true })); });
  await esperar();
}
async function escolher(el: Element | null | undefined, v: string) {
  await act(async () => { Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, "value")!.set!.call(el, v); el!.dispatchEvent(new Event("change", { bubbles: true })); });
  await esperar();
}
async function montar(el: ReactElement, permissoes: Permissoes) {
  const { PermissoesProvider } = await import("@/components/providers/permissoes-provider");
  caixa = document.createElement("div");
  document.body.appendChild(caixa);
  root = createRoot(caixa);
  await act(async () => { root.render(createElement(PermissoesProvider, { role: "OPERADOR", permissoes, children: el })); });
  await esperar();
}
const gravacoes = () => chamadas.filter((c) => c.metodo !== "GET" && !c.url.startsWith("/api/preferencias"));

const linha = (id: string, codigo: string, status: LinhaQr["status"], equipamento: string | null, extra: Partial<LinhaQr> = {}): LinhaQr => ({
  id, codigo, status, ativo: status === "ativo", criadoEm: "2026-11-10T12:00:00.000Z",
  equipamento: equipamento ? { id: `eq-${id}`, nome: equipamento, local: "Matriz" } : null,
  inativacao: status === "inativo" ? { em: "2026-11-20T12:00:00.000Z", por: "Ana Gestora", motivo: "Etiqueta riscada" } : null,
  cancelamento: null, ...extra,
});
const LISTA: LinhaQr[] = [
  linha("q1", "QR-101", "ativo", "Split UTI 1"),
  linha("q2", "QR-102", "ativo", null),
  linha("q3", "QR-103", "inativo", "Split Recepção"),
  linha("q4", "QR-104", "cancelado", null, { cancelamento: { em: "2026-11-30T12:00:00.000Z", por: "Ana Gestora", motivo: "Arrancada na reforma", equipamento: "Split Diretoria" } }),
  linha("q5", "QR-105", "inativo", null, { inativacao: { em: null, por: null, motivo: null } }),
];

const SO_VE = montarPermissoes({ qrcodes: ["visualizar"] });
const VE_EXPORTA = montarPermissoes({ qrcodes: ["visualizar"], relatorios: ["exportar"] });
const GERENCIA = montarPermissoes({ qrcodes: ["visualizar", "gerenciar"] });

async function abrir(permissoes: Permissoes, lista = LISTA) {
  const { QrcodesClient } = await import("@/app/(dashboard)/qrcodes/qrcodes-client");
  await montar(createElement(QrcodesClient, { lista, equipamentosLivres: [], proximoCodigo: "QR-106" }), permissoes);
}
const marcar = async (...ids: string[]) => { for (const id of ids) await clicar($(`tr[data-qr="${id}"] [data-selecao-linha]`)); };
const acoesDaBarra = () => $$("[data-barra-massa] [data-acao-massa]").map((b) => txt(b));
const modal = () => $('[data-modal-massa="confirmar"]');
const confirmar = () => $<HTMLButtonElement>('[data-acao="confirmar-massa"]')!;

beforeAll(async () => {
  for (const m of [() => import("@/components/providers/permissoes-provider"), () => import("@/app/(dashboard)/qrcodes/qrcodes-client"), () => import("@/components/acoes-massa/barra")]) await m();
}, 120_000);
beforeEach(() => {
  chamadas.length = 0; respostas = {}; nav.refresh.mockClear(); nav.push.mockClear(); nav.sp = new URLSearchParams();
  vi.stubGlobal("fetch", vi.fn(async (url: string, init: RequestInit = {}) => {
    const metodo = String(init.method ?? "GET");
    const corpo = typeof init.body === "string" && init.body ? JSON.parse(init.body) : null;
    chamadas.push({ url, metodo, corpo });
    const r = respostas[`${metodo} ${url.split("?")[0]}`] ?? { status: 200, corpo: {} };
    return new Response(JSON.stringify(r.corpo), { status: r.status, headers: { "Content-Type": "application/json" } });
  }));
});
afterEach(() => { act(() => root?.unmount()); caixa?.remove(); vi.unstubAllGlobals(); document.body.innerHTML = ""; });

/* ═════════ regras puras ═════════ */
describe("lib/qrcodes/lista (puro: a tela e o 'todos do filtro' do servidor usam o mesmo)", () => {
  it("sem status, as canceladas ficam de fora; 'Canceladas' só elas; vínculo e pesquisa (inclusive pelo equipamento que a cancelada tinha)", () => {
    const ids = (f: Partial<{ vinculo: string; status: string; q: string }>) => filtrarQrcodes(LISTA, { vinculo: "", status: "", q: "", ...f }).map((x) => x.id);
    expect(ids({})).toEqual(["q1", "q2", "q3", "q5"]);
    expect(ids({ status: "cancelado" })).toEqual(["q4"]);
    expect(ids({ status: "inativo", vinculo: "vinculado" })).toEqual(["q3"]);
    expect(ids({ status: "cancelado", vinculo: "vinculado" })).toEqual([]);
    expect(ids({ q: "uti" })).toEqual(["q1"]);
    expect(ids({ status: "cancelado", q: "diretoria" })).toEqual(["q4"]);
  });

  it("a prévia conta o que muda e o que já estava assim, por ação", () => {
    expect(previaAcaoQr("cancelar", LISTA)).toEqual([
      "5 etiquetas selecionadas", "4 serão canceladas para sempre", "2 vinculadas: os equipamentos ficam sem etiqueta (pode receber uma nova)",
      "2 livres (sem equipamento)", "2 delas já estavam inativas", "1 já cancelada (nada muda)",
    ]);
    expect(previaAcaoQr("inativar", LISTA)).toEqual([
      "5 etiquetas selecionadas", "2 serão inativadas — 1 vinculada: a leitura deixa de abrir o equipamento (o vínculo fica)", "2 já inativas (nada muda)", "1 já cancelada (nada muda)",
    ]);
    expect(previaAcaoQr("reativar", LISTA)).toEqual([
      "5 etiquetas selecionadas", "2 voltam a valer", "2 já ativas (nada muda)", "1 cancelada não volta (cancelamento é definitivo)",
    ]);
    expect(previaAcaoQr("cancelar", [LISTA[0]])).toEqual(["1 etiqueta selecionada", "1 será cancelada para sempre", "1 vinculada: o equipamento fica sem etiqueta (pode receber uma nova)"]);
  });
});

/* ═════════ a tela ═════════ */
describe("QR Codes — ações em massa na tela", () => {
  it("a barra mostra só o que o perfil pode: visualizar = Imprimir; + exportar = Exportar; gerenciar = Inativar, Reativar e Cancelar etiqueta", async () => {
    await abrir(SO_VE);
    await marcar("q1");
    expect(acoesDaBarra()).toEqual([]);
    expect(txt($("[data-barra-massa] [data-imprimir-selecionados]"))).toBe("Imprimir (1)");
    act(() => root.unmount()); caixa.remove();

    await abrir(VE_EXPORTA);
    await marcar("q1");
    expect(acoesDaBarra()).toEqual(["Exportar"]);
    act(() => root.unmount()); caixa.remove();

    await abrir(GERENCIA);
    await marcar("q1");
    expect(acoesDaBarra()).toEqual(["Inativar", "Reativar", "Cancelar etiqueta"]);
    // e as ações da linha também só para quem gerencia
    expect($$("tr[data-qr] [data-alternar-qr]").length).toBe(4);
  });

  it("cancelar: a contagem do que será afetado aparece ANTES de confirmar; motivo obrigatório; irreversível pede digitar a quantidade", async () => {
    respostas["POST /api/acoes-massa"] = { status: 200, corpo: {
      resultados: [
        { id: "q1", rotulo: "QR-101", ok: true, detalhe: "Split UTI 1 ficou sem etiqueta" },
        { id: "q2", rotulo: "QR-102", ok: true },
        { id: "q3", rotulo: "QR-103", ok: false, codigo: "erro", motivo: "Não foi possível processar este registro. Tente de novo." },
      ],
      resumo: { total: 3, feitas: 2, naoPuderam: 1 },
    } };
    await abrir(GERENCIA);
    await marcar("q1", "q2", "q3");
    await clicar($('[data-barra-massa] [data-acao-massa="cancelar"]'));
    expect(txt($("h3", modal()!))).toBe("Cancelar etiqueta 3 etiquetas");
    expect($$("[data-previa-qr] li").map(txt)).toEqual([
      "3 etiquetas selecionadas", "3 serão canceladas para sempre", "2 vinculadas: os equipamentos ficam sem etiqueta (pode receber uma nova)",
      "1 livre (sem equipamento)", "1 delas já estava inativa",
    ]);
    expect(txt($("[data-confirmacao-reforcada]"))).toContain("Esta ação não pode ser desfeita.");
    expect(confirmar().disabled).toBe(true);
    await digitar($("[data-motivo-massa]"), "Lote danificado");
    expect(confirmar().disabled).toBe(true); // falta digitar a quantidade
    await digitar($('[aria-label="Digite a quantidade para confirmar"]'), "3");
    expect(confirmar().disabled).toBe(false);
    await digitar($("[data-motivo-massa]"), "   ");
    expect(confirmar().disabled).toBe(true); // motivo em branco não vale
    await digitar($("[data-motivo-massa]"), "Lote danificado");
    await clicar(confirmar());

    expect(gravacoes()).toHaveLength(1);
    expect(gravacoes()[0].corpo).toMatchObject({ entidade: "qrcodes", acao: "cancelar", ids: ["q1", "q2", "q3"], motivo: "Lote danificado" });
    // resultado item a item: feitas e o motivo de cada uma que não pôde
    const resultado = $("[data-resultado-massa]")!;
    expect(txt(resultado)).toContain("2 canceladas");
    expect(txt(resultado)).toContain("1 não pôde");
    expect(txt(resultado)).toContain("QR-103Não foi possível processar este registro. Tente de novo.");
    await clicar($('[data-acao="fechar-resultado"]'));
    expect(nav.refresh).toHaveBeenCalledTimes(1);
  });

  it("inativar: a prévia diz quantas já estavam inativas; motivo obrigatório; até 50 não pede digitar a quantidade", async () => {
    await abrir(GERENCIA);
    await marcar("q1", "q3", "q5");
    await clicar($('[data-barra-massa] [data-acao-massa="inativar"]'));
    expect($$("[data-previa-qr] li").map(txt)).toEqual([
      "3 etiquetas selecionadas", "1 será inativada — 1 vinculada: a leitura deixa de abrir o equipamento (o vínculo fica)", "2 já inativas (nada muda)",
    ]);
    expect(txt(modal())).toContain("(obrigatório, fica registrado)");
    expect($("[data-confirmacao-reforcada]")).toBeNull();
    expect(confirmar().disabled).toBe(true);
    await digitar($("[data-motivo-massa]"), "Trocadas");
    expect(confirmar().disabled).toBe(false);
  });

  it("Canceladas: só no filtro próprio, com quem/quando/motivo e o equipamento que tinham, sem ações; o total do topo não as conta", async () => {
    await abrir(GERENCIA);
    expect($$("tr[data-qr]").map((l) => l.getAttribute("data-qr"))).toEqual(["q1", "q2", "q3", "q5"]);
    expect(txt($("[data-cabecalho-lista] [data-total-lista]"))).toBe("4");
    expect(txt($('tr[data-qr="q3"] [data-motivo-qr]'))).toBe("Etiqueta riscada · Ana Gestora em 20/11/2026");
    await clicar($("[data-abrir-filtros]"));
    await escolher($("[data-filtro-status]"), "cancelado");
    expect($$("tr[data-qr]").map((l) => l.getAttribute("data-qr"))).toEqual(["q4"]);
    expect(txt($("[data-contagem-qr]"))).toBe("1 de 1");
    const q4 = $('tr[data-qr="q4"]')!;
    expect(txt($("[data-status-qr]", q4))).toBe("Cancelada");
    expect(txt($("[data-era-equipamento]", q4))).toBe("Era de Split Diretoria");
    expect(txt($("[data-motivo-qr]", q4))).toBe("Arrancada na reforma · Ana Gestora em 30/11/2026");
    expect($("[data-acoes-qr]", q4)).toBeNull(); // nem imprimir, nem vincular, nem reativar
    expect($('[data-cartao="q4"] [data-acoes-qr]')).toBeNull();
    // selecionada, não entra na impressão; e cancelar de novo avisa que nada muda
    await marcar("q4");
    expect(txt($("[data-imprimir-selecionados]"))).toBe("Imprimir (0)");
    expect($<HTMLButtonElement>("[data-imprimir-selecionados]")!.disabled).toBe(true);
    await clicar($('[data-barra-massa] [data-acao-massa="cancelar"]'));
    expect($$("[data-previa-qr] li").map(txt)).toEqual(["1 etiqueta selecionada", "1 já cancelada (nada muda)"]);
  });

  it("a linha: Inativar/Reativar abrem o mesmo modal, só com aquela etiqueta (e a prévia dela)", async () => {
    await abrir(GERENCIA);
    await clicar($('tr[data-qr="q1"] [data-alternar-qr]'));
    expect(txt($("h3", modal()!))).toBe("Inativar 1 etiqueta");
    expect($$("[data-previa-qr] li").map(txt)).toEqual(["1 etiqueta selecionada", "1 será inativada — 1 vinculada: a leitura deixa de abrir o equipamento (o vínculo fica)"]);
    expect($("[data-barra-massa]")).toBeNull(); // a seleção não foi tocada
  });
});

describe("a barra genérica sem a prévia (as outras listas) continua igual", () => {
  it("clientes: sem prévia, motivo não pedido, confirma direto", async () => {
    const { SelecaoMassaProvider, CheckboxLinha } = await import("@/components/acoes-massa/selecao");
    const { BarraAcoesMassa } = await import("@/components/acoes-massa/barra");
    await montar(createElement(SelecaoMassaProvider, { entidade: "clientes", idsPagina: ["c1"], total: 1, children: [
      createElement(CheckboxLinha, { key: "c", id: "c1", rotulo: "Padaria" }), createElement(BarraAcoesMassa, { key: "b" }),
    ] }), montarPermissoes({ clientes: ["visualizar", "excluir"] }));
    await clicar($('[data-selecao-linha="c1"]'));
    await clicar($('[data-acao-massa="inativar"]'));
    expect($("[data-previa-massa]")).toBeNull();
    expect($("[data-motivo-massa]")).toBeNull();
    expect($("[data-confirmacao-reforcada]")).toBeNull();
    expect(confirmar().disabled).toBe(false);
  });
});

describe("milhares de etiquetas (cinco anos de dados)", () => {
  it("a tela desenha 50 de cada vez; a contagem e a busca valem para todas", async () => {
    const { QrcodesClient } = await import("@/app/(dashboard)/qrcodes/qrcodes-client");
    const muitas = Array.from({ length: 1230 }, (_, i) => linha(`m${i}`, `QR-${1000 + i}`, "ativo", `Split ${i}`));
    await montar(createElement(QrcodesClient, { lista: muitas, equipamentosLivres: [], proximoCodigo: "QR-9999" } as any), GERENCIA);
    expect(txt($("[data-contagem-qr]"))).toBe("1230 de 1230");
    expect($$("[data-qr]")).toHaveLength(50);
    expect(txt($("[data-ver-mais-lote]"))).toBe("Mostrando 50 de 1230Ver mais 50");
    await clicar($("[data-ver-mais]"));
    expect($$("[data-qr]")).toHaveLength(100);
    // A última etiqueta, longe do primeiro lote, aparece pela busca
    await digitar($('input[type="search"], input[placeholder*="quisar"], input[aria-label*="quisar"]'), "QR-2229");
    expect($$("[data-qr]").map((e) => e.getAttribute("data-qr"))).toEqual(["m1229"]);
    expect($("[data-ver-mais-lote]")).toBeNull();
  });
});
