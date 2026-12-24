// @vitest-environment happy-dom
/**
 * Item 2 (PMOC 12/2026) — RT e ART HERDADOS, na tela, num DOM de verdade (o servidor é um substituto; a rota e o POST
 * estão em pmoc-rt-art-contrato-pg):
 *  - trocar o contrato no plano traz o RT e a ART do contrato (editáveis), com o aviso no campo; salvar leva os dois;
 *  - o contrato sem RT nem ART não apaga o que estava;
 *  - o plano novo do atalho "Novo plano de manutenção" (com o contrato na URL) já vem com o RT e a ART do contrato, por
 *    cima do RT principal da empresa;
 *  - sem contrato, nada é pedido.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { permissoesTotais, type Permissoes } from "@/lib/permissoes";
import type { PmocDados } from "@/components/pmoc/pmoc-editor";
import { avisoDaHeranca, comRtEArtDoContrato } from "@/lib/pmoc-rt-art-do-contrato";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
Object.defineProperty(window, "innerWidth", { configurable: true, value: 1440 });
const navegacao = vi.hoisted(() => ({ push: vi.fn(), refresh: vi.fn() }));
vi.mock("next-auth/react", () => ({ signOut: () => {}, useSession: () => ({ data: null, update: vi.fn() }) }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: navegacao.refresh, push: navegacao.push, replace: vi.fn() }), usePathname: () => "/pmoc/p1", useSearchParams: () => new URLSearchParams() }));

const AGORA = new Date("2026-11-12T15:00:00.000Z"); // 12:00 em Brasília
const URL_P = "/api/pmocs/p1";

let root: Root; let caixa: HTMLDivElement;
let pedidos: { url: string; metodo: string; corpo: any }[];
let respostas: Record<string, { status: number; corpo: unknown }>;

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(AGORA);
  navegacao.push.mockClear(); navegacao.refresh.mockClear();
  pedidos = []; respostas = {
    "GET /api/tecnicos": { status: 200, corpo: [{ id: "tRita", nome: "Rita Campos (fictícia)" }, { id: "tLia", nome: "Lia Souza (fictícia)" }] },
    "GET /api/equipes?resumo=1": { status: 200, corpo: [{ id: "eqNorte", nome: "Norte" }] },
    "GET /api/contratos?clienteId=c1": { status: 200, corpo: [{ id: "k1", numero: "CT-2027-001", status: "ATIVO" }, { id: "k9", numero: "CT-2020-009", status: "ENCERRADO" }] },
    "GET /api/tecnicos?tipo=RESPONSAVEL_TECNICO": { status: 200, corpo: [{ id: "tPrincipal", nome: "Eng. Principal (fictício)", crea: "CREA-SP 1", principal: true }] },
    "GET /api/pmocs/rt-art-do-contrato?contratoId=k1": { status: 200, corpo: { clienteId: "c1", responsavelTecnicoId: "tRT", rtNome: "Eng. Paula Rezende (fictícia)", rtCrea: "CREA-GO 000000", artId: "art1", artNumero: "ART-0000-FICT" } },
    "GET /api/pmocs/rt-art-do-contrato?contratoId=k9": { status: 200, corpo: { clienteId: "c1", responsavelTecnicoId: null, rtNome: null, rtCrea: null, artId: null, artNumero: null } },
    "GET /api/arts?escolher=1&clienteId=c1&incluir=art1": { status: 200, corpo: [{ id: "art1", numero: "ART-0000-FICT", tipo: "INDIVIDUAL", termino: null, situacao: "VIGENTE", dias: null, encerrada: false }] },
    "GET /api/clientes": { status: 200, corpo: [{ id: "c1", nome: "Clínica Boa Saúde (fictícia)" }] },
    "GET /api/unidades?clienteId=c1": { status: 200, corpo: [{ id: "u1", nome: "Sede Centro", clienteId: "c1" }, { id: "u2", nome: "Anexo", clienteId: "c1" }] },
  };
  vi.stubGlobal("fetch", vi.fn(async (entrada: RequestInfo | URL, init?: RequestInit) => {
    const url = String(entrada); const metodo = init?.method ?? "GET";
    pedidos.push({ url, metodo, corpo: init?.body ? JSON.parse(String(init.body)) : undefined });
    const r = respostas[`${metodo} ${url}`] ?? { status: 200, corpo: [] };
    return new Response(JSON.stringify(r.corpo), { status: r.status, headers: { "content-type": "application/json" } });
  }));
});
afterEach(() => { if (root) act(() => root.unmount()); caixa?.remove(); document.body.innerHTML = ""; root = undefined as unknown as Root; vi.unstubAllGlobals(); vi.restoreAllMocks(); vi.useRealTimers(); });

const $ = <T extends Element = HTMLElement>(s: string) => (document.body.querySelector(s) as T | null);
const $$ = (s: string) => [...document.body.querySelectorAll(s)] as HTMLElement[];
const texto = (el: Element | null) => (el?.textContent ?? "").replace(/\s+/g, " ").trim();
/** Os avisos (toasts) ficam na pilha global entre os testes: vale o último */
const ultimoToast = (tipo = "sucesso") => { const l = document.querySelectorAll(`[data-toast='${tipo}'] [data-toast-texto]`); return texto(l[l.length - 1] ?? null); };
const esperar = async () => { for (let i = 0; i < 6; i++) await act(async () => { await new Promise((r) => setTimeout(r, 2)); }); };
const clicar = async (el: Element | null | undefined) => { expect(el).toBeTruthy(); await act(async () => { (el as HTMLElement).click(); }); await esperar(); };
const escolher = async (el: Element | null, valor: string) => {
  expect(el).toBeTruthy();
  await act(async () => { Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, "value")!.set!.call(el, valor); el!.dispatchEvent(new Event("change", { bubbles: true })); });
  await esperar();
};
async function montar(elemento: React.ReactElement) {
  if (root) { act(() => root.unmount()); caixa.remove(); document.body.innerHTML = ""; }
  caixa = document.createElement("div"); document.body.appendChild(caixa); root = createRoot(caixa);
  await act(async () => { root.render(elemento); });
  await esperar();
}

