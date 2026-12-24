// @vitest-environment happy-dom
/**
 * Pontas soltas do escritório, PR 3: as telas num DOM de verdade (happy-dom, API simulada, dados fictícios).
 *  - O11: salvar o equipamento volta para a origem (?de= da página: o PMOC, a ficha, a lista); sem origem, a
 *    edição volta para a ficha e o cadastro abre a ficha do criado (novo-abre-ficha-ui); a seta do cadastro volta
 *    para a lista; endereço de fora do sistema não é aceito;
 *  - F19: a confirmação do cancelamento da medição diz o que acontece com as contas (contrato/orçamento x demais).
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { permissoesTotais } from "@/lib/permissoes";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;

const nav = vi.hoisted(() => ({ push: [] as string[] }));
vi.mock("next/navigation", () => ({
  useSearchParams: () => new URLSearchParams(),
  usePathname: () => "/",
  useRouter: () => ({ push: (u: string) => nav.push.push(u), replace: () => {}, refresh: () => {}, back: () => {} }),
}));
const avisos = vi.hoisted(() => ({ lista: [] as [string, string][], confirmar: vi.fn(async (_o?: unknown) => true) }));
vi.mock("@/components/ui/avisos", async (orig) => ({
  ...(await orig<typeof import("@/components/ui/avisos")>()),
  toast: (m: string, t = "sucesso") => { avisos.lista.push([m, t]); },
  confirmar: avisos.confirmar,
}));

const chamadas: { url: string; metodo: string }[] = [];
let root: Root | undefined;
let caixa: HTMLDivElement;
const flush = async () => { for (let i = 0; i < 6; i++) await act(async () => { await new Promise((r) => setTimeout(r, 0)); }); };
const $ = <T extends Element = HTMLElement>(sel: string) => caixa.querySelector(sel) as T | null;
const $$ = (sel: string) => [...caixa.querySelectorAll(sel)] as HTMLElement[];
async function clicar(el: Element | null | undefined) {
  expect(el).toBeTruthy();
  await act(async () => { (el as HTMLElement).click(); });
  await flush();
}
async function montar(el: any) {
  const { PermissoesProvider } = await import("@/components/providers/permissoes-provider");
  caixa = document.createElement("div");
  document.body.appendChild(caixa);
  root = createRoot(caixa);
  await act(async () => { root!.render(createElement(PermissoesProvider, { role: "OPERADOR", permissoes: permissoesTotais(), children: el })); });
  await flush();
}

beforeEach(() => {
  nav.push = []; chamadas.length = 0; avisos.lista.length = 0;
  avisos.confirmar.mockClear(); avisos.confirmar.mockImplementation(async () => true);
  globalThis.fetch = vi.fn(async (u: any, init?: RequestInit) => {
    const metodo = (init?.method ?? "GET").toUpperCase();
    const url = String(u);
    chamadas.push({ url, metodo });
    const corpo = url.startsWith("/api/unidades") ? [{ id: "u1", nome: "Matriz", cidade: "Goiânia", clienteId: "c1" }]
      : url === "/api/clientes" ? [{ id: "c1", nome: "Clínica Fictícia Ltda", nomeFantasia: null }]
      : metodo === "GET" ? [] : { ok: true, id: "eq1" };
    return new Response(JSON.stringify(corpo), { status: 200, headers: { "Content-Type": "application/json" } });
  }) as any;
});
async function desmontar() {
  const r = root;
  root = undefined;
  if (r) await act(async () => r.unmount());
  caixa?.remove();
}
afterEach(desmontar);

/* ───────── O11: salvar volta para a origem ───────── */
const EQUIPAMENTO = {
  id: "eq1", nome: "", marca: "Marca Fictícia", modelo: "MF-12", tipo: "AR_CONDICIONADO_SPLIT", unidadeId: "u1",
  unidade: { id: "u1", nome: "Matriz", clienteId: "c1", cliente: { id: "c1", nome: "Clínica Fictícia Ltda", nomeFantasia: null } },
  fotos: [], ativo: true, ordensServico: [], qrcode: null, tipoEquipamento: null,
};

async function montarEdicao(voltar?: string) {
  const { EquipamentoForm } = await import("@/components/forms/equipamento-form");
  await montar(createElement(EquipamentoForm, { initialData: EQUIPAMENTO, voltar }));
}
async function salvarEdicao() {
  await clicar($$("button").find((b) => b.textContent?.trim() === "Salvar"));
  expect(chamadas.some((c) => c.metodo === "PUT" && c.url === "/api/equipamentos/eq1")).toBe(true);
  expect(avisos.lista.at(-1)).toEqual(["Equipamento atualizado.", "sucesso"]);
}
const linkVoltar = () => $<HTMLAnchorElement>('a[title="Voltar"]')!.getAttribute("href");

