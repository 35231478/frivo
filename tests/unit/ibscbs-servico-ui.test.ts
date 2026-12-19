// @vitest-environment happy-dom
/**
 * Reforma tributária — o bloco "Reforma tributária (IBS/CBS)" do cadastro de serviço e o cartão da classificação
 * padrão da empresa (Dados fiscais), num DOM de verdade:
 *  - serviço sem classificação própria: "Usar a classificação padrão da empresa" marcado e o que vai na nota;
 *    o atalho para o padrão só com Financeiro › Fiscal;
 *  - desmarcar abre CST → cClassTrib (só os do CST) e o cIndOp (vazio = o da empresa); salvar manda o cClassTrib;
 *  - serviço com classificação própria abre com ela; marcar de novo volta ao padrão (salva vazio);
 *  - sem Financeiro › Fiscal: só leitura e o salvar não manda a classificação;
 *  - o cartão do padrão: carrega, filtra pelo CST, confere o par antes de salvar, mostra o erro do servidor.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { montarPermissoes, type Permissoes } from "@/lib/permissoes";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: () => {}, refresh: () => {}, replace: () => {}, back: () => {} }),
  usePathname: () => "/x", useSearchParams: () => new URLSearchParams(),
}));

const GESTOR = montarPermissoes({ configuracoes: ["visualizar", "gerenciar"] });
const GESTOR_FISCAL = montarPermissoes({ configuracoes: ["visualizar", "gerenciar"], financeiro: ["visualizar", "fiscal"] });
const BASE = {
  codigo: "LIMP01", descricao: null, unidade: "un", valorPadrao: "120", ativo: true,
  codigoMunicipal: null, aliquotaISS: null, nfseTributacao: null, issRetido: false, discriminacaoPadrao: null,
  aliquotaPIS: null, aliquotaCOFINS: null, aliquotaCSLL: null, aliquotaIR: null, observacaoFiscal: null,
};
const HERDA = { ...BASE, id: "s1", nome: "Limpeza de split", codigoLc116: "14.01", aliquotaISS: "5", cnae: null };
const PROPRIO = { ...BASE, id: "s2", nome: "Instalação", codigo: "INST01", codigoLc116: "14.06", cnae: "4321500", ibscbsClassTrib: "000001", ibscbsIndOp: "050102" };

let root: Root;
let caixa: HTMLDivElement;
let enviados: { metodo: string; corpo: any }[];
let recusar: string | null;
let apoio: any;
beforeEach(() => {
  enviados = [];
  recusar = null;
  apoio = { cnaeEmpresa: "4322302", issEmpresa: 3.5, servicos: [], ibscbsPadrao: { classTrib: "000001", indOp: "050101" } };
  vi.stubGlobal("fetch", vi.fn(async (url: string, init?: RequestInit) => {
    const u = new URL(url, "http://localhost");
    if (init?.method === "POST" || init?.method === "PATCH") {
      enviados.push({ metodo: init.method, corpo: JSON.parse(String(init.body)) });
      if (recusar) return new Response(JSON.stringify({ erro: recusar }), { status: 400 });
      return new Response(JSON.stringify({ ...HERDA, id: "s9" }), { status: 200 });
    }
    const corpo = u.pathname === "/api/fiscal/apoio-servico" ? apoio
      : u.searchParams.get("sugestoes") === "1" ? { sugestoes: [] }
        : { itens: [HERDA, PROPRIO], total: 2, pagina: 1, porPagina: 50, contagens: { ativos: 2, inativos: 0, todos: 2 } };
    return new Response(JSON.stringify(corpo), { status: 200, headers: { "Content-Type": "application/json" } });
  }));
});
// Toda montagem fica registrada: um teste que monta a tela duas vezes não deixa a primeira árvore viva (com os balões
// das dicas no <body>) para re-renderizar no meio do teste seguinte, depois que o <body> foi limpo
const raizes: Root[] = [];
const novaRaiz = (el: HTMLElement) => { const r = createRoot(el); raizes.push(r); return r; };
afterEach(() => {
  act(() => { for (const r of raizes.splice(0)) r.unmount(); });
  caixa?.remove(); vi.unstubAllGlobals(); document.body.innerHTML = "";
});

const esperar = () => act(async () => { for (let i = 0; i < 8; i++) await new Promise((r) => setTimeout(r, 0)); });
const texto = (el: Element | null | undefined) => (el?.textContent ?? "").replace(/\s+/g, " ").trim();
async function clicar(el: Element | null | undefined) { expect(el).toBeTruthy(); await act(async () => { (el as HTMLElement).click(); }); await esperar(); }

async function montar(permissoes: Permissoes, role = "OPERADOR") {
  const { PermissoesProvider } = await import("@/components/providers/permissoes-provider");
  const { TelaServicos } = await import("@/components/config/telas/servicos");
  // PJ4.2 (decisão 16): a gaveta do serviço guarda rascunho e pergunta antes de fechar (o aviso precisa estar na tela)
  const { Avisos } = await import("@/components/ui/avisos");
  caixa = document.createElement("div");
  document.body.appendChild(caixa);
  root = novaRaiz(caixa);
  await act(async () => { root.render(createElement(PermissoesProvider, { role, permissoes, children: [createElement(Avisos, { key: "a" }), createElement(TelaServicos, { key: "t" })] })); });
  await esperar();
}
const abrirServico = (nome: string) => clicar(document.querySelector(`[aria-label="Editar ${nome}"]`));
async function abrir(permissoes: Permissoes, o: { role?: string; novo?: boolean; nome?: string } = {}) {
  await montar(permissoes, o.role);
  if (o.novo) await clicar(document.querySelector('[data-acao="novo-cadastro"]'));
  else await abrirServico(o.nome ?? "Limpeza de split");
}
const fechar = () => clicar([...document.querySelectorAll("button")].find((b) => texto(b) === "Cancelar"));

/** O controle do campo pelo rótulo (label ligado por htmlFor) */
function campo<T extends HTMLElement = HTMLInputElement>(rotulo: string): T {
  const label = [...document.querySelectorAll("label")].find((l) => texto(l).replace(/\*$/, "") === rotulo);
  expect(label, rotulo).toBeTruthy();
  return document.getElementById(label!.htmlFor) as T;
}
const ajudaDe = (rotulo: string) => texto(campo(rotulo).closest(".flex-col")!.querySelector(":scope > p"));
/** Texto do ⓘ ao lado do rótulo (Princípio 7: a explicação do campo fica na dica) */
const dicaDe = (rotulo: string) => {
  const b = campo(rotulo).closest(".flex-col")!.querySelector("[data-dica]");
  return b ? texto(document.getElementById(b.getAttribute("aria-describedby")!)) : null;
};
const bloco = (titulo: string) => document.querySelector(`section[aria-label="${titulo}"]`) as HTMLElement;
const rotulosEm = (el: Element) => [...el.querySelectorAll("label, [data-campo=cnae] > span")].map((l) => texto(l)).filter(Boolean);
const caixaCnae = () => document.querySelector('[data-campo="cnae"] input[type="checkbox"]') as HTMLInputElement;
const caixaRetido = () => document.querySelector('[data-campo="issRetido"] input[type="checkbox"]') as HTMLInputElement;
const cnaeProprio = () => document.querySelector('[data-campo="cnae"] input:not([type])') as HTMLInputElement | null;
const opcoes = () => [...document.querySelectorAll('[role="option"]')] as HTMLElement[];