const Q1 = { id: "q1", nome: "Split recepção", marca: "LG", modelo: "S4", patrimonio: null, tipo: "AR_CONDICIONADO_SPLIT", capacidade: null, setor: null, localizacao: null, ativo: true, unidadeId: "u1", tipoEquipamento: null, unidade: { nome: "Sede Centro", clienteId: "c1" } };
/** Plano publicado e vigente (até 11/11/2027), com RT, ART e um equipamento */
const plano = (extra: Partial<PmocDados> = {}): PmocDados => ({
  id: "p1", nome: "PMOC 2027 — Clínica", descricao: "Texto", clienteId: "c1", unidadeId: "u1", dataInicio: "2026-11-12", dataExpiracao: "2027-11-11",
  status: "PUBLICADO", responsavelTecnicoId: null, rtNome: "Eng. Paula", rtCrea: "CREA-GO 1", artNumero: "ART-1", artArquivoNome: null, artArquivoTipo: null, artArquivoTamanho: null, ativo: true,
  cliente: { id: "c1", nome: "Clínica Boa Saúde (fictícia)", nomeFantasia: null }, unidade: { id: "u1", nome: "Sede Centro", cidade: null, estado: null },
  equipamentos: [{ id: "v1", equipamento: Q1 as any }], tecnicoPadraoId: null, equipePadraoId: null, contratoId: null, ...extra,
});
async function abrirEditor(props: Record<string, unknown> = {}, permissoes: Permissoes = permissoesTotais()) {
  const { Avisos } = await import("@/components/ui/avisos");
  const [{ PmocEditor }, { PermissoesProvider }] = await Promise.all([import("@/components/pmoc/pmoc-editor"), import("@/components/providers/permissoes-provider")]);
  await montar(createElement(PermissoesProvider, { role: "OPERADOR", permissoes, children: createElement("div", null, createElement(PmocEditor, { inicial: plano(), abaInicial: "identificacao", ...props }), createElement(Avisos)) }));
}

const valor = (s: string) => $<HTMLInputElement | HTMLSelectElement>(s)!.value;
const pediuHeranca = () => pedidos.filter((p) => p.url.startsWith("/api/pmocs/rt-art-do-contrato")).map((p) => p.url.split("=")[1]);

describe("a regra", () => {
  const f = { responsavelTecnicoId: "t0", rtNome: "Antigo", rtCrea: "CREA 0", artId: "", artNumero: "ART-ANTIGA", outro: 1 };
  it("o que o contrato tem entra; o que não tem fica", () => {
    expect(comRtEArtDoContrato(f, { responsavelTecnicoId: "t1", rtNome: "Novo", rtCrea: null, artId: null, artNumero: null }))
      .toEqual({ campos: { ...f, responsavelTecnicoId: "t1", rtNome: "Novo", rtCrea: "CREA 0" }, herdou: ["RT"] });
    expect(comRtEArtDoContrato(f, { responsavelTecnicoId: null, rtNome: null, rtCrea: null, artId: null, artNumero: "ART-LEGADA" }))
      .toEqual({ campos: { ...f, artId: "", artNumero: "ART-LEGADA" }, herdou: ["ART"] });
    expect(comRtEArtDoContrato(f, { responsavelTecnicoId: null, rtNome: "  ", rtCrea: null, artId: null, artNumero: " " })).toEqual({ campos: f, herdou: [] });
  });
  it("o aviso", () => {
    expect(avisoDaHeranca(["RT", "ART"], "CT-1")).toBe("O RT e a ART vieram do contrato CT-1. Dá para trocar.");
    expect(avisoDaHeranca(["RT"], null)).toBe("O RT veio do contrato. Dá para trocar.");
    expect(avisoDaHeranca(["ART"], "CT-1")).toBe("A ART veio do contrato CT-1. Dá para trocar.");
    expect(avisoDaHeranca([], "CT-1")).toBe("");
  });
});

