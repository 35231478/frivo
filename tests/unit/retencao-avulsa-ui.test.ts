// @vitest-environment happy-dom
/**
 * 17/12, item 5 — retenção na fonte na NOVA RECEITA avulsa, num DOM de verdade:
 *  - a chave "Reter impostos na fonte?" abre a mesma grade do faturamento, com as alíquotas usuais desmarcadas;
 *  - o Valor vira "Valor da nota"; o líquido aparece na hora e é o que vai como valor da conta (e nas parcelas);
 *  - ligada sem nada marcado não grava; com "Repetir lançamento" não há retenção (a chave some, com o motivo).
 */
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { permissoesTotais, type Permissoes } from "@/lib/permissoes";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;

const nav = vi.hoisted(() => ({ push: vi.fn(), refresh: vi.fn() }));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: nav.push, refresh: nav.refresh, replace: vi.fn(), back: () => {} }),
  usePathname: () => "/financeiro", useSearchParams: () => new URLSearchParams(),
}));
const avisos = vi.hoisted(() => ({ toast: vi.fn() }));
vi.mock("@/components/ui/avisos", async (original) => ({ ...(await original<object>()), toast: avisos.toast }));

let root: Root;
let caixa: HTMLDivElement;
const chamadas: { url: string; metodo: string; corpo: any }[] = [];
const respostas: Record<string, { status: number; corpo: unknown }> = {
  "GET /api/cadastros/contas-bancarias": { status: 200, corpo: [{ id: "cb1", nome: "Conta principal", ativo: true }] },
  "GET /api/cadastros/centros-custo": { status: 200, corpo: [] },
  "GET /api/cadastros/fornecedores": { status: 200, corpo: [{ id: "f1", nome: "Distribuidora Exemplo", ativo: true }] },
  "GET /api/cadastros/categorias-financeiras": { status: 200, corpo: [{ id: "cat1", nome: "Tarifas Bancárias", cor: "#0E7490", ativo: true }] },
  "POST /api/contas-pagar": { status: 201, corpo: { ok: true } },
  "POST /api/contas-receber": { status: 201, corpo: { ok: true } },
};

beforeAll(async () => {
  await import("@/components/ui/avisos");
  await import("@/components/providers/permissoes-provider");
  await import("@/components/financeiro/lancamento/form-lancamento");
}, 120_000);
beforeEach(() => {
  chamadas.length = 0;
  nav.push.mockClear(); avisos.toast.mockClear();
  vi.stubGlobal("fetch", vi.fn(async (url: string, init: RequestInit = {}) => {
    const corpo = init.body ? JSON.parse(String(init.body)) : null;
    const metodo = String(init.method ?? "GET");
    chamadas.push({ url, metodo, corpo });
    const chave = Object.keys(respostas).filter((k) => { const [m, u] = k.split(" "); return m === metodo && url.startsWith(u); }).sort((a, b) => b.length - a.length)[0];
    const r = chave ? respostas[chave] : { status: 200, corpo: [] };
    return new Response(JSON.stringify(r.corpo), { status: r.status, headers: { "Content-Type": "application/json" } });
  }));
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-12-10T15:00:00.000Z"));
});
afterEach(() => { act(() => root?.unmount()); caixa?.remove(); vi.unstubAllGlobals(); vi.useRealTimers(); document.body.innerHTML = ""; });

