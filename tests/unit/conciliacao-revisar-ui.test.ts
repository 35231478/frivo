// @vitest-environment happy-dom
/**
 * Conciliação bancária, PR3 — Revisar valores na janela Pesquisar lançamento (DOM de verdade) e as regras puras
 * (lib/financeiro/conciliacao):
 *  - com diferença e uma conta em aberto escolhida, aparecem os ajustes que fecham (juros a mais; desconto, tarifa ou
 *    parcial a menos); Conciliar só acende com um escolhido e manda o ajuste;
 *  - sem conta em aberto, só a dica; com a diferença zerada, sem painel e sem ajuste no corpo;
 *  - trocar a seleção limpa o ajuste;
 *  - na 390, Lançamentos arquivados vira cartão (a tabela fica para sm+).
 */
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import {
  ajustesPossiveis, MSG_REVISAR, partesDaBaixa, revisaoDaBusca, textoDoAjuste, type CandidatoFrivo, type LinhaBanco,
} from "@/lib/financeiro/conciliacao";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;

const avisos = vi.hoisted(() => ({ toast: vi.fn(), confirmar: vi.fn(async (_o: unknown) => true) }));
vi.mock("@/components/ui/avisos", async (original) => ({ ...(await original<object>()), toast: avisos.toast, confirmar: avisos.confirmar }));

const cand = (x: Partial<CandidatoFrivo>): CandidatoFrivo => ({
  chave: "cr:c1", origem: "RECEBER_ABERTA", tipo: "ENTRADA", dia: "2026-12-05", valor: 100, descricao: "Serviço R-1", nome: "João", numero: "R-1", href: "/x", contaBancariaId: "c1", ...x,
});
const ABERTA = cand({});
const RECEBIDO = cand({ chave: "r:rc9", origem: "RECEBIMENTO", valor: 30, descricao: "Recebimento R-9", numero: "R-9" });
const linha = (valor: number): LinhaBanco => ({ id: "i1", dia: "2026-12-05", valor, descricao: "PIX JOAO", documento: null });

