// @vitest-environment happy-dom
/**
 * "Gerar medições do mês", num DOM de verdade: o resultado diz quantas saíram e, quando há contrato
 * ativo FORA DA VIGÊNCIA no mês escolhido, diz quais (até 3 nomes) com a explicação na ⓘ.
 */
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;

const nav = vi.hoisted(() => ({ refresh: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: nav.refresh, push: () => {}, replace: () => {} }) }));

let root: Root;
let caixa: HTMLDivElement;
let resposta: any;
const corpos: any[] = [];

beforeAll(async () => { await import("@/components/medicao/gerar-medicoes-mes"); }, 120_000);
beforeEach(() => {
  corpos.length = 0;
  globalThis.fetch = vi.fn(async (_u: any, init?: RequestInit) => {
    corpos.push(JSON.parse(String(init?.body ?? "{}")));
    return new Response(JSON.stringify(resposta), { status: 200, headers: { "Content-Type": "application/json" } });
  }) as any;
  caixa = document.createElement("div");
  document.body.appendChild(caixa);
  root = createRoot(caixa);
});
afterEach(() => { act(() => root.unmount()); caixa.remove(); });

async function gerar() {
  const { GerarMedicoesMes } = await import("@/components/medicao/gerar-medicoes-mes");
  await act(async () => root.render(createElement(GerarMedicoesMes)));
  await act(async () => { [...caixa.querySelectorAll("button")].find((b) => b.textContent?.includes("Gerar medições do mês"))!.click(); });
  expect(caixa.textContent).toContain("contrato ativo e vigente no mês");
  await act(async () => { [...caixa.querySelectorAll("button")].find((b) => b.textContent?.includes("Gerar agora"))!.click(); });
  await act(async () => { await new Promise((r) => setTimeout(r, 0)); });
}

