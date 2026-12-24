// @vitest-environment happy-dom
/**
 * QA-65 — "Informar recebimento" da fatura abre com a forma sugerida (a da conta, senão a do orçamento aprovado) e
 * confirma com ela; sem sugestão, Boleto com o banco ligado e Pix sem ele (#1862). A página passa a sugestão; a ficha da fatura usa a mesma regra.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { readFileSync } from "node:fs";
import path from "node:path";
import { montarPermissoes, permissoesTotais } from "@/lib/permissoes";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: () => {}, refresh: () => {}, replace: () => {} }) }));
vi.mock("@/components/ui/avisos", async (orig) => ({ ...(await orig<typeof import("@/components/ui/avisos")>()), toast: () => {} }));

let root: Root;
let caixa: HTMLDivElement;
const chamadas: { url: string; corpo: any }[] = [];

beforeEach(() => {
  chamadas.length = 0;
  vi.stubGlobal("fetch", vi.fn(async (url: string, init: RequestInit = {}) => {
    chamadas.push({ url, corpo: init.body ? JSON.parse(String(init.body)) : null });
    return new Response(JSON.stringify({ ok: true }), { status: 200, headers: { "Content-Type": "application/json" } });
  }));
});
afterEach(() => { act(() => root.unmount()); caixa.remove(); vi.unstubAllGlobals(); });

const txt = (el: Element | null | undefined) => (el?.textContent ?? "").replace(/\s+/g, " ").trim();
const clicar = async (el: Element | null | undefined) => { expect(el).toBeTruthy(); await act(async () => { (el as HTMLElement).click(); }); await act(async () => {}); };

async function montar(props: Record<string, unknown>, permissoes = permissoesTotais()) {
  const { MedicaoAcoes } = await import("@/components/medicao/medicao-acoes");
  const { PermissoesProvider } = await import("@/components/providers/permissoes-provider");
  caixa = document.createElement("div"); document.body.appendChild(caixa); root = createRoot(caixa);
  const acoes = createElement(MedicaoAcoes, { medicaoId: "m40", numero: "40", tokenPublico: "tok", status: "PC_RECEBIDO", avulsa: true, ...props } as any);
  await act(async () => { root.render(createElement(PermissoesProvider, { role: "OPERADOR", permissoes, children: acoes })); });
  await act(async () => {});
}
async function abrirPagamento() {
  // Ajustes do Faturar o mês (ponto 4): fora do próximo passo, o "Informar recebimento" fica no "Mais opções"
  if (!caixa.querySelector("[data-registrar-pagamento]")) await clicar(caixa.querySelector("[data-mais-acoes]"));
  await clicar(caixa.querySelector("[data-registrar-pagamento]") ?? document.querySelector("[data-menu-acoes] [data-registrar-pagamento]"));
  return [...caixa.querySelectorAll("select")].find((s) => txt(s.closest("label, div")).includes("Forma de pagamento")) ?? caixa.querySelectorAll("select")[0];
}
const confirmar = () => clicar([...caixa.querySelectorAll("button")].find((b) => txt(b).includes("Confirmar recebimento")));

describe("Informar recebimento da fatura: permissão de Contas a Receber", () => {
  it("sem ela, o botão não aparece nem no Mais opções; as outras ações continuam", async () => {
    await montar({}, montarPermissoes({ financeiro: ["visualizar", "medicoes"] }));
    await clicar(caixa.querySelector("[data-mais-acoes]"));
    expect(document.querySelector("[data-cancelar-medicao]")).toBeTruthy();
    expect(document.querySelector("[data-registrar-pagamento]")).toBeNull();
    expect(txt(document.body)).not.toContain("Informar recebimento");
  });
});

describe("QA-65: Informar recebimento da fatura", () => {
  it("orçamento aprovado com PIX: abre com PIX e confirma com PIX", async () => {
    await montar({ formaSugerida: "PIX" });
    const sel = await abrirPagamento();
    expect((sel as HTMLSelectElement).value).toBe("PIX");
    await confirmar();
    expect(chamadas.at(-1)).toMatchObject({ url: "/api/medicoes/m40/acao", corpo: { acao: "REGISTRAR_PAGAMENTO", formaPagamento: "PIX" } });
  });
  it("sem sugestão (ou com valor que não é forma de recebimento): Boleto com o banco ligado, Pix sem ele", async () => {
    await montar({ formaSugerida: null });
    expect(((await abrirPagamento()) as HTMLSelectElement).value).toBe("PIX");
    act(() => root.unmount()); caixa.remove();
    await montar({ formaSugerida: null, bancoAtivo: true });
    expect(((await abrirPagamento()) as HTMLSelectElement).value).toBe("BOLETO");
    act(() => root.unmount()); caixa.remove();
    await montar({ formaSugerida: "À vista" });
    expect(((await abrirPagamento()) as HTMLSelectElement).value).toBe("PIX");
  });
  it("a página da fatura passa a sugestão do servidor (a regra única de lib/faturamento/forma-recebimento-server)", () => {
    const pagina = readFileSync(path.resolve(__dirname, "../../app/(dashboard)/financeiro/faturas/[id]/page.tsx"), "utf8");
    expect(pagina).toContain("formaRecebimentoDaMedicao(medicao.id, empresaId)");
    expect(pagina).toContain("formaSugerida={formaSugerida}");
  });
});