describe("regras puras do Revisar valores", () => {
  it("os ajustes que fecham cada diferença (centavos)", () => {
    expect(ajustesPossiveis(true, 10500, 10000)).toEqual(["JUROS"]);
    expect(ajustesPossiveis(true, 9000, 10000)).toEqual(["DESCONTO", "TARIFA", "PARCIAL"]);
    expect(ajustesPossiveis(false, 9000, 10000)).toEqual(["DESCONTO", "PARCIAL"]);
    expect(ajustesPossiveis(false, 10400, 10000)).toEqual(["JUROS"]);
    expect(ajustesPossiveis(true, 10000, 10000)).toEqual([]);
    expect(ajustesPossiveis(true, 0, 10000)).toEqual([]);
  });

  it("as partes da baixa: recebimento abate a conta inteira; pagamento é o dinheiro que saiu", () => {
    expect(partesDaBaixa(true, 10000, 10000)).toEqual({ valor: 10000, jurosMulta: 0, desconto: 0, tarifa: 0 });
    expect(partesDaBaixa(true, 10500, 10000, "JUROS")).toEqual({ valor: 10000, jurosMulta: 500, desconto: 0, tarifa: 0 });
    expect(partesDaBaixa(true, 9000, 10000, "DESCONTO")).toEqual({ valor: 10000, jurosMulta: 0, desconto: 1000, tarifa: 0 });
    expect(partesDaBaixa(true, 9750, 10000, "TARIFA")).toEqual({ valor: 10000, jurosMulta: 0, desconto: 0, tarifa: 250 });
    expect(partesDaBaixa(true, 4000, 10000, "PARCIAL")).toEqual({ valor: 4000, jurosMulta: 0, desconto: 0, tarifa: 0 });
    expect(partesDaBaixa(false, 10400, 10000, "JUROS")).toEqual({ valor: 10400, jurosMulta: 400, desconto: 0, tarifa: 0 });
    expect(partesDaBaixa(false, 9500, 10000, "DESCONTO")).toEqual({ valor: 9500, jurosMulta: 0, desconto: 500, tarifa: 0 });
    // o ajuste que não fecha, a tarifa no pagamento e a diferença sem ajuste: nada
    expect(partesDaBaixa(true, 9000, 10000, "JUROS")).toBeNull();
    expect(partesDaBaixa(false, 9000, 10000, "TARIFA")).toBeNull();
    expect(partesDaBaixa(true, 9000, 10000)).toBeNull();
  });

  it("a revisão da busca: só com exatamente uma conta em aberto; a parte dela é o banco menos os outros", () => {
    expect(revisaoDaBusca(linha(140), [ABERTA, RECEBIDO])).toEqual({ chave: "cr:c1", banco: 11000, falta: 10000, ajustes: ["JUROS"] });
    expect(revisaoDaBusca(linha(90), [ABERTA])).toMatchObject({ banco: 9000, ajustes: ["DESCONTO", "TARIFA", "PARCIAL"] });
    expect(revisaoDaBusca(linha(-90), [cand({ chave: "cp:p1", origem: "PAGAR_ABERTA", tipo: "SAIDA" })])).toMatchObject({ ajustes: ["DESCONTO", "PARCIAL"] });
    expect(revisaoDaBusca(linha(90), [RECEBIDO])).toBeNull();
    expect(revisaoDaBusca(linha(90), [ABERTA, cand({ chave: "cr:c2" })])).toBeNull();
    expect(revisaoDaBusca(linha(100), [ABERTA])).toBeNull();
    expect(revisaoDaBusca(linha(20), [ABERTA, RECEBIDO])).toBeNull(); // os outros já passam do banco
  });

  it("os textos de cada ajuste", () => {
    expect(textoDoAjuste("JUROS", true, "R$ 5,00", "")).toEqual({ titulo: "Juros e multa", texto: "R$ 5,00 a mais entram como juros e multa; a conta fica quitada." });
    expect(textoDoAjuste("PARCIAL", false, "R$ 10,00", "R$ 10,00").texto).toBe("A baixa é do que saiu; R$ 10,00 ficam em aberto na conta.");
    expect(textoDoAjuste("TARIFA", true, "R$ 2,50", "").titulo).toBe("Tarifa do banco");
  });
});

let root: Root;
let caixa: HTMLDivElement;
let candidatos: CandidatoFrivo[];
const chamadas: { url: string; metodo: string; corpo: any }[] = [];
let BuscarLancamento: typeof import("@/components/financeiro/conciliacao/buscar-lancamento").BuscarLancamento;

beforeAll(async () => {
  await import("@/components/ui/avisos");
  ({ BuscarLancamento } = await import("@/components/financeiro/conciliacao/buscar-lancamento"));
}, 120_000);
beforeEach(() => {
  chamadas.length = 0;
  avisos.toast.mockClear();
  candidatos = [ABERTA, RECEBIDO];
  vi.stubGlobal("fetch", vi.fn(async (url: string, init: RequestInit = {}) => {
    const metodo = String(init.method ?? "GET");
    chamadas.push({ url, metodo, corpo: init.body ? JSON.parse(String(init.body)) : null });
    const corpo = metodo === "GET" ? { candidatos } : { ok: true };
    return new Response(JSON.stringify(corpo), { status: 200, headers: { "Content-Type": "application/json" } });
  }));
  caixa = document.createElement("div");
  document.body.appendChild(caixa);
  root = createRoot(caixa);
});
afterEach(() => { act(() => root.unmount()); caixa.remove(); vi.unstubAllGlobals(); });

const esperar = async (ms = 0) => { for (let i = 0; i < 5; i++) await act(async () => { await new Promise((r) => setTimeout(r, ms)); }); };
const $ = <T extends Element = HTMLElement>(sel: string) => document.querySelector<T>(sel);
async function abrir(valor: number, onConciliado = vi.fn()) {
  await act(async () => {
    root.render(createElement(BuscarLancamento, { linha: linha(valor), conta: { id: "c1", nome: "Itaú" }, hoje: "2026-12-10", onFechar: vi.fn(), onConciliado }));
  });
  await esperar(60); // a busca espera 250 ms depois de digitar
  return onConciliado;
}
const clicar = async (el: HTMLElement) => { await act(async () => { el.click(); }); await esperar(); };
const escolher = (chave: string) => clicar($<HTMLInputElement>(`table [data-candidato="${chave}"] input[type=checkbox]`)!);
const conciliarBtn = () => $<HTMLButtonElement>("[data-buscar-conciliar]")!;
const texto = (sel: string) => $(sel)!.textContent!.replace(/\s/g, " ");
const ajustes = () => [...document.querySelectorAll<HTMLElement>("[data-revisar-valores] [data-ajuste]")].map((e) => e.dataset.ajuste);