async function digitar(el: HTMLElement, v: string) {
  const proto = el instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : el instanceof HTMLSelectElement ? HTMLSelectElement.prototype : HTMLInputElement.prototype;
  await act(async () => {
    Object.getOwnPropertyDescriptor(proto, "value")!.set!.call(el, v);
    el.dispatchEvent(new Event(el instanceof HTMLSelectElement ? "change" : "input", { bubbles: true }));
  });
}
const tecla = (el: HTMLElement, key: string) => act(async () => { el.dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true })); });
const focar = (el: HTMLElement) => act(async () => { el.focus(); el.dispatchEvent(new FocusEvent("focusin", { bubbles: true })); });
const desfocar = (el: HTMLElement) => act(async () => { el.blur(); el.dispatchEvent(new FocusEvent("focusout", { bubbles: true })); });
const mouseDown = (el: Element) => act(async () => { el.dispatchEvent(new MouseEvent("mousedown", { bubbles: true, cancelable: true })); });
async function marcar(el: HTMLInputElement) { await act(async () => { el.click(); }); }
async function salvar() {
  await clicar([...document.querySelectorAll("button")].find((x) => /^(Salvar|Adicionar)$/.test(texto(x))));
}


const blocoIbs = () => document.querySelector('section[aria-label="Reforma tributária (IBS/CBS)"]') as HTMLElement;
const caixaPadrao = () => blocoIbs().querySelector('[data-campo="ibscbsPadrao"] input[type="checkbox"]') as HTMLInputElement;
const sel = (name: string) => document.querySelector(`select[name="${name}"]`) as HTMLSelectElement;
const valoresDe = (s: HTMLSelectElement) => [...s.options].map((o) => o.value).filter(Boolean);

