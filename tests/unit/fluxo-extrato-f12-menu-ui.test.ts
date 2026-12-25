// @vitest-environment happy-dom
/**
 * Fluxo e extrato, F12 (docs/fluxo-extrato/proposta.md, Parte 8; pergunta 5): o menu do Financeiro numa lista só, na
 * ordem do Conta Azul, com o menu de verdade num DOM:
 *  - Painel financeiro em cima; depois Contas financeiras (o F9 renomeou Contas bancárias), Visão de competência, Contas a pagar, Contas a receber,
 *    Extrato de movimentações e Fluxo de caixa; o que só o Frivo tem logo depois do vizinho; Cadastros recolhido (com
 *    Fornecedores); Notas fiscais, Notas de compras, Dados fiscais e Custo de pessoal no fim;
 *  - os grupos de antes (Recebimentos, Pagamentos, Tesouraria, Fiscal, Pessoal) saem;
 *  - cada item segue a permissão da página: quem só tem Contas a receber não vê o extrato, a competência nem o fluxo.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { ModulosProvider } from "@/components/providers/modulos-provider";
import { Sidebar } from "@/components/layout/sidebar";
import { montarPermissoes, permissoesTotais, PRESETS, type Permissoes } from "@/lib/permissoes";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
Object.defineProperty(window, "innerWidth", { configurable: true, value: 1440 });
vi.mock("next-auth/react", () => ({ signOut: () => {}, useSession: () => ({ data: null, update: vi.fn() }) }));
const rota = vi.hoisted(() => ({ atual: "/dashboard" }));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh: vi.fn(), push: vi.fn(), replace: vi.fn() }),
  usePathname: () => rota.atual,
  useSearchParams: () => new URLSearchParams(),
}));
vi.mock("@/components/ui/avisos", () => ({ confirmar: async () => true, toast: () => {} }));

let caixa: HTMLDivElement;
let raiz: Root;
beforeEach(() => {
  vi.stubGlobal("fetch", vi.fn(async () => new Response("{}", { status: 200, headers: { "Content-Type": "application/json" } })));
  localStorage.clear(); rota.atual = "/dashboard";
  caixa = document.createElement("div");
  document.body.appendChild(caixa);
  raiz = createRoot(caixa);
});
afterEach(() => {
  act(() => raiz.unmount());
  caixa.remove();
  vi.unstubAllGlobals();
});

const sessao = (permissoes: Permissoes, role = "OPERADOR") =>
  ({ user: { id: "u1", name: "Gabi", email: "g@x.com", empresaId: "e1", role, permissoes, perfilNome: "Gestor", empresaNome: "Clima Total" } }) as any;
const nav = () => caixa.querySelector("nav")!;
/** O que o menu mostra, na ordem: os links e os grupos (pelo rótulo) */
const ordem = () => [...nav().querySelectorAll("a, button[aria-expanded]")].map((e) => e.textContent!.trim());
const botao = (rotulo: string) => [...caixa.querySelectorAll("button")].find((b) => b.textContent?.trim() === rotulo) as HTMLButtonElement | undefined;

function abrirFinanceiro(permissoes: Permissoes, role?: string) {
  act(() => { raiz.render(createElement(ModulosProvider as any, { desligados: [] }, createElement(Sidebar as any, { session: sessao(permissoes, role), variant: "desktop" }))); });
  const b = botao("Financeiro");
  if (b) act(() => { b.click(); });
}