const esperar = () => act(async () => { for (let i = 0; i < 6; i++) await new Promise((r) => setTimeout(r, 0)); });
async function montar(el: React.ReactElement, permissoes: Permissoes = permissoesTotais()) {
  const { PermissoesProvider } = await import("@/components/providers/permissoes-provider");
  caixa = document.createElement("div");
  document.body.appendChild(caixa);
  root = createRoot(caixa);
  await act(async () => { root.render(createElement(PermissoesProvider, { role: "OPERADOR", permissoes, children: el })); });
  await esperar();
}
const $ = <T extends Element = HTMLElement>(sel: string) => document.querySelector(sel) as T | null;
const txt = (el: Element | null) => (el?.textContent ?? "").replace(/\s+/g, " ").trim();
const clicar = async (el: Element | null) => { expect(el).not.toBeNull(); await act(async () => { (el as HTMLElement).click(); }); await esperar(); };
async function escolher(sel: HTMLSelectElement | null, v: string) {
  expect(sel).toBeTruthy();
  await act(async () => { sel!.value = v; sel!.dispatchEvent(new Event("change", { bubbles: true })); });
  await esperar();
}
const rotuloValor = () => txt($('[data-campo-nome="valor"] label'));

/** A Nova receita já preenchida (cliente, descrição, valor 1.000, categoria), como a página monta */
async function novaReceita() {
  const { FormLancamento } = await import("@/components/financeiro/lancamento/form-lancamento");
  await montar(createElement(FormLancamento, {
    tipo: "receita", contaPadraoId: "cb1", retencao: { aliquotaIss: 5 },
    copia: {
      contraparteId: "c1", competencia: "2026-12-10", descricao: "Laudo técnico", valor: 1000, categoriaId: "cat1", centroCustoId: null,
      codigoReferencia: null, vencimento: "2027-01-10", forma: null, contaBancariaId: "cb1", observacao: null,
    },
  }));
}
const ligar = () => clicar($('[data-reter-na-fonte] [role="switch"]'));
const marcar = async (...ks: string[]) => { for (const k of ks) await clicar($(`[data-grade-retencao-avulsa] [data-marcar="${k}"]`)); };
const post = () => chamadas.filter((c) => c.metodo === "POST" && c.url === "/api/contas-receber");

describe("Retenção na Nova receita", () => {
  it("desligada: nada muda (Valor, sem grade, corpo sem retenção)", async () => {
    await novaReceita();
    expect($("[data-bloco=retencao]")).not.toBeNull();
    expect(txt($("[data-sem-retencao]"))).toContain("a conta sai pelo Valor");
    expect($("[data-grade-retencao-avulsa]")).toBeNull();
    expect(rotuloValor()).toMatch(/^Valor ?\*/);
    await clicar($("[data-salvar]"));
    expect(post()).toHaveLength(1);
    expect(post()[0].corpo.valor).toBe(1000);
    expect(post()[0].corpo).not.toHaveProperty("retencao");
  });

  it("ligada: alíquotas usuais desmarcadas; marcar mostra o líquido e grava o líquido com a retenção", async () => {
    await novaReceita();
    await ligar();
    expect(rotuloValor()).toContain("Valor da nota");
    const aliq = (k: string) => $<HTMLInputElement>(`[data-grade-retencao-avulsa] [data-aliquota="${k}"]`)!;
    expect(["iss", "ir", "pis", "cofins", "csll", "inss"].map((k) => aliq(k).value)).toEqual(["5", "1,5", "0,65", "3", "1", "11"]);
    expect(["iss", "ir"].map((k) => $<HTMLInputElement>(`[data-marcar="${k}"]`)!.checked)).toEqual([false, false]);
    expect(txt($("[data-grade-retencao-avulsa] [data-liquido]"))).toContain("1.000,00");

    await marcar("ir", "pis", "cofins", "csll");
    expect(txt($("[data-grade-retencao-avulsa] [data-liquido]"))).toContain("938,50");
    await clicar($("[data-salvar]"));
    expect(post()).toHaveLength(1);
    expect(post()[0].corpo).toMatchObject({
      clienteId: "c1", valor: 938.5,
      retencao: { valorBruto: 1000, aliquotas: { iss: null, ir: 1.5, pis: 0.65, cofins: 3, csll: 1, inss: null } },
    });
  });

  it("parcelada: as parcelas dividem o líquido", async () => {
    await novaReceita();
    await ligar();
    await marcar("iss");
    await escolher($<HTMLSelectElement>("[data-parcelamento]"), "2");
    await clicar($("[data-salvar]"));
    expect(post()).toHaveLength(1);
    const c = post()[0].corpo;
    expect(c.valor).toBe(950);
    expect(c.parcelas.map((p: any) => p.valor)).toEqual([475, 475]);
  });

  it("ligada sem nada marcado não grava e diz o porquê", async () => {
    await novaReceita();
    await ligar();
    await clicar($("[data-salvar]"));
    expect(post()).toHaveLength(0);
    expect(txt($('[data-campo-nome="retencao"]'))).toContain("Marque ao menos uma retenção");
  });

  it("com Repetir lançamento não há retenção: a chave some, com o motivo", async () => {
    await novaReceita();
    await ligar();
    await marcar("ir");
    await clicar($('[data-chave-repetir] [role="switch"]'));
    expect($("[data-reter-na-fonte]")).toBeNull();
    expect(txt($("[data-retencao-repeticao]"))).toContain("use o contrato");
    expect(rotuloValor()).toContain("Valor de cada ocorrência");
  });
});

