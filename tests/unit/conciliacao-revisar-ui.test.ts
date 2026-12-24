// @vitest-environment happy-dom
/**
 * Conciliação bancária, PR3 — Revisar valores na janela Pesquisar lançamento (DOM de verdade) e as regras puras
 * (lib/financeiro/conciliacao):
 *  - Revisar valores mostra cada escolhido com juros, multa, desconto, tarifa e baixa parcial, vários de uma vez;
 *  - Conciliar só acende com a diferença zerada; sem conta em aberto, Revisar valores fica apagado;
 *  - todas as contas, filtros, ordem, marcar todos, o que veio de outra conta e quem não pode lançar;
 *  - na 390, Lançamentos arquivados vira cartão (a tabela fica para sm+).
 */
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import {
  ajustesPossiveis, partesDaBaixa, revisaoDaBusca, textoDoAjuste, type CandidatoFrivo, type LinhaBanco,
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
let fora: CandidatoFrivo[] = [];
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
  fora = [];
  vi.stubGlobal("fetch", vi.fn(async (url: string, init: RequestInit = {}) => {
    const metodo = String(init.method ?? "GET");
    chamadas.push({ url, metodo, corpo: init.body ? JSON.parse(String(init.body)) : null });
    const corpo = metodo === "GET" ? { candidatos, fora } : { ok: true };
    return new Response(JSON.stringify(corpo), { status: 200, headers: { "Content-Type": "application/json" } });
  }));
  caixa = document.createElement("div");
  document.body.appendChild(caixa);
  root = createRoot(caixa);
});
afterEach(() => { act(() => root.unmount()); caixa.remove(); vi.unstubAllGlobals(); });

const esperar = async (ms = 0) => { for (let i = 0; i < 5; i++) await act(async () => { await new Promise((r) => setTimeout(r, ms)); }); };
const $ = <T extends Element = HTMLElement>(sel: string) => document.querySelector<T>(sel);
async function abrir(valor: number, onConciliado = vi.fn(), podeLancar = { entrada: true, saida: true }) {
  await act(async () => {
    root.render(createElement(BuscarLancamento, { linha: linha(valor), conta: { id: "c1", nome: "Itaú" }, hoje: "2026-12-10", podeLancar, onFechar: vi.fn(), onConciliado }));
  });
  await esperar(60); // a busca espera 250 ms depois de digitar
  return onConciliado;
}
const clicar = async (el: HTMLElement) => { await act(async () => { el.click(); }); await esperar(); };
const escolher = (chave: string) => clicar($<HTMLInputElement>(`table [data-candidato="${chave}"] input[type=checkbox]`)!);
const conciliarBtn = () => $<HTMLButtonElement>("[data-buscar-conciliar]")!;
const texto = (sel: string) => $(sel)!.textContent!.replace(/\s/g, " ");

const digitar = async (el: HTMLInputElement, v: string) => {
  await act(async () => { el.focus(); Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(el, v); el.dispatchEvent(new Event("input", { bubbles: true })); el.blur(); });
  await esperar();
};
const campoDe = (chave: string, k: string) => $<HTMLInputElement>(`[data-revisar="${chave}"] [data-revisar-campo="${k}"]`)!;

describe("Pesquisar lançamento: a atrasada fora do período", () => {
  it("avisa quantas contas em aberto têm o mesmo valor e Mostrar na lista abre o período até o vencimento dela", async () => {
    fora = [cand({ chave: "cr:velha", dia: "2026-08-10", vencimento: "2026-08-10" })];
    await abrir(100);
    expect(texto("[data-fora-do-periodo]")).toContain("1 conta em aberto com o mesmo valor, fora do período.");
    await clicar($("[data-ver-fora]")!);
    await esperar(60);
    const u = new URL(chamadas.at(-1)!.url, "http://x");
    expect([u.searchParams.get("de"), u.searchParams.get("ate")]).toEqual(["2026-08-10", linha(100).dia]);
  });
  it("pesquisa que não acha no período: o aviso fala da pesquisa, e Mostrar na lista mantém o nome procurado", async () => {
    await abrir(100);
    fora = [cand({ chave: "cr:nota", valor: 1500, dia: "2026-12-30", vencimento: "2026-12-30" })];
    await digitar($<HTMLInputElement>("[data-buscar-q]")!, "conserto");
    await esperar(300);
    expect(texto("[data-fora-do-periodo]")).toContain("1 conta em aberto com esta pesquisa, fora do período.");
    await clicar($("[data-ver-fora]")!);
    await esperar(300);
    const u = new URL(chamadas.at(-1)!.url, "http://x");
    expect([u.searchParams.get("q"), u.searchParams.get("ate")]).toEqual(["conserto", "2026-12-30"]);
  });
  it("sem nenhuma, nada aparece", async () => {
    await abrir(100);
    expect($("[data-fora-do-periodo]")).toBeNull();
  });
});

