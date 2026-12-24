// @vitest-environment happy-dom
/**
 * Maiores inadimplentes (pedido do Edione, 24/12): um bloco do Personalizar, desligado por padrão, no formato dos outros
 * quadros de baixo. Cada valor abre as contas vencidas do cliente; ligar em Personalizar põe o bloco no painel.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { SecaoInadimplentes } from "@/components/dashboard/secao-inadimplentes";
import { PersonalizarDashboard } from "@/components/dashboard/personalizar-dashboard";
import { aplicarPreferencia, blocosPermitidos, COOKIE_PAINEL, lerPreferencia } from "@/lib/dashboard/blocos";
import { permissoesTotais } from "@/lib/permissoes";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
const nav = vi.hoisted(() => ({ refresh: vi.fn(), push: () => {}, replace: () => {} }));
vi.mock("next/navigation", () => ({ useRouter: () => nav, usePathname: () => "/financeiro", useSearchParams: () => new URLSearchParams() }));

let caixa: HTMLDivElement, raiz: Root;
const limpar = () => { document.cookie = `${COOKIE_PAINEL.financeiro}=; max-age=0; path=/`; };
beforeEach(() => { limpar(); caixa = document.body.appendChild(document.createElement("div")); raiz = createRoot(caixa); });
afterEach(() => { act(() => raiz.unmount()); caixa.remove(); limpar(); });
const render = (el: React.ReactElement) => act(() => { raiz.render(el); });
const txt = () => (caixa.textContent ?? "").replace(/\s+/g, " ").trim();

describe("Maiores inadimplentes", () => {
  it("o cliente, o atraso e o saldo, que abre as vencidas dele; Ver todos abre Inadimplentes", () => {
    render(createElement(SecaoInadimplentes, { d: { clientes: 12, maiores: [
      { clienteId: "c1", nome: "Mercado Boa Vista", valor: 12000, dias: 45, parcelas: 2 }, { clienteId: null, nome: "—", valor: 300, dias: 1, parcelas: 1 },
    ] } }));
    expect(txt()).toMatch(/^Maiores inadimplentes ?Ver todos \(12\)/);
    expect(txt()).toContain("45 dias de atraso");
    expect(txt()).toContain("1 dia de atraso");
    expect(caixa.querySelector('[data-link-secao="inadimplentes"]')!.getAttribute("href")).toBe("/financeiro/relatorios/inadimplentes");
    expect([...caixa.querySelectorAll('[data-numero-painel="inadimplente"]')].map((a) => a.getAttribute("href")))
      .toEqual(["/financeiro/contas-receber?clienteId=c1&card=VENCIDO&periodo=todos"]); // a sem cliente não vira link para a lista toda
  });

  it("sem conta vencida, diz isso e não oferece Ver todos", () => {
    render(createElement(SecaoInadimplentes, { d: { clientes: 0, maiores: [] } }));
    expect(txt()).toContain("Nenhuma conta vencida.");
    expect(caixa.querySelector('[data-link-secao="inadimplentes"]')).toBeNull();
  });

  it("Personalizar: começa oculto; ligar e salvar põe no painel; Restaurar padrão tira", () => {
    const permitidos = blocosPermitidos("financeiro", permissoesTotais());
    const agora = () => aplicarPreferencia(permitidos, lerPreferencia(document.cookie.split("; ").find((c) => c.startsWith(`${COOKIE_PAINEL.financeiro}=`))?.split("=")[1]));
    const abrir = () => {
      const { todos, ocultos } = agora();
      render(createElement(PersonalizarDashboard, { key: Math.random(), painel: "financeiro", blocos: todos.map(({ id, titulo, descricao }) => ({ id, titulo, descricao })), ocultosIniciais: ocultos }));
      act(() => (document.querySelector('[data-acao="personalizar-dashboard"]') as HTMLElement).click());
    };
    const botao = (rotulo: string) => [...document.querySelectorAll("button")].find((b) => b.getAttribute("aria-label") === rotulo || b.textContent?.trim() === rotulo)!;
    abrir();
    act(() => botao("Mostrar Maiores inadimplentes").click());
    act(() => botao("Salvar").click());
    expect(nav.refresh).toHaveBeenCalled();
    expect(agora().visiveis.map((b) => b.id)).toEqual(["receber-pagar", "saldo", "fluxo", "faturamento", "inadimplentes"]);
    abrir();
    expect(botao("Ocultar Maiores inadimplentes")).toBeTruthy();
    act(() => botao("Restaurar padrão").click());
    expect(agora().visiveis.map((b) => b.id)).not.toContain("inadimplentes");
  });
});