describe("Cadastro de serviço: bloco do IBS/CBS", () => {
  it("sem classificação própria: usa o padrão da empresa e mostra o que vai na nota, com o atalho", async () => {
    await abrir(GESTOR_FISCAL);
    expect(caixaPadrao().checked).toBe(true);
    expect(texto(blocoIbs().querySelector("[data-ibscbs-herdado] > span"))).toBe("Na nota: CST 000 · 000001 · cIndOp 050101");
    const atalho = blocoIbs().querySelector("[data-atalho-ibscbs-padrao]") as HTMLAnchorElement;
    expect(atalho.getAttribute("href")).toMatch(/#ibscbs-padrao$/);
    expect(sel("ibscbsClassTrib")).toBeNull();
  });

  it("empresa sem padrão: avisa que ainda não foi definida", async () => {
    apoio.ibscbsPadrao = { classTrib: null, indOp: null };
    await abrir(GESTOR_FISCAL);
    expect(texto(blocoIbs().querySelector("[data-ibscbs-herdado]"))).toMatch(/^A empresa ainda não definiu a classificação padrão do IBS\/CBS\./);
  });

  it("desmarcar: CST filtra o cClassTrib; salvar manda a classificação própria", async () => {
    await abrir(GESTOR_FISCAL);
    await marcar(caixaPadrao());
    expect(sel("ibscbsClassTrib").disabled).toBe(true);
    expect(texto(sel("ibscbsIndOp").options[0])).toBe("Padrão da empresa (050101)");
    await digitar(sel("ibscbsCst"), "410");
    expect(sel("ibscbsClassTrib").disabled).toBe(false);
    expect(valoresDe(sel("ibscbsClassTrib")).every((c) => c.startsWith("410"))).toBe(true);
    expect(texto(blocoIbs().querySelector("[data-ibscbs-cst-nome]"))).toBe("CST 410: Imunidade e não incidência. Sem tributação a declarar: a nota vai sem o indicador da operação.");
    expect(sel("ibscbsIndOp")).toBeNull(); // sem tributação a declarar: a nota vai sem o cIndOp
    await digitar(sel("ibscbsClassTrib"), "410001");
    await salvar();
    expect(enviados.at(-1)!.corpo).toMatchObject({ ibscbsClassTrib: "410001" });
    expect(enviados.at(-1)!.corpo.ibscbsIndOp ?? "").toBe("");
  });

  it("CST com tributação: o cIndOp aparece e vai no salvar", async () => {
    await abrir(GESTOR_FISCAL);
    await marcar(caixaPadrao());
    await digitar(sel("ibscbsCst"), "000");
    await digitar(sel("ibscbsClassTrib"), "000001");
    await digitar(sel("ibscbsIndOp"), "050102");
    await salvar();
    expect(enviados.at(-1)!.corpo).toMatchObject({ ibscbsClassTrib: "000001", ibscbsIndOp: "050102" });
  });

  it("trocar o CST limpa o cClassTrib que não é dele", async () => {
    await abrir(GESTOR_FISCAL, { nome: "Instalação" });
    expect(caixaPadrao().checked).toBe(false);
    expect([sel("ibscbsCst").value, sel("ibscbsClassTrib").value, sel("ibscbsIndOp").value]).toEqual(["000", "000001", "050102"]);
    await digitar(sel("ibscbsCst"), "410");
    expect(sel("ibscbsClassTrib").value).toBe("");
    // CST sem tributação: o cIndOp some e não fica guardado
    expect(sel("ibscbsIndOp")).toBeNull();
    await digitar(sel("ibscbsClassTrib"), "410001");
    await salvar();
    expect(enviados.at(-1)!.corpo).toMatchObject({ ibscbsClassTrib: "410001", ibscbsIndOp: "" });
  });

  it("serviço com classificação própria: marcar o padrão de novo salva vazio", async () => {
    await abrir(GESTOR_FISCAL, { nome: "Instalação" });
    await marcar(caixaPadrao());
    expect(texto(blocoIbs().querySelector("[data-ibscbs-herdado]"))).toMatch(/^Na nota: CST 000 · 000001/);
    await salvar();
    expect(enviados.at(-1)!.corpo).toMatchObject({ ibscbsClassTrib: "", ibscbsIndOp: "" });
  });

  it("sem Financeiro › Fiscal: só leitura, sem atalho, e o salvar não manda a classificação", async () => {
    await abrir(GESTOR, { nome: "Instalação" });
    expect(caixaPadrao().disabled).toBe(true);
    for (const n of ["ibscbsCst", "ibscbsClassTrib", "ibscbsIndOp"]) expect(sel(n).disabled).toBe(true);
    await abrir(GESTOR);
    expect(blocoIbs().querySelector("[data-atalho-ibscbs-padrao]")).toBeNull();
    await clicar([...document.querySelectorAll("button")].find((x) => /^(Salvar|Adicionar)$/.test(texto(x))));
    for (const e of enviados) expect(Object.keys(e.corpo).filter((k) => k.startsWith("ibscbs"))).toEqual([]);
  });
});

describe("Dados fiscais: classificação padrão da empresa", () => {
  let respostaGet: any;
  let respostaPut: { status: number; corpo: any };
  let puts: any[];
  beforeEach(() => {
    respostaGet = { classTrib: null, indOp: null, servicosComClassificacaoPropria: 0 };
    respostaPut = { status: 200, corpo: null };
    puts = [];
    vi.stubGlobal("fetch", vi.fn(async (_url: string, init?: RequestInit) => {
      if (init?.method === "PUT") {
        const c = JSON.parse(String(init.body));
        puts.push(c);
        return new Response(JSON.stringify(respostaPut.corpo ?? { classTrib: c.classTrib || null, indOp: c.indOp || null }), { status: respostaPut.status });
      }
      return new Response(JSON.stringify(respostaGet), { status: 200 });
    }));
  });
  async function montarCartao() {
    const { ClassificacaoIbsCbsPadrao } = await import("@/components/fiscal/ibscbs-padrao");
    const { Avisos } = await import("@/components/ui/avisos");
    caixa = document.createElement("div");
    document.body.appendChild(caixa);
    root = novaRaiz(caixa);
    await act(async () => { root.render([createElement(Avisos, { key: "a" }), createElement(ClassificacaoIbsCbsPadrao, { key: "c" })]); });
    await esperar();
  }
  const resumo = () => texto(document.querySelector("[data-ibscbs-padrao-resumo]"));
  const salvarPadrao = () => clicar(document.querySelector("[data-salvar-ibscbs-padrao]"));

  it("quem já usa: vazio, cClassTrib travado até escolher o CST, resumo com a data da tabela", async () => {
    await montarCartao();
    expect(document.querySelector("[data-ibscbs-padrao]")!.id).toBe("ibscbs-padrao");
    expect([sel("ibscbsCstPadrao").value, sel("ibscbsClassTribPadrao").value, sel("ibscbsIndOpPadrao").value]).toEqual(["", "", ""]);
    expect(sel("ibscbsClassTribPadrao").disabled).toBe(true);
    expect(resumo()).toBe("Nenhum serviço tem classificação própria. Tabela oficial de 30/10/2026.");
  });

  it("carrega o padrão gravado e conta os serviços com classificação própria", async () => {
    respostaGet = { classTrib: "000001", indOp: "050101", servicosComClassificacaoPropria: 2 };
    await montarCartao();
    expect([sel("ibscbsCstPadrao").value, sel("ibscbsClassTribPadrao").value, sel("ibscbsIndOpPadrao").value]).toEqual(["000", "000001", "050101"]);
    expect(resumo()).toBe("CST 000: Tributação integral. 2 serviços têm classificação própria. Tabela oficial de 30/10/2026.");
  });

  it("CST sem cClassTrib não salva; escolhido o par, salva e avisa", async () => {
    await montarCartao();
    await digitar(sel("ibscbsCstPadrao"), "000");
    expect(valoresDe(sel("ibscbsClassTribPadrao")).every((c) => c.startsWith("000"))).toBe(true);
    await salvarPadrao();
    expect(puts).toEqual([]);
    expect(texto(document.querySelector("[data-erro-ibscbs-padrao]"))).toBe("Escolha a classificação tributária do CST escolhido.");
    await digitar(sel("ibscbsClassTribPadrao"), "000001");
    expect(document.querySelector("[data-erro-ibscbs-padrao]")).toBeNull();
    await digitar(sel("ibscbsIndOpPadrao"), "050101");
    await salvarPadrao();
    expect(puts).toEqual([{ classTrib: "000001", indOp: "050101" }]);
    expect(document.body.textContent).toContain("Classificação padrão do IBS/CBS salva.");
  });

  it("erro do servidor aparece no cartão", async () => {
    respostaPut = { status: 400, corpo: { erro: "Classificação tributária fora da tabela oficial para a NFS-e." } };
    await montarCartao();
    await digitar(sel("ibscbsCstPadrao"), "000");
    await digitar(sel("ibscbsClassTribPadrao"), "000001");
    await salvarPadrao();
    expect(texto(document.querySelector("[data-erro-ibscbs-padrao]"))).toBe("Classificação tributária fora da tabela oficial para a NFS-e.");
  });

  const aliquota = (c: string) => document.querySelector(`[data-aliquota-ibscbs=${c}]`) as HTMLInputElement | null;
  const blocoAliquotas = () => document.querySelector("[data-ibscbs-aliquotas]") as HTMLElement;

  it("Simples sem o regime regular: sem campos de alíquota, explica que a nota vai sem valores; salvar não manda alíquotas", async () => {
    respostaGet = { classTrib: "000001", indOp: "050101", servicosComClassificacaoPropria: 0, regime: "SIMPLES_NACIONAL", destaca: false, aliquotas: { ibsUf: null, ibsMun: null, cbs: null } };
    await montarCartao();
    expect(blocoAliquotas().dataset.ibscbsAliquotas).toBe("sem-destaque");
    expect(aliquota("cbs")).toBeNull();
    expect(texto(document.querySelector("[data-ibscbs-sem-destaque]"))).toMatch(/^Simples Nacional sem o regime regular do IBS\/CBS: a nota vai só com a classificação, sem os valores do IBS e da CBS\./);
    await salvarPadrao();
    expect(puts).toEqual([{ classTrib: "000001", indOp: "050101" }]);
  });

  it("regime regular: as três alíquotas carregam, editam e vão no salvar; a referência da lei fica como texto", async () => {
    respostaGet = { classTrib: "000001", indOp: "050101", servicosComClassificacaoPropria: 0, regime: "LUCRO_PRESUMIDO", destaca: true, aliquotas: { ibsUf: 0.05, ibsMun: 0.05, cbs: null } };
    respostaPut = { status: 200, corpo: { classTrib: "000001", indOp: "050101", destaca: true, aliquotas: { ibsUf: 0.05, ibsMun: 0.05, cbs: 0.9 } } };
    await montarCartao();
    expect(blocoAliquotas().dataset.ibscbsAliquotas).toBe("regular");
    expect([aliquota("ibsUf")!.value, aliquota("ibsMun")!.value, aliquota("cbs")!.value]).toEqual(["0,05", "0,05", ""]);
    expect(texto(document.querySelector("[data-ibscbs-referencia-lei]"))).toMatch(/art\. 344.*art\. 347.*Sem as três, a nota não mostra os valores\.$/);
    await digitar(aliquota("cbs")!, "0,9x");
    expect(aliquota("cbs")!.value).toBe("0,9");
    expect(texto(document.querySelector("[data-salvar-ibscbs-padrao]"))).toBe("Salvar classificação e alíquotas");
    await salvarPadrao();
    expect(puts).toEqual([{ classTrib: "000001", indOp: "050101", aliquotas: { ibsUf: "0,05", ibsMun: "0,05", cbs: "0,9" } }]);
    expect(document.body.textContent).toContain("Classificação e alíquotas do IBS/CBS salvas.");
  });

  it("o regime salvo no formulário de cima reaparece no cartão sem recarregar a página", async () => {
    respostaGet = { classTrib: null, indOp: null, servicosComClassificacaoPropria: 0, regime: "SIMPLES_NACIONAL", destaca: false, aliquotas: { ibsUf: null, ibsMun: null, cbs: null } };
    await montarCartao();
    expect(aliquota("ibsUf")).toBeNull();
    respostaGet = { ...respostaGet, destaca: true };
    const { EVENTO_DADOS_FISCAIS_SALVOS } = await import("@/components/fiscal/ibscbs-padrao");
    await act(async () => { window.dispatchEvent(new Event(EVENTO_DADOS_FISCAIS_SALVOS)); });
    await esperar();
    expect(aliquota("ibsUf")).not.toBeNull();
  });
});
