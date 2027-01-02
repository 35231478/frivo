// @vitest-environment happy-dom
/**
 * A parte operacional do contrato, como no Field: os números do Acompanhamento abrem a lista já filtrada, os Agendamentos
 * vêm por plano, 25 por vez, e o cronograma é editado no próprio contrato por quem edita PMOC.
 */
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { act, createElement, Fragment } from "react";
import { createRoot, type Root } from "react-dom/client";
import { FiltrosDasOs, PainelAcompanhamento, PainelAgendamentos, PainelOcorrencias } from "@/components/contratos/os-do-contrato";
import { montarPermissoes } from "@/lib/permissoes";
import { acompanhamentoDoContrato, maisRecentePrimeiro, type SituacaoPrazoContrato } from "@/lib/contratos/acompanhamento";
import type { OsDaLista } from "@/lib/contratos/acompanhamento-server";

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn(), push: vi.fn(), replace: vi.fn() }), usePathname: () => "/contratos/ct", useSearchParams: () => new URLSearchParams() }));

let raiz: Root | null = null;
beforeAll(() => { (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true; });
afterEach(async () => { await act(async () => { raiz?.unmount(); }); raiz = null; document.body.innerHTML = ""; vi.unstubAllGlobals(); });
async function montar(el: React.ReactElement) {
  const div = document.createElement("div"); document.body.appendChild(div);
  await act(async () => { raiz = createRoot(div); raiz.render(el); });
  return div;
}
const todos = (d: Element, s: string) => [...d.querySelectorAll<HTMLElement>(s)];
const clicar = async (el: Element | null) => { expect(el).toBeTruthy(); await act(async () => { (el as HTMLElement).click(); }); };
const escolher = async (el: HTMLSelectElement | null, v: string) => {
  expect(el).toBeTruthy();
  await act(async () => { el!.value = v; el!.dispatchEvent(new Event("change", { bubbles: true })); });
};

const os = (n: number, x: Partial<OsDaLista> = {}): OsDaLista => ({
  id: `o${n}`, numero: `OS-${n}`, descricao: `Serviço ${n}`, status: "AGENDADA", data: "2027-01-10T12:00:00.000Z", comHora: true, tipo: "Preventiva", local: "Loja 1",
  responsavel: "Diego Prado", plano: null, prazo: null, ...x,
});
const PLANO = { id: "p1", nome: "PMOC Loja 1" };
const VISITAS = Array.from({ length: 30 }, (_, i) => os(i + 1, { plano: PLANO, status: i < 4 ? "CONCLUIDA" : "AGENDADA" }));
const chamado = (n: number, prazo: SituacaoPrazoContrato, x: Partial<OsDaLista> = {}) => os(n, { tipo: "Corretiva", prazo, ...x });
const CHAMADOS = [
  chamado(901, "VIOLADO"), chamado(902, "CONCLUIDO_COM_VIOLACAO", { status: "CONCLUIDA" }), chamado(903, "DENTRO", { tipo: "Instalação", data: null, comHora: false, responsavel: null }),
  os(904, { status: "CANCELADA" }),
];
const numeros = {
  ...acompanhamentoDoContrato([]), previstas: { total: 30, concluidas: 4 }, ocorrencias: { total: 3, concluidas: 1 },
  prazos: { DENTRO: 1, EM_RISCO: 0, VIOLADO: 1, CONCLUIDO_NO_PRAZO: 0, CONCLUIDO_COM_VIOLACAO: 1 },
};
const pagina = (visitas = VISITAS) => createElement(FiltrosDasOs, null, createElement(Fragment, null,
  createElement(PainelAcompanhamento, { progresso: null, numeros, temPlano: true, prometePrazo: true }),
  createElement("div", { "data-secao": "agendamentos" }, createElement(PainelAgendamentos, { oss: visitas, cortada: false })),
  createElement("div", { "data-secao": "ocorrencias" }, createElement(PainelOcorrencias, { oss: CHAMADOS, cortada: false }))));
const linhas = (d: Element, secao: string) => todos(d, `[data-secao="${secao}"] [data-os-contrato]`).map((l) => l.dataset.osContrato);

describe("os números abrem a lista filtrada", () => {
  it("cinco situações de prazo; Violado mostra só os que ainda pedem ação; o zero não abre nada", async () => {
    const d = await montar(pagina());
    expect(todos(d, "[data-prazo-contrato]").map((e) => e.textContent)).toEqual(["1Dentro do prazo", "0Em risco", "1Violado", "0Concluído no prazo", "1Concluído com violação"]);
    expect(d.querySelector<HTMLButtonElement>('[data-prazo-contrato="EM_RISCO"]')!.disabled).toBe(true);
    // As canceladas ficam fora, como nos números
    expect(linhas(d, "ocorrencias")).toEqual(["o901", "o902", "o903"]);
    await clicar(d.querySelector('[data-prazo-contrato="VIOLADO"]'));
    expect(linhas(d, "ocorrencias")).toEqual(["o901"]);
    await clicar(d.querySelector('[data-numero="ocorrencias"]'));
    expect(linhas(d, "ocorrencias")).toEqual(["o901", "o902", "o903"]);
    await clicar(d.querySelector('[data-numero="previstas-concluidas"]'));
    expect(linhas(d, "agendamentos")).toEqual(["o1", "o2", "o3", "o4"]);
    expect(d.textContent).toContain("Agendamentos (4)");
  });
  it("Ocorrências: sem nenhum prazo na lista, a coluna Prazo não aparece; a ordem é a da data mostrada", async () => {
    const ocorrencias = (oss: OsDaLista[]) => createElement(FiltrosDasOs, null, createElement(PainelOcorrencias, { oss, cortada: false }));
    const cabecalhos = (d: Element) => todos(d, "th").map((t) => t.textContent);
    expect(cabecalhos(await montar(ocorrencias(CHAMADOS)))).toContain("Prazo");
    expect(cabecalhos(await montar(ocorrencias([os(1), os(2)])))).not.toContain("Prazo");
    const lista = [os(1, { data: "2026-12-01T13:00:00.000Z" }), os(3, { data: null }), os(2, { data: "2026-12-04T12:30:00.000Z" })];
    expect(lista.sort(maisRecentePrimeiro).map((o) => o.numero)).toEqual(["OS-3", "OS-2", "OS-1"]);
  });
  it("Ocorrências por tipo de OS; sem data nem técnico, dito com palavras; a cancelada só quando é pedida", async () => {
    const d = await montar(pagina());
    await escolher(d.querySelector('[aria-label="Tipo de OS (ocorrências)"]'), "Instalação");
    expect(linhas(d, "ocorrencias")).toEqual(["o903"]);
    expect(d.querySelector('[data-os-contrato="o903"]')!.textContent).toContain("Não agendadaSem técnico");
    await escolher(d.querySelector('[aria-label="Tipo de OS (ocorrências)"]'), "");
    await escolher(d.querySelector('[aria-label="Situação (ocorrências)"]'), "CANCELADA");
    expect(linhas(d, "ocorrencias")).toEqual(["o904"]);
  });
});

describe("dentro da tela cheia do contrato", () => {
  it("os filtros não recebem o foco ao abrir (a seta trocaria a situação) e o plano aberto não segura o Esc", async () => {
    const { primeiroCampo } = await import("@/components/ui/tela-cheia");
    const d = await montar(pagina());
    expect(primeiroCampo(d)).toBeNull();
    expect(todos(d, '[aria-expanded="true"]:not([data-secao-recolhe])')).toEqual([]);
  });
});

describe("agendamentos por plano", () => {
  it("25 por vez, com a hora de Brasília e quem executa", async () => {
    const d = await montar(pagina());
    expect(todos(d, "[data-agendamentos-plano]")).toHaveLength(1);
    expect(d.querySelector("[data-agendamentos-plano]")!.textContent).toContain("PMOC Loja 130 OS");
    expect(linhas(d, "agendamentos")).toHaveLength(25);
    expect(d.querySelector('[data-os-contrato="o5"]')!.textContent).toContain("10/01/2027 09:00Diego Prado");
  });
  it("rede de lojas: mais de 3 planos, uma linha por plano, que abre no clique", async () => {
    const d = await montar(pagina([1, 2, 3, 4].map((n) => os(n, { plano: { id: `p${n}`, nome: `PMOC Loja ${n}` } }))));
    expect(linhas(d, "agendamentos")).toEqual([]);
    await clicar(d.querySelector('[data-agendamentos-plano="p2"] button'));
    expect(linhas(d, "agendamentos")).toEqual(["o2"]);
  });
});

describe("cronograma no contrato", () => {
  const TELA = {
    itens: [], semCronograma: [], ordens: [], totais: { futuras: 0, passadas: 0 }, motivo: null, executorPlano: null,
    previa: { criar: 1, incluir: 0, mover: 0, retirar: 0, cancelar: 0, mantidas: 0, substituidos: 0 }, opcoes: { tiposOs: [], tiposEquipamento: [], equipamentos: [] },
  };
  const abrir = async (pmoc: ("visualizar" | "editar")[]) => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify(TELA), { status: 200, headers: { "Content-Type": "application/json" } })));
    const { PainelCronograma } = await import("@/components/contratos/acompanhamento-contrato");
    const { PermissoesProvider } = await import("@/components/providers/permissoes-provider");
    const d = await montar(createElement(PermissoesProvider, { role: "OPERADOR", permissoes: montarPermissoes({ pmoc }), children: createElement(PainelCronograma, { planos: [{ ...PLANO, dataExpiracao: "2027-12-22" }] }) }));
    await vi.waitFor(() => expect(d.querySelector("[data-cronograma]")).toBeTruthy());
    return d;
  };
  it("o plano publicado nesta página: o cronograma é lido de novo, sem recarregar", async () => {
    const d = await abrir(["visualizar", "editar"]);
    const { PainelCronograma } = await import("@/components/contratos/acompanhamento-contrato");
    const { PermissoesProvider } = await import("@/components/providers/permissoes-provider");
    const painel = (status: string) => createElement(PermissoesProvider, { role: "OPERADOR", permissoes: montarPermissoes({ pmoc: ["visualizar", "editar"] }), children: createElement(PainelCronograma, { planos: [{ ...PLANO, dataExpiracao: "2027-12-22", status }] }) });
    await act(async () => { raiz!.render(painel("RASCUNHO")); });
    await vi.waitFor(() => expect(d.querySelector("[data-cronograma]")).toBeTruthy());
    const antes = vi.mocked(fetch).mock.calls.length;
    await act(async () => { raiz!.render(painel("PUBLICADO")); });
    await vi.waitFor(() => expect(d.querySelector("[data-cronograma]")).toBeTruthy());
    expect(vi.mocked(fetch).mock.calls.length).toBeGreaterThan(antes);
  });
  it("quem edita PMOC cria item e reagenda ali mesmo; a lista das OS não se repete", async () => {
    const d = await abrir(["visualizar", "editar"]);
    expect(d.querySelector("[data-novo-item]")).toBeTruthy();
    expect(todos(d, "[data-reagendar]")).toHaveLength(1);
    expect(d.querySelector("[data-atividades-geradas]")).toBeNull();
  });
  it("quem só vê: nem um nem outro", async () => {
    const d = await abrir(["visualizar"]);
    expect(d.querySelector("[data-novo-item], [data-reagendar]")).toBeNull();
  });
});