describe("Pesquisar lançamento: Revisar valores", () => {
  it("banco a mais (105 x 100): abre com a diferença em Juros; Conciliar manda a revisão do lançamento", async () => {
    const onConciliado = await abrir(105);
    expect(chamadas[0].url).toMatch(/\/buscar\?/);
    await escolher("cr:c1");
    expect(conciliarBtn().disabled).toBe(true);
    await clicar($("[data-abrir-revisar]")!);
    expect(texto("[data-diferenca]")).toBe("R$ 0,00");
    expect(conciliarBtn().disabled).toBe(false);
    await clicar(conciliarBtn());
    expect(chamadas.at(-1)).toMatchObject({ metodo: "POST", url: "/api/financeiro/conciliacao/i1/conciliar" });
    expect(chamadas.at(-1)!.corpo).toEqual({ chaves: ["cr:c1"], revisoes: [{ chave: "cr:c1", juros: 5, multa: null, desconto: null, tarifa: null, parcial: null }] });
    expect(onConciliado).toHaveBeenCalled();
  });

  it("banco a menos (98 x 100): Lançar a diferença como põe os 2,00 no campo escolhido, sem digitar", async () => {
    await abrir(98);
    await escolher("cr:c1");
    await clicar($("[data-abrir-revisar]")!);
    const formas = () => [...document.querySelectorAll<HTMLElement>("[data-forma]")].map((e) => [e.dataset.forma, e.getAttribute("aria-pressed")]);
    expect(formas()).toEqual([["tarifa", "false"], ["desconto", "false"], ["parcial", "true"]]);
    await clicar($('[data-forma="tarifa"]')!);
    expect(formas()[0]).toEqual(["tarifa", "true"]);
    expect([campoDe("cr:c1", "tarifa").value, campoDe("cr:c1", "parcial").value]).toEqual(["2,00", ""]);
    await clicar(conciliarBtn());
    expect(chamadas.at(-1)!.corpo.revisoes).toEqual([{ chave: "cr:c1", juros: null, multa: null, desconto: null, tarifa: 2, parcial: null }]);
  });

  it("a conta já recebida pelo boleto: só o campo Tarifa, já preenchido", async () => {
    candidatos = [cand({ chave: "r:rc1", origem: "RECEBIMENTO", valor: 150 })];
    await abrir(147.5);
    await escolher("r:rc1");
    await clicar($("[data-abrir-revisar]")!);
    expect([...document.querySelectorAll<HTMLElement>("[data-revisar-campo]")].map((e) => e.dataset.revisarCampo)).toEqual(["tarifa"]);
    await clicar(conciliarBtn());
    expect(chamadas.at(-1)!.corpo).toEqual({ chaves: ["r:rc1"], revisoes: [{ chave: "r:rc1", juros: null, multa: null, desconto: null, tarifa: 2.5, parcial: null }] });
  });

  it("dois em aberto de uma vez: desconto num e tarifa no outro; trocar a seleção limpa a revisão", async () => {
    candidatos = [ABERTA, cand({ chave: "cr:c2", descricao: "Serviço R-2", valor: 50 })];
    await abrir(135);
    await escolher("cr:c1"); await escolher("cr:c2");
    await clicar($("[data-abrir-revisar]")!);
    expect(document.querySelectorAll("[data-revisar]")).toHaveLength(2);
    await digitar(campoDe("cr:c1", "desconto"), "10,00");
    expect(conciliarBtn().disabled).toBe(true);
    await digitar(campoDe("cr:c2", "tarifa"), "5,00");
    expect(texto('[data-revisar="cr:c1"] [data-no-banco]')).toBe("R$ 90,00");
    expect(conciliarBtn().disabled).toBe(false);
    await clicar(conciliarBtn());
    expect(chamadas.at(-1)!.corpo.revisoes).toEqual([
      { chave: "cr:c1", juros: null, multa: null, desconto: 10, tarifa: null, parcial: null },
      { chave: "cr:c2", juros: null, multa: null, desconto: null, tarifa: 5, parcial: null },
    ]);
    await clicar($("[data-buscar-voltar]")!);
    await escolher("cr:c2");
    expect(texto("[data-selecionado]")).toBe("R$ 100,00");
  });

  it("sem conta em aberto entre os escolhidos, Revisar valores fica apagado com a explicação", async () => {
    await abrir(90);
    await escolher("r:rc9");
    const b = $<HTMLButtonElement>("[data-abrir-revisar]")!;
    expect([b.disabled, b.title]).toEqual([true, "Escolha uma conta em aberto."]);
  });

  it("diferença zerada: Conciliar acende e o corpo leva só as chaves; marcar todos escolhe a lista inteira", async () => {
    await abrir(130);
    await clicar($("[data-buscar-todos]")!);
    expect(conciliarBtn().disabled).toBe(false);
    await clicar(conciliarBtn());
    expect(chamadas.at(-1)!.corpo).toEqual({ chaves: ["cr:c1", "r:rc9"] });
  });
});