describe("O11: salvar o equipamento volta para a origem", () => {
  // (cadastros iguais ao Field) Fora do painel sobre a lista, a edição sai por window.location.assign (a navegação
  // suave ficaria presa na rota interceptada de /editar); o destino é o mesmo, então conta como navegação aqui.
  let assign: { mockRestore: () => void } | undefined;
  beforeEach(() => { assign = vi.spyOn(window.location, "assign").mockImplementation((u: string | URL) => { nav.push.push(String(u)); }); });
  afterEach(() => assign?.mockRestore());
  it("veio do PMOC: volta ao plano (e a seta de voltar também)", { timeout: 40000 }, async () => {
    await montarEdicao("/pmoc/p1");
    expect(linkVoltar()).toBe("/pmoc/p1");
    await salvarEdicao();
    expect(nav.push).toEqual(["/pmoc/p1"]);
  });

  it("veio da lista (com os filtros): volta à lista como estava", { timeout: 40000 }, async () => {
    await montarEdicao("/equipamentos?cliente=c1&unidade=u1");
    await salvarEdicao();
    expect(nav.push).toEqual(["/equipamentos?cliente=c1&unidade=u1"]);
  });

  it("sem origem: a edição volta para a ficha do equipamento (não para a lista)", { timeout: 40000 }, async () => {
    await montarEdicao();
    expect(linkVoltar()).toBe("/equipamentos/eq1");
    await salvarEdicao();
    expect(nav.push).toEqual(["/equipamentos/eq1"]);
  });

  it("endereço de fora do sistema no ?de= não é aceito: vai para a ficha", { timeout: 40000 }, async () => {
    for (const externo of ["https://golpe.example.com/", "//golpe.example.com", "/\\golpe.example.com", "javascript:alert(1)", "pmoc/p1"]) {
      nav.push = []; chamadas.length = 0;
      await montarEdicao(externo);
      expect(linkVoltar(), externo).toBe("/equipamentos/eq1");
      await salvarEdicao();
      expect(nav.push, externo).toEqual(["/equipamentos/eq1"]);
      await desmontar();
    }
  });

  it("cadastro novo: a seta volta para a origem (o PMOC); sem origem, para a lista", { timeout: 40000 }, async () => {
    const { EquipamentoForm } = await import("@/components/forms/equipamento-form");
    await montar(createElement(EquipamentoForm, { unidadeIdFixo: "u1", voltar: "/pmoc/p1" }));
    expect($("[data-cadastro-novo]")).not.toBeNull();
    expect(linkVoltar()).toBe("/pmoc/p1");
    await desmontar();
    await montar(createElement(EquipamentoForm, { unidadeIdFixo: "u1" }));
    expect(linkVoltar()).toBe("/equipamentos");
    await desmontar();
    await montar(createElement(EquipamentoForm, { voltar: "//golpe.example.com" }));
    expect(linkVoltar()).toBe("/equipamentos");
  });
});

/* ───────── F19: a confirmação do cancelamento da medição ───────── */
describe("F19: cancelar a medição diz o que acontece com as contas", () => {
  it("contrato ou orçamento volta a previsto; as demais contas geradas são canceladas (medição e fatura)", async () => {
    const { MedicaoAcoes } = await import("@/components/medicao/medicao-acoes");
    for (const avulsa of [false, true]) {
      avisos.confirmar.mockClear();
      await montar(createElement(MedicaoAcoes, { medicaoId: "m1", numero: "MED-2026-0007", tokenPublico: "tok", status: "PC_RECEBIDO", avulsa }));
      // Ajustes do Faturar o mês (ponto 4): o cancelar fica no "Mais opções" (em portal)
      await clicar($("[data-mais-acoes]"));
      await clicar(document.querySelector("[data-menu-acoes] [data-cancelar-medicao]"));
      const o = avisos.confirmar.mock.calls[0][0] as { titulo: string; mensagem: string };
      expect(o.titulo).toBe("Cancelar fatura 2026-0007?");
      expect(o.mensagem).toBe("A conta a receber de contrato ou de orçamento volta a previsto; as demais contas geradas são canceladas.");
      expect(o.mensagem).not.toContain("voltam a previsto");
      await desmontar();
    }
  });
});