/* ───────── 17/12, item 3 na receita avulsa: a regra automática da empresa (Dados fiscais) pelo regime do cliente ───────── */
describe("Retenção na Nova receita com a regra automática da empresa", () => {
  const REGRA = {
    ativa: true, csrf: { modo: "ACIMA_LIMITE" as const, limite: 215.05 }, irrf: { modo: "ACIMA_LIMITE" as const, limite: 10 },
    aliquotas: { pis: 0.65, cofins: 3, csll: 1, ir: 1.5, irOrgaoPublico: 4.8 },
  };
  const ROTA_REGIME = "/api/financeiro/retencoes/regime-cliente";
  const comRegime = (regime: string) => { respostas[`GET ${ROTA_REGIME}`] = { status: 200, corpo: { regime } }; };
  afterEach(() => { delete respostas[`GET ${ROTA_REGIME}`]; });

  async function novaComRegra(regra: typeof REGRA | null = REGRA) {
    const { FormLancamento } = await import("@/components/financeiro/lancamento/form-lancamento");
    await montar(createElement(FormLancamento, {
      tipo: "receita", contaPadraoId: "cb1", retencao: { aliquotaIss: 5, regra },
      copia: {
        contraparteId: "c1", competencia: "2026-12-10", descricao: "Laudo técnico", valor: 1000, categoriaId: "cat1", centroCustoId: null,
        codigoReferencia: null, vencimento: "2027-01-10", forma: null, contaBancariaId: "cb1", observacao: null,
      },
    }));
  }
  const marcadas = () => ["iss", "ir", "pis", "cofins", "csll", "inss"].filter((k) => $<HTMLInputElement>(`[data-grade-retencao-avulsa] [data-marcar="${k}"]`)!.checked);
  const aliq = (k: string) => $<HTMLInputElement>(`[data-grade-retencao-avulsa] [data-aliquota="${k}"]`)!.value;
  async function digitarValor(v: string) {
    const el = $<HTMLInputElement>('[data-campo-nome="valor"] input');
    expect(el).not.toBeNull();
    await act(async () => { Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(el, v); el!.dispatchEvent(new Event("input", { bubbles: true })); });
    await esperar();
  }

  it("regime normal, nota de R$ 1.000: IR, PIS, COFINS e CSLL já vêm marcados, com o porquê; grava o líquido", async () => {
    comRegime("NORMAL");
    await novaComRegra();
    expect(chamadas.filter((c) => c.url.startsWith(ROTA_REGIME)).map((c) => c.url)).toEqual([`${ROTA_REGIME}?clienteId=c1`]);
    await ligar();
    expect(marcadas()).toEqual(["ir", "pis", "cofins", "csll"]);
    expect(txt($("[data-regra-automatica]"))).toContain("PIS, COFINS e CSLL: nota acima de R$ 215,05.");
    expect(txt($("[data-regra-automatica]"))).toContain("IRRF: imposto de R$ 15,00, acima de R$ 10,00.");
    expect($("[data-reaplicar-regra]")).toBeNull();
    expect(txt($("[data-grade-retencao-avulsa] [data-liquido]"))).toContain("938,50");
    await clicar($("[data-salvar]"));
    expect(post()[0].corpo).toMatchObject({ valor: 938.5, retencao: { valorBruto: 1000, aliquotas: { iss: null, ir: 1.5, pis: 0.65, cofins: 3, csll: 1, inss: null } } });
  });

  it("cliente do Simples: só o IRRF; órgão público: IRRF a 4,80%", async () => {
    comRegime("SIMPLES");
    await novaComRegra();
    await ligar();
    expect(marcadas()).toEqual(["ir"]);
    expect(txt($("[data-regra-automatica]"))).toContain("Cliente do Simples: sem PIS, COFINS e CSLL.");
    act(() => root.unmount()); caixa.remove();

    comRegime("ORGAO_PUBLICO");
    await novaComRegra();
    await ligar();
    expect(marcadas()).toEqual(["ir", "pis", "cofins", "csll"]);
    expect(aliq("ir")).toBe("4,8");
    expect(txt($("[data-regra-automatica]"))).toContain("IRRF (órgão público)");
  });

  it("o valor muda a sugestão: até R$ 215,05 e IR até R$ 10,00, nada marcado (com o porquê)", async () => {
    comRegime("NORMAL");
    await novaComRegra();
    await ligar();
    await digitarValor("200");
    expect(marcadas()).toEqual([]);
    expect(txt($("[data-regra-automatica]"))).toContain("PIS, COFINS e CSLL: nota até R$ 215,05, sem retenção.");
    expect(txt($("[data-regra-automatica]"))).toContain("IRRF: imposto de R$ 3,00, até R$ 10,00, sem retenção.");
    // as alíquotas da regra continuam à mão, desmarcadas
    expect(["ir", "pis", "cofins", "csll"].map(aliq)).toEqual(["1,5", "0,65", "3", "1"]);
  });

  it("mexeu na grade: a regra não passa por cima; 'Aplicar a regra de novo' volta à sugestão", async () => {
    comRegime("NORMAL");
    await novaComRegra();
    await ligar();
    await marcar("pis");
    expect(marcadas()).toEqual(["ir", "cofins", "csll"]);
    await digitarValor("2000");
    expect(marcadas()).toEqual(["ir", "cofins", "csll"]);
    await clicar($("[data-reaplicar-regra]"));
    expect(marcadas()).toEqual(["ir", "pis", "cofins", "csll"]);
    expect($("[data-reaplicar-regra]")).toBeNull();
  });

  it("com a chave desligada, avisa que a regra reteria (sem ligar sozinha nem mudar o valor da conta)", async () => {
    comRegime("NORMAL");
    await novaComRegra();
    expect(txt($("[data-aviso-regra]"))).toContain("retenção de IR, PIS, COFINS e CSLL");
    await clicar($("[data-salvar]"));
    expect(post()[0].corpo.valor).toBe(1000);
    expect(post()[0].corpo).not.toHaveProperty("retencao");
  });

  it("sem a regra ligada (ou sem resposta do regime): como antes, sem consulta e tudo desmarcado", async () => {
    await novaComRegra(null);
    expect(chamadas.some((c) => c.url.startsWith(ROTA_REGIME))).toBe(false);
    await ligar();
    expect(marcadas()).toEqual([]);
    expect($("[data-regra-automatica]")).toBeNull();
    expect($("[data-aviso-regra]")).toBeNull();
    act(() => root.unmount()); caixa.remove();

    respostas[`GET ${ROTA_REGIME}`] = { status: 404, corpo: { erro: "Cliente não encontrado. Atualize a página." } };
    await novaComRegra();
    await ligar();
    expect(marcadas()).toEqual([]);
    expect($("[data-regra-automatica]")).toBeNull();
  });
});