describe("Pesquisar lançamento: todas as contas, filtros e ordem", () => {
  it("vem com 3 dias antes e depois, em todas as contas; Mais filtros muda o tipo e Limpar filtros volta", async () => {
    await abrir(130);
    const u = new URL(chamadas[0].url, "http://x");
    expect(Object.fromEntries(u.searchParams)).toEqual({ de: "2026-12-02", ate: "2026-12-08", q: "", conta: "", situacao: "" });
    expect($("[data-limpar-filtros]")).toBeNull();
    await clicar($("[data-mais-filtros]")!);
    await clicar($('[data-situacao="BAIXADO"]')!);
    await esperar(60);
    expect(chamadas.at(-1)!.url).toContain("situacao=BAIXADO");
    await clicar($("[data-limpar-filtros]")!);
    await esperar(60);
    expect(chamadas.at(-1)!.url).toMatch(/situacao=$/);
  });

  it("o que está em outra conta leva o aviso e a chave trazerDeOutraConta; o escolhido fica mesmo se o filtro o esconde", async () => {
    candidatos = [cand({ chave: "r:rc2", origem: "RECEBIMENTO", contaBancariaId: "c2", contaNome: "Bradesco" })];
    await abrir(100);
    await escolher("r:rc2");
    expect(texto("[data-aviso-outra-conta]")).toBe("1 lançamento passa para a conta Itaú ao conciliar.");
    candidatos = [];
    await clicar($("[data-mais-filtros]")!);
    await clicar($('[data-situacao="ABERTO"]')!);
    await esperar(60);
    expect($("[data-buscar-vazio]")).not.toBeNull();
    await clicar(conciliarBtn());
    expect(chamadas.at(-1)!.corpo).toEqual({ chaves: ["r:rc2"], trazerDeOutraConta: true });
  });

  it("sem o poder de lançar: a conta em aberto e a de outra conta não se escolhem", async () => {
    candidatos = [ABERTA, RECEBIDO, cand({ chave: "r:rc2", origem: "RECEBIMENTO", contaBancariaId: "c2" })];
    await abrir(130, vi.fn(), { entrada: false, saida: true });
    const trava = (k: string) => $<HTMLInputElement>(`table [data-candidato="${k}"] input`)!.disabled;
    expect([trava("cr:c1"), trava("r:rc9"), trava("r:rc2")]).toEqual([true, false, true]);
    expect($<HTMLButtonElement>("[data-buscar-novo]")!.disabled).toBe(true);
  });

  it("o clique no título ordena pela coluna", async () => {
    await abrir(130);
    const ordem = () => [...document.querySelectorAll<HTMLElement>("table [data-candidato]")].map((e) => e.dataset.candidato);
    await clicar($('[data-ordenar-por="valor"]')!);
    expect(ordem()).toEqual(["r:rc9", "cr:c1"]);
    await clicar($('[data-ordenar-por="valor"]')!);
    expect(ordem()).toEqual(["cr:c1", "r:rc9"]);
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
