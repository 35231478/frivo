// @vitest-environment happy-dom
/**
 * Fluxo e extrato, F9: o cadastro da conta financeira em passos, num DOM de verdade (happy-dom).
 *  - nova: só o passo 1 aberto; escolher o tipo abre o passo 2 com os campos do tipo; Salvar só acende no fim;
 *  - o passo feito fecha com o resumo e "Editar";
 *  - a conta já criada abre com os três passos fechados; sem tipo (a antiga), abre no passo 1;
 *  - o que vai para o servidor: o tipo, os dados do tipo e o saldo.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }), usePathname: () => "/financeiro/contas-financeiras", useSearchParams: () => new URLSearchParams() }));
vi.mock("@/components/ui/avisos", () => ({ toast: vi.fn(), confirmar: vi.fn(async () => true) }));
vi.mock("@/components/providers/permissoes-provider", () => ({ usePermissoes: () => ({ pode: () => true }) }));

let caixa: HTMLDivElement; let root: Root;
let fetchMock: ReturnType<typeof vi.fn>;
beforeEach(() => {
  fetchMock = vi.fn(async (url: string, o?: { method?: string }) => {
    if (String(url).startsWith("/api/cadastros/contas-bancarias?")) return { ok: true, json: async () => ({ itens: [{ id: "inter", nome: "Inter PJ" }] }) };
    return { ok: true, json: async () => ({ id: "nova", nome: "X", ...(o?.method ? {} : {}) }) };
  });
  (globalThis as any).fetch = fetchMock;
});
afterEach(() => { act(() => root.unmount()); caixa.remove(); document.body.innerHTML = ""; });

const $ = <T extends Element = HTMLElement>(sel: string) => document.body.querySelector(sel) as T | null;
const txt = (el: Element | null) => (el?.textContent ?? "").replace(/\s+/g, " ").trim();
const clicar = async (el: Element | null) => { expect(el).toBeTruthy(); await act(async () => { (el as HTMLElement).click(); }); };
const escrever = async (sel: string, v: string) => {
  const el = $<HTMLInputElement>(sel)!;
  expect(el).toBeTruthy();
  await act(async () => {
    const proto = el instanceof HTMLSelectElement ? HTMLSelectElement.prototype : HTMLInputElement.prototype;
    Object.getOwnPropertyDescriptor(proto, "value")!.set!.call(el, v);
    el.dispatchEvent(new Event(el instanceof HTMLSelectElement ? "change" : "input", { bubbles: true }));
  });
};

async function montar(item: Record<string, unknown> | null, extra: Record<string, unknown> = {}) {
  const { EditorContaBancaria } = await import("@/components/cadastros/editores/editor-conta-bancaria");
  caixa = document.createElement("div");
  document.body.appendChild(caixa);
  root = createRoot(caixa);
  const onSalvo = vi.fn();
  await act(async () => { root.render(createElement(EditorContaBancaria, { item, aberto: true, onFechar: vi.fn(), onSalvo, aoMudarFora: vi.fn(), ...extra } as any)); });
  await act(async () => {});
  return onSalvo;
}
const salvar = () => $<HTMLButtonElement>("[data-salvar-conta]")!;

describe("F9: o cadastro em passos", () => {
  it("nova caixinha: o tipo, o nome, o saldo; Salvar só no fim; o que vai para o servidor", async () => {
    const onSalvo = await montar(null);
    expect($('[data-passo="1"]')!.hasAttribute("data-passo-aberto")).toBe(true);
    expect($('[data-passo="2"]')!.hasAttribute("data-passo-aberto")).toBe(false);
    expect(salvar().disabled).toBe(true);
    await clicar($('[data-tipo-conta="CAIXINHA"]'));
    expect(txt($('[data-passo="1"] [data-resumo-passo]'))).toBe("Conta Caixinha");
    expect(txt($('[data-passo="2"]'))).toContain("Nome da conta caixinha");
    expect($('[data-campo-banco]')).toBeNull();
    await clicar($('[data-passo="2"] [data-continuar]'));
    expect(txt($('[data-passo="2"]'))).toContain("Informe o nome da conta caixinha.");
    await escrever('[data-campo="nome"]', "Dinheiro");
    await clicar($('[data-passo="2"] [data-continuar]'));
    expect($('[data-passo="3"]')!.hasAttribute("data-passo-aberto")).toBe(true);
    expect(txt($('[data-passo="3"]'))).toMatch(/Início dos lançamentos no Frivo.*Saldo final da conta no dia anterior/);
    await escrever('[data-campo="saldoInicial"]', "150,00");
    await escrever('[aria-label="Início dos lançamentos no Frivo"]', "01/12/2026");
    await clicar($('[data-passo="3"] [data-continuar]'));
    expect(salvar().disabled).toBe(false);
    await clicar(salvar());
    const [url, o] = fetchMock.mock.calls.find(([, op]) => op?.method === "POST")!;
    expect(url).toBe("/api/cadastros/contas-bancarias");
    expect(JSON.parse(o.body)).toMatchObject({ tipo: "CAIXINHA", nome: "Dinheiro", saldoInicial: "150,00", saldoInicialEm: "2026-12-01", padrao: false });
    expect(onSalvo).toHaveBeenCalled();
  });

  it("conta corrente pede banco, agência, conta, nome e modalidade; cartão pede os dados do cartão e não é padrão", async () => {
    await montar(null);
    await clicar($('[data-tipo-conta="CORRENTE"]'));
    for (const r of ["Banco", "Agência (sem dígito)", "Conta (com dígito)", "Nome da conta", "Modalidade da conta", "Use esta conta como padrão ao criar receitas e despesas"]) {
      expect(txt($('[data-passo="2"]'))).toContain(r);
    }
    await clicar($('[data-editar-passo="1"]'));
    await clicar($('[data-tipo-conta="CARTAO_CREDITO"]'));
    const p2 = txt($('[data-passo="2"]'));
    for (const r of ["Nome do cartão", "Últimos 4 números do cartão", "Bandeira do cartão", "Emissor do cartão", "Conta padrão para pagamento", "Dia do fechamento", "Dia do vencimento"]) {
      expect(p2).toContain(r);
    }
    expect(p2).not.toContain("Use esta conta como padrão");
    expect(fetchMock.mock.calls.some(([u]) => String(u).startsWith("/api/cadastros/contas-bancarias?ativo=sim"))).toBe(true);
  });

  it("as outras opções; a conta já criada abre fechada com o resumo; a antiga, sem tipo, abre no passo 1", async () => {
    await montar(null);
    expect($('[data-tipo-conta="POUPANCA"]')).toBeNull();
    await clicar($("[data-outras-opcoes]"));
    expect($('[data-tipo-conta="POUPANCA"]')).toBeTruthy();
    act(() => root.unmount()); caixa.remove();

    await montar({ id: "c1", nome: "Inter PJ", ativo: true, tipo: "CORRENTE", codigoBanco: "077", agencia: "0001", conta: "12345-6", modalidade: "PJ", saldoInicial: 100, saldoInicialEm: "2026-12-01" });
    expect(document.querySelectorAll("[data-passo-aberto]").length).toBe(0);
    expect(txt($('[data-passo="2"] [data-resumo-passo]'))).toMatch(/^Inter PJ · .*0001 \/ 12345-6$/);
    expect(salvar().disabled).toBe(false);
    act(() => root.unmount()); caixa.remove();

    await montar({ id: "c2", nome: "Conta antiga", ativo: true, tipo: null, saldoInicial: null, saldoInicialEm: null });
    expect($('[data-passo="1"]')!.hasAttribute("data-passo-aberto")).toBe(true);
    expect(salvar().disabled).toBe(true);
  });

  it("Editar saldo inicial (o detalhe da conta) abre direto no passo 3", async () => {
    await montar({ id: "c1", nome: "Dinheiro", ativo: true, tipo: "CAIXINHA", saldoInicial: 0, saldoInicialEm: "2026-12-01" }, { passoInicial: 3 });
    expect($('[data-passo="3"]')!.hasAttribute("data-passo-aberto")).toBe(true);
    expect($('[data-passo="2"]')!.hasAttribute("data-passo-aberto")).toBe(false);
  });
});