describe("janela Pesquisar lançamento: Revisar valores", () => {
  it("banco a mais (105 x 100): só juros e multa; Conciliar acende depois de escolher e manda o ajuste", async () => {
    const onConciliado = await abrir(105);
    expect(chamadas[0].url).toMatch(/\/buscar\?/);
    await escolher("cr:c1");
    expect(ajustes()).toEqual(["JUROS"]);
    expect(texto("[data-revisar-valores]")).toContain("R$ 5,00 a mais entram como juros e multa");
    expect(conciliarBtn().disabled).toBe(true);
    await clicar($<HTMLInputElement>('[data-ajuste="JUROS"] input')!);
    expect(conciliarBtn().disabled).toBe(false);
    await clicar(conciliarBtn());
    expect(chamadas.at(-1)).toMatchObject({ metodo: "POST", url: "/api/financeiro/conciliacao/i1/conciliar", corpo: { chaves: ["cr:c1"], ajuste: "JUROS" } });
    expect(onConciliado).toHaveBeenCalled();
  });

  it("banco a menos (90 x 100): desconto, tarifa e parcial com o que fica em aberto; trocar a seleção limpa o ajuste", async () => {
    await abrir(90);
    await escolher("cr:c1");
    expect(ajustes()).toEqual(["DESCONTO", "TARIFA", "PARCIAL"]);
    expect(texto('[data-ajuste="PARCIAL"]')).toContain("R$ 10,00 ficam em aberto na conta");
    await clicar($<HTMLInputElement>('[data-ajuste="PARCIAL"] input')!);
    expect(conciliarBtn().disabled).toBe(false);
    await escolher("r:rc9"); // 90 = 30 + 60 da conta: a revisão muda e o ajuste escolhido sai
    expect($<HTMLInputElement>('[data-ajuste="PARCIAL"] input')!.checked).toBe(false);
    expect(conciliarBtn().disabled).toBe(true);
  });

  it("sem conta em aberto entre os escolhidos: só a dica, sem painel", async () => {
    await abrir(90);
    await escolher("r:rc9");
    expect($("[data-revisar-valores]")).toBeNull();
    expect($("[data-dica-revisar]")!.textContent).toBe(MSG_REVISAR.dica);
    expect(conciliarBtn().disabled).toBe(true);
  });

  it("diferença zerada: sem painel, Conciliar acende e o corpo não leva ajuste", async () => {
    await abrir(130);
    await escolher("cr:c1");
    await escolher("r:rc9");
    expect($("[data-revisar-valores]")).toBeNull();
    expect(conciliarBtn().disabled).toBe(false);
    await clicar(conciliarBtn());
    expect(chamadas.at(-1)!.corpo).toEqual({ chaves: ["cr:c1", "r:rc9"] });
  });
});

describe("Lançamentos arquivados na 390", () => {
  it("vira cartão (data, origem, situação, descrição, valor, caixa) e a tabela fica para sm+", () => {
    const s = readFileSync(path.resolve(__dirname, "../../components/financeiro/conciliacao/janelas.tsx"), "utf8");
    const ini = s.indexOf("function LancamentosArquivados");
    const bloco = s.slice(ini, s.indexOf("\nfunction ", ini + 10));
    expect(bloco).toMatch(/sm:hidden[^"]*"[^>]*data-cartoes-arquivados/);
    expect(bloco).toMatch(/hidden sm:block/);
    for (const t of ["Arquivo OFX", "Arquivado", "data-valor", 'type="checkbox"', "Selecionar todos"]) expect(bloco).toContain(t);
  });
});