describe("Gerar medições do mês", () => {
  it("contratos fora da vigência: quantos, quais (até 3) e a ⓘ explica — fora de qualquer botão", async () => {
    resposta = { ok: true, criadas: 2, ignoradas: 1, foraDaVigencia: ["CT-1", "CT-2", "CT-3", "CT-4"], resultado: [] };
    await gerar();
    expect(caixa.textContent).toContain("2 criadas, 1 ignorada."); // FIN-09: plural calculado, sem "(s)"
    const linha = caixa.querySelector("[data-fora-vigencia]")!;
    expect(linha.textContent).toContain("4 contratos fora da vigência: CT-1, CT-2, CT-3…");
    const dica = linha.querySelector<HTMLButtonElement>('button[aria-label*="Fora da vigência"]')!;
    expect(dica.parentElement!.closest("button, a")).toBeNull();
    expect(document.getElementById(dica.getAttribute("aria-describedby")!)!.textContent).toContain("não gera mensalidade, mesmo com status Ativo");
    expect(nav.refresh).toHaveBeenCalled();
  });
  it("um só: no singular; nenhum: a linha não aparece", async () => {
    resposta = { ok: true, criadas: 1, ignoradas: 0, foraDaVigencia: ["CT-9"], resultado: [] };
    await gerar();
    expect(caixa.querySelector("[data-fora-vigencia]")!.textContent).toContain("1 contrato fora da vigência: CT-9");
    act(() => root.unmount());
    root = createRoot(caixa);
    resposta = { ok: true, criadas: 1, ignoradas: 0, foraDaVigencia: [], resultado: [] };
    await gerar();
    expect(caixa.querySelector("[data-fora-vigencia]")).toBeNull();
    // Servidor antigo (sem o campo): também não aparece
    act(() => root.unmount());
    root = createRoot(caixa);
    resposta = { ok: true, criadas: 0, ignoradas: 0, resultado: [] };
    await gerar();
    expect(caixa.querySelector("[data-fora-vigencia]")).toBeNull();
  });
  it("QA-47/QA-34: mês e ano com rótulo; a regra do vencimento na ⓘ, antes de gerar", async () => {
    const { GerarMedicoesMes } = await import("@/components/medicao/gerar-medicoes-mes");
    await act(async () => root.render(createElement(GerarMedicoesMes)));
    await act(async () => { [...caixa.querySelectorAll("button")].find((b) => b.textContent?.includes("Gerar medições do mês"))!.click(); });
    expect(caixa.querySelector("[data-gerar-mes]")!.closest("label")!.textContent).toContain("Mês");
    expect(caixa.querySelector("[data-gerar-ano]")!.closest("label")!.textContent).toContain("Ano");
    const dica = caixa.querySelector<HTMLButtonElement>('[data-regra-vencimento] button[aria-label*="Vencimento"]')!;
    expect(document.getElementById(dica.getAttribute("aria-describedby")!)!.textContent).toContain("o vencimento mais tarde entre eles");
  });
  it("PR3-A: contratos sem cobrança neste mês e os do faturamento automático aparecem, cada um com a sua ⓘ", async () => {
    resposta = { ok: true, criadas: 1, ignoradas: 0, foraDaVigencia: [], semCobrancaNoMes: ["CT-T1", "CT-T2"], peloAutomatico: ["CT-A"], resultado: [] };
    await gerar();
    const sem = caixa.querySelector("[data-sem-cobranca-mes]")!;
    expect(sem.textContent).toContain("2 contratos sem cobrança neste mês: CT-T1, CT-T2");
    const auto = caixa.querySelector("[data-pelo-automatico]")!;
    expect(auto.textContent).toContain("1 contrato fica com o faturamento automático: CT-A");
    for (const [linha, rotulo, texto] of [[sem, "Sem cobrança neste mês", "só cobra no 1º mês de cada período"], [auto, "Faturamento automático", "Financeiro › Faturamento de contratos"]] as const) {
      const dica = linha.querySelector<HTMLButtonElement>(`button[aria-label*="${rotulo}"]`)!;
      expect(dica.parentElement!.closest("button, a")).toBeNull();
      expect(document.getElementById(dica.getAttribute("aria-describedby")!)!.textContent).toContain(texto);
    }
    act(() => root.unmount());
    root = createRoot(caixa);
    resposta = { ok: true, criadas: 1, ignoradas: 0, foraDaVigencia: [], resultado: [] };
    await gerar();
    expect(caixa.querySelector("[data-sem-cobranca-mes]")).toBeNull();
    expect(caixa.querySelector("[data-pelo-automatico]")).toBeNull();
  });
  it("Varredura 16/12: sem medição criada, o resumo é neutro (sem o verde de sucesso)", async () => {
    resposta = { ok: true, criadas: 0, ignoradas: 6, foraDaVigencia: [], resultado: [] };
    await gerar();
    const nada = caixa.querySelector("[data-resumo-geracao='nada']")!;
    expect(nada.textContent).toBe(" Nenhuma medição criada; 6 ignoradas.");
    expect(nada.className).not.toContain("ok-");
    expect(caixa.querySelector("[data-resumo-geracao='criou']")).toBeNull();
    act(() => root.unmount());
    root = createRoot(caixa);
    resposta = { ok: true, criadas: 0, ignoradas: 0, foraDaVigencia: [], resultado: [] };
    await gerar();
    expect(caixa.querySelector("[data-resumo-geracao='nada']")!.textContent).toBe(" Nenhuma medição criada.");
    act(() => root.unmount());
    root = createRoot(caixa);
    resposta = { ok: true, criadas: 2, ignoradas: 1, foraDaVigencia: [], resultado: [] };
    await gerar();
    expect(caixa.querySelector("[data-resumo-geracao='criou']")!.className).toContain("ok-");
    expect(caixa.querySelector("[data-resumo-geracao='nada']")).toBeNull();
  });
  it("QA-32: contrato com a conta do mês já lançada aparece como Já cobrado, com o link da conta", async () => {
    resposta = { ok: true, criadas: 0, ignoradas: 1, foraDaVigencia: [], jaCobrados: [{ contrato: "CT-45", conta: { id: "cr1", numero: "CT-45/202701" } }], resultado: [] };
    await gerar();
    const bloco = caixa.querySelector("[data-ja-cobrados]")!;
    expect(bloco.textContent).toContain("Já cobrado");
    expect(bloco.querySelector("[data-ja-cobrado='CT-45']")!.textContent).toBe("CT-45: conta CT-45/202701");
    expect(bloco.querySelector("[data-conta-ja-cobrada]")!.getAttribute("href")).toBe("/financeiro/contas-receber?conta=cr1&periodo=todos");
    act(() => root.unmount());
    root = createRoot(caixa);
    resposta = { ok: true, criadas: 1, ignoradas: 0, foraDaVigencia: [], resultado: [] };
    await gerar();
    expect(caixa.querySelector("[data-ja-cobrados]")).toBeNull();
  });
});