describe("RT e ART herdados do contrato, no editor", () => {
  it("trocar o contrato traz o RT e a ART dele (editáveis), com o aviso; salvar leva os dois", async () => {
    await abrirEditor({ inicial: plano({ status: "RASCUNHO" }) });
    expect(pediuHeranca()).toEqual([]); // sem contrato, nada é pedido
    await escolher($("select[aria-label='Contrato do cliente']"), "k1");
    expect(pediuHeranca()).toEqual(["k1"]);
    expect([valor("input[aria-label='Nome do responsável técnico']"), valor("input[aria-label='Registro (CREA/CFT/CRT)']")]).toEqual(["Eng. Paula Rezende (fictícia)", "CREA-GO 000000"]);
    expect(valor("[data-campo-art] select")).toBe("art1");
    expect(texto(document.body)).toContain("O RT e a ART vieram do contrato CT-2027-001. Dá para trocar.");
    expect($<HTMLInputElement>("input[aria-label='Nome do responsável técnico']")!.disabled).toBe(false);
    respostas[`PUT ${URL_P}`] = { status: 200, corpo: plano({ status: "RASCUNHO", contratoId: "k1" }) };
    await clicar($$("button").find((b) => texto(b) === "Salvar"));
    expect(pedidos.find((p) => p.metodo === "PUT")!.corpo).toMatchObject({
      contratoId: "k1", responsavelTecnicoId: "tRT", rtNome: "Eng. Paula Rezende (fictícia)", rtCrea: "CREA-GO 000000", artId: "art1", artNumero: "ART-0000-FICT",
    });
  });

  it("o contrato sem RT nem ART não apaga o que estava (e não avisa)", async () => {
    await abrirEditor({ inicial: plano({ status: "RASCUNHO" }) });
    await escolher($("select[aria-label='Contrato do cliente']"), "k9");
    expect([valor("input[aria-label='Nome do responsável técnico']"), valor("input[aria-label='Registro (CREA/CFT/CRT)']")]).toEqual(["Eng. Paula", "CREA-GO 1"]);
    expect(texto(document.body)).toContain("ART-1 (digitado, sem cadastro)");
    expect(texto(document.body)).not.toContain("Dá para trocar.");
  });

  it("o Novo plano de manutenção do contrato já vem com o RT e a ART dele, por cima do RT principal", async () => {
    await abrirEditor({ inicial: undefined, daObra: { clienteId: "c1", unidadeId: "u1", equipamentoIds: [], numero: null, contratoId: "k1" } });
    expect(pediuHeranca()).toEqual(["k1"]);
    expect(valor("input[aria-label='Nome do responsável técnico']")).toBe("Eng. Paula Rezende (fictícia)");
    expect(valor("[data-campo-art] select")).toBe("art1");
    expect(valor("select[aria-label='Contrato do cliente']")).toBe("k1");
    const nome = $<HTMLInputElement>("input[aria-label='Nome do PMOC']")!;
    await act(async () => { Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(nome, "PMOC 2027 — Sede"); nome.dispatchEvent(new Event("input", { bubbles: true })); });
    await esperar();
    await clicar($$("button").find((b) => texto(b) === "Criar PMOC"));
    expect(pedidos.find((p) => p.metodo === "POST" && p.url === "/api/pmocs")!.corpo).toMatchObject({
      contratoId: "k1", responsavelTecnicoId: "tRT", rtNome: "Eng. Paula Rezende (fictícia)", artId: "art1", artNumero: "ART-0000-FICT",
    });
  });

  it("o plano novo sem contrato fica com o RT principal da empresa", async () => {
    await abrirEditor({ inicial: undefined, daObra: { clienteId: "c1", unidadeId: "u1", equipamentoIds: [], numero: null, contratoId: "" } });
    expect(pediuHeranca()).toEqual([]);
    expect(valor("input[aria-label='Nome do responsável técnico']")).toBe("Eng. Principal (fictício)");
  });
});
