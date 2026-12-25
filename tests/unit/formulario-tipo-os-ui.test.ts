// @vitest-environment happy-dom
/**
 * O formulário vinculado ao TIPO DE OS no escritório (API simulada):
 *  - Formulários › Vínculos: as duas abas com contador, vincular um tipo de OS, as três obrigações e desvincular;
 *  - quem só visualiza não muda nada; a recusa do servidor volta o interruptor;
 *  - Execução: o formulário fica acima dos equipamentos, grava só a pergunta tocada e segura o Concluir.
 */
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { act, createElement, type ReactElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { permissoesTotais } from "@/lib/permissoes";
import { verificarConclusao } from "@/lib/execucao/pendencias";

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: () => {}, refresh: () => {}, replace: () => {}, back: () => {} }), usePathname: () => "/x", useSearchParams: () => new URLSearchParams() }));

let root: Root; let caixa: HTMLDivElement;
let respostas: Record<string, { status: number; corpo: unknown }>;
const chamadas: { url: string; metodo: string; corpo: any }[] = [];
const esperar = () => act(async () => { for (let i = 0; i < 6; i++) await new Promise((r) => setTimeout(r, 0)); });
const $ = <T extends Element = HTMLElement>(sel: string) => document.body.querySelector(sel) as T | null;
const $$ = (sel: string) => [...document.body.querySelectorAll<HTMLElement>(sel)];
const txt = (el: Element | null | undefined) => (el?.textContent ?? "").replace(/\s+/g, " ").trim();
const clicar = async (el: Element | null | undefined) => { expect(el).toBeTruthy(); await act(async () => { (el as HTMLElement).click(); }); await esperar(); };
const gravacoes = () => chamadas.filter((c) => c.metodo !== "GET");

beforeAll(async () => {
  await import("@/components/ui/avisos");
  await Promise.all([import("@/components/config/formularios/vinculos-historico"), import("@/components/os/atividade-execucao")]);
}, 120_000);
beforeEach(() => {
  chamadas.length = 0; respostas = {};
  vi.stubGlobal("fetch", vi.fn(async (url: string, init: RequestInit = {}) => {
    const metodo = String(init.method ?? "GET");
    chamadas.push({ url, metodo, corpo: typeof init.body === "string" ? JSON.parse(init.body) : null });
    const r = respostas[`${metodo} ${url.split("?")[0]}`] ?? { status: 200, corpo: {} };
    return new Response(JSON.stringify(r.corpo), { status: r.status, headers: { "Content-Type": "application/json" } });
  }));
});
afterEach(() => { act(() => root?.unmount()); caixa?.remove(); vi.unstubAllGlobals(); vi.restoreAllMocks(); document.body.innerHTML = ""; });
async function montar(el: ReactElement) {
  const { PermissoesProvider } = await import("@/components/providers/permissoes-provider");
  caixa = document.createElement("div"); document.body.appendChild(caixa); root = createRoot(caixa);
  await act(async () => { root.render(createElement(PermissoesProvider, { role: "OPERADOR", permissoes: permissoesTotais(), children: el })); });
  await esperar();
}

describe("Formulários › Vínculos › Tipos de OS", () => {
  const ROTA = "/api/formularios/f1/tipos-os";
  const v = (id: string, nome: string, extra = {}) => ({ id, tipoOs: { id: `t-${id}`, nome, cor: "#000" }, obrigatorioIniciar: false, obrigatorioConcluir: false, obrigatorioImpedir: false, ...extra });
  async function abrir(doTipoOs: unknown[], deEquipamento: unknown[] = [], podeGerenciar = true) {
    respostas = {
      [`GET ${ROTA}`]: { status: 200, corpo: doTipoOs }, "GET /api/formularios/f1/vinculos": { status: 200, corpo: deEquipamento }, "GET /api/tipos-equipamento": { status: 200, corpo: [{ id: "te1", nome: "Split" }] },
      "GET /api/tipos-os": { status: 200, corpo: [{ id: "t-a", nome: "Instalação", ativo: true }, { id: "t-b", nome: "Vistoria", ativo: true }, { id: "t-c", nome: "Antigo", ativo: false }] },
    };
    const { FormularioVinculos } = await import("@/components/config/formularios/vinculos-historico");
    await montar(createElement(FormularioVinculos, { formId: "f1", podeGerenciar }));
  }

  it("sem vínculo abre nos tipos de OS; vincula, liga ao iniciar e o contador acompanha", async () => {
    await abrir([]);
    expect($$("[data-chip-vinculos]").map(txt)).toEqual(["Tipos de OS (0)", "Tipos de equipamentos (0)"]);
    expect(txt($("[data-sem-vinculos=TIPO_OS]"))).toBe("Nenhum tipo de OS vinculado.");
    await clicar($("[data-vincular-tipo]"));
    expect([...$("[data-novo-tipo-os]")!.querySelectorAll("option")].map(txt)).toEqual(["Escolha", "Instalação", "Vistoria"]);
    const sel = $<HTMLSelectElement>("[data-novo-tipo-os]")!;
    await act(async () => { sel.value = "t-a"; sel.dispatchEvent(new Event("change", { bubbles: true })); });
    respostas[`POST ${ROTA}`] = { status: 201, corpo: v("a", "Instalação") };
    await clicar($("[data-confirmar-vinculo]"));
    expect(gravacoes()).toEqual([{ url: ROTA, metodo: "POST", corpo: { tipoOsId: "t-a" } }]);
    expect(txt($("[data-chip-vinculos=TIPO_OS]"))).toBe("Tipos de OS (1)");
    expect($$("[data-tabela-vinculos=TIPO_OS] th").map(txt).slice(0, 4)).toEqual(["Tipo de OS", "Obrigatório ao iniciar", "Obrigatório ao concluir", "Obrigatório ao impedir"]);
    await clicar($("[data-tabela-vinculos] [data-flag-vinculo=obrigatorioIniciar]"));
    expect(gravacoes().at(-1)).toEqual({ url: `${ROTA}/a`, metodo: "PUT", corpo: { obrigatorioIniciar: true } });
    expect($<HTMLInputElement>("[data-tabela-vinculos] [data-flag-vinculo=obrigatorioIniciar]")!.checked).toBe(true);
    // recusado: volta ao que era
    respostas[`PUT ${ROTA}/a`] = { status: 404, corpo: { erro: "Vínculo não encontrado. Atualize a página." } };
    await clicar($("[data-tabela-vinculos] [data-flag-vinculo=obrigatorioImpedir]"));
    expect($<HTMLInputElement>("[data-tabela-vinculos] [data-flag-vinculo=obrigatorioImpedir]")!.checked).toBe(false);
  });

  it("só com tipo de equipamento abre nele; trocar de aba mostra o outro; quem só visualiza não muda", async () => {
    await abrir([], [{ id: "m1", tipoEquipamento: { id: "te1", nome: "Split" }, tipoOs: { id: "t-a", nome: "Instalação", cor: "#000" }, obrigatorioConcluir: true }], false);
    expect($("[data-chip-vinculos=TIPO_EQUIPAMENTO]")!.getAttribute("aria-pressed")).toBe("true");
    expect(txt($("[data-aviso-vinculos]"))).toContain("para cada equipamento");
    await clicar($("[data-chip-vinculos=TIPO_OS]"));
    expect(txt($("[data-aviso-vinculos]"))).toContain("uma vez em cada atividade");
    expect($("[data-vincular-tipo]")).toBeNull();
  });
});