describe("F12: o menu do Financeiro na ordem do Conta Azul", () => {
  it("16/12: a lista na ordem do Conta Azul, depois Faturamento e Cadastros recolhidos", () => {
    abrirFinanceiro(permissoesTotais(), "ADMIN");
    expect(ordem()).toEqual([
      "Painel",
      "Importações", // no alto do menu, como no Conta Azul (auditoria de 23/12)
      "Contas a receber",
      "Inadimplentes", // como no Conta Azul (23/12)
      "Contas a pagar", // Despesas de campo é aba de Contas a pagar (junção de 16/12)
      "Folha do mês", // logo abaixo de Contas a pagar (24/12)
      "Extrato de movimentações",
      "Fluxo de caixa",
      "Visão de competência",
      "Contas financeiras",
      "Notas fiscais",
      "Notas de compras",
      "Relatórios",
      "Fechamento do mês", // saída dos dados (22/12): o mês inteiro para o contador
      "Histórico",
      "Faturamento",
      "Cadastros",
    ]);
    const hrefs = [...nav().querySelectorAll("a")].map((a) => a.getAttribute("href"));
    expect(hrefs.slice(0, 5)).toEqual(["/financeiro", "/financeiro/importacoes", "/financeiro/contas-receber", "/financeiro/relatorios/inadimplentes", "/financeiro/contas-pagar"]);
    // Pedidos de compra fica só no Estoque; Custo de pessoal abre pela página Relatórios
    expect(hrefs).not.toContain("/compras/pedidos");
    expect(hrefs).not.toContain("/financeiro/custo-pessoal");
  });

  it("Faturamento e Cadastros abrem com os itens aprovados; os grupos de antes não existem mais", () => {
    abrirFinanceiro(permissoesTotais(), "ADMIN");
    for (const velho of ["Recebimentos", "Pagamentos", "Tesouraria", "Fiscal", "Pessoal"]) expect(botao(velho), velho).toBeUndefined();
    act(() => { botao("Faturamento")!.click(); });
    let depois = ordem();
    let i = depois.indexOf("Faturamento");
    // Faturar o mês (PR3): o item Medições saiu do menu
    expect(depois.slice(i, i + 3)).toEqual(["Faturamento", "Faturamento de contratos", "Cadastros"]);
    act(() => { botao("Cadastros")!.click(); });
    depois = ordem();
    i = depois.indexOf("Cadastros");
    expect(depois.slice(i, i + 5)).toEqual(["Cadastros", "Categorias", "Centros de custo", "Fornecedores", "Dados fiscais (NFS-e)"]);
    expect(nav().querySelector('a[href="/financeiro/centros-custo"]')).not.toBeNull();
    expect(nav().querySelector('a[href="/financeiro/fiscal"]')).not.toBeNull();
  });

  it("cada item segue a permissão da página: só Contas a receber não vê extrato, competência nem fluxo", () => {
    abrirFinanceiro(montarPermissoes({ financeiro: ["visualizar", "contasReceber"] }));
    const itens = ordem();
    expect(itens).toContain("Contas a receber");
    expect(itens).toContain("Painel");
    for (const fora of ["Extrato de movimentações", "Visão de competência", "Fluxo de caixa", "Histórico", "Medições", "Notas fiscais", "Custo de pessoal"]) {
      expect(itens, fora).not.toContain(fora);
    }
  });
});

describe("24/12: Despesas de campo no menu de quem só as aprova", () => {
  const montar = (permissoes: Permissoes, role?: string) => { rota.atual = "/financeiro/despesas-campo"; act(() => { raiz.render(createElement(ModulosProvider as any, { desligados: [] }, createElement(Sidebar as any, { session: sessao(permissoes, role), variant: "desktop" }))); }); };
  it("o administrador continua no menu do Financeiro, com Contas a pagar", () => {
    montar(permissoesTotais(), "ADMIN");
    expect(ordem()).toContain("Contas a pagar");
    expect(ordem()).not.toContain("Agenda");
  });
  it("o Supervisor pronto tem o item em Equipes, no Operacional, sem o Financeiro", () => {
    montar(PRESETS.SUPERVISOR);
    expect(ordem()).toContain("Despesas de campo");
    expect(ordem()).not.toContain("Contas a pagar");
  });
  it("o perfil gravado antes, sem a permissão, não tem o item", () => {
    montar({ ...PRESETS.SUPERVISOR, equipes: { ...PRESETS.SUPERVISOR.equipes, aprovarDespesas: false } });
    expect(ordem()).not.toContain("Despesas de campo");
  });
});