describe("Execução do escritório", () => {
  const BASE = "/api/ordens/os1/atividades/a1";
  const campo = (id: string, label: string) => ({ id, label, tipo: "SIM_NAO", obrigatorio: true, ordem: 0, opcoes: null, ativo: true });
  const form = { id: "f1", nome: "Laudo", obrigatorioIniciar: false, obrigatorioConcluir: true, obrigatorioImpedir: false, campos: [campo("k1", "Conforme?"), campo("k2", "Testado?")], respostas: {} };
  const dispensa = { motivo: "TIPO", texto: "Este tipo de OS não exige equipamento." } as never;

  it("fica acima dos equipamentos, grava só a pergunta tocada e segura o Concluir até responder", async () => {
    respostas[`GET ${BASE}/execucao`] = { status: 200, corpo: {
      atividade: { id: "a1", titulo: "Instalação", status: "EM_ANDAMENTO" }, os: { id: "os1", numero: "OS-1", status: "ABERTA", clienteId: "c1", unidadeId: "un1" },
      bloqueada: false, equipamentos: [], dispensaEquipamento: dispensa, formulariosAtividade: [form], conclusao: verificarConclusao([], dispensa, [form]),
    } };
    const { AtividadeExecucao } = await import("@/components/os/atividade-execucao");
    await montar(createElement(AtividadeExecucao, { osId: "os1", atividadeId: "a1", titulo: "Instalação", osNumero: "OS-1", tipoOs: null }));
    expect(txt($("[data-formulario-atividade=f1]"))).toContain("0 de 2 · Obrigatório ao concluir");
    expect(txt($("[data-resumo-execucao]"))).toContain("Falta responder o formulário.");
    await clicar($("[data-concluir]"));
    expect(gravacoes()).toEqual([]);
    expect(txt($("[data-pendencias-formulario]"))).toBe("formulário “Laudo”: “Conforme?”, “Testado?”.");
    for (const [i, id] of ["k1", "k2"].entries()) {
      respostas[`PUT ${BASE}/execucao/formulario`] = { status: 200, corpo: { formularioId: "f1", campoId: id, resposta: "Sim", arquivoUrl: null } };
      await clicar($$("[data-formulario-atividade=f1] [data-resposta-sim-nao=Sim]")[i]);
    }
    expect(gravacoes().map((c) => c.corpo)).toEqual([{ formularioId: "f1", campoId: "k1", resposta: "Sim" }, { formularioId: "f1", campoId: "k2", resposta: "Sim" }]);
    expect(txt($("[data-formulario-atividade=f1]"))).toContain("2 de 2");
    expect($("[data-pendencias]")).toBeNull();
  });

  it("equipamento sem checklist: com o formulário na atividade, o cartão não pede para cadastrar um", async () => {
    const { EquipamentoExecucaoCard } = await import("@/components/os/execucao-equipamento");
    const e = { vinculoId: "v1", feito: false, observacao: null, itens: [], respostas: {}, fotos: [], formulario: null, completo: false, faltas: { semResposta: [], semFoto: [], semObservacao: [], formulario: null },
      equipamento: { id: "eqA", titulo: "Split Sala 101", tag: null, fabricante: null, local: null, unidade: "Matriz", ativo: true, tipo: { id: "te1", nome: "Split" } } };
    const cartao = (formularioNaAtividade: boolean) => createElement(EquipamentoExecucaoCard, { e, aberto: true, onAlternar: () => {}, acoes: {}, somenteLeitura: false, formularioNaAtividade } as never);
    await montar(createElement("div", null, createElement("div", { id: "com" }, cartao(true)), createElement("div", { id: "sem" }, cartao(false))));
    expect($("#com [data-sem-checklist]")).toBeNull();
    expect(txt($("#com"))).not.toContain("hecklist");
    expect($("#com [aria-label='Observação do equipamento']")).toBeTruthy();
    expect(txt($("#sem [data-sem-checklist]"))).toContain("ainda não tem checklist");
  });
});
