// @vitest-environment happy-dom
/**
 * A prévia da importação corrige sem voltar à planilha: acertar a linha (e as iguais), retirar, mandar a linha repetida
 * para os locais do cliente e desfazer. O servidor é a análise de verdade, sem banco.
 *   npx vitest run tests/unit/corrigir-na-previa-ui
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { permissoesTotais } from "@/lib/permissoes";
import { aplicarAjustes, lerAjustes } from "@/lib/importacao/ajustes";
import { IMPORTACOES, type EntidadeImportacao } from "@/lib/importacao/entidades";
import { analisar, colunasDaLeitura, ErroColunas, lerLigacoes } from "@/lib/importacao/motor";
import type { Tabela } from "@/lib/folha/planilha";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
const nav = vi.hoisted(() => ({ push: vi.fn(), refresh: vi.fn(), back: vi.fn(), replace: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => nav, usePathname: () => "/x", useSearchParams: () => new URLSearchParams("") }));

const A = "11.222.333/0001-81", B = "11.444.777/0001-61";
let root: Root, caixa: HTMLDivElement;
let envios: { entidade: string; etapa: string; ajustes: any; arquivo: File }[] = [];
const flush = async () => { for (let i = 0; i < 8; i++) await act(async () => { await new Promise((r) => setTimeout(r, 0)); }); };
const $ = <T extends HTMLElement = HTMLElement>(s: string) => document.body.querySelector<T>(s);
const $$ = (s: string) => Array.from(document.body.querySelectorAll<HTMLElement>(s));
const clicar = async (el: Element | null | undefined) => { expect(el).toBeTruthy(); await act(async () => { (el as HTMLElement).click(); }); await flush(); };
const digitar = async (el: HTMLInputElement | HTMLSelectElement | null, v: string) => {
  expect(el).toBeTruthy();
  const lista = el instanceof HTMLSelectElement;
  const proto = lista ? HTMLSelectElement.prototype : HTMLInputElement.prototype;
  await act(async () => {
    Object.getOwnPropertyDescriptor(proto, "value")!.set!.call(el, v);
    el!.dispatchEvent(new Event(lista ? "change" : "input", { bubbles: true }));
  });
  await flush();
};
const linha = (n: number) => $$("[data-linha-status]").find((l) => l.textContent!.includes(`linha ${n}`))!;
const json = (d: unknown, status = 200) => new Response(JSON.stringify(d), { status, headers: { "Content-Type": "application/json" } });
const SEM_LINHAS = { analise: { linhas: [], resumo: { total: 0, criar: 0, atualizar: 0, erros: 0, avisos: 0 }, colunasIgnoradas: [], colunas: { cabecalho: [], ligadas: {}, faltando: [] } } };

async function abrir(entidade: EntidadeImportacao, tabela: Tabela) {
  envios = [];
  vi.stubGlobal("fetch", vi.fn(async (u: any, init: any = {}) => {
    const e = String(u).split("/").pop() as EntidadeImportacao;
    if (!(init.body instanceof FormData) || !IMPORTACOES[e]) return json({});
    const bruto = init.body.get("ajustes"), etapa = String(init.body.get("etapa"));
    envios.push({ entidade: e, etapa, ajustes: bruto && JSON.parse(String(bruto)), arquivo: init.body.get("arquivo") as File });
    if (e !== entidade) return json(SEM_LINHAS);
    const colunas = colunasDaLeitura(IMPORTACOES[e]);
    try {
      const r = aplicarAjustes(tabela, colunas, lerLigacoes(init.body.get("ligacoes"), colunas), lerAjustes(bruto, colunas));
      const mapas = { clientes: new Map([["11222333000181", "c1"]]), clientesNome: new Map(), unidades: new Map([["c1|*principal", "u1"]]) };
      const analise = analisar(r.tabela, IMPORTACOES[e], { existentes: new Map(), refs: {}, podeAtualizar: true, permitido: () => true, mapas }, r.ligacoes);
      return json(etapa === "confirmar" ? { ok: true, criados: analise.resumo.criar, atualizados: 0, loteId: "l1" } : { analise, podeAtualizar: true });
    } catch (x) {
      if (x instanceof ErroColunas) return json({ erro: x.message, ligar: x.ligar }, 400);
      throw x;
    }
  }));
  const { PermissoesProvider } = await import("@/components/providers/permissoes-provider");
  const { AssistenteImportacao } = await import("@/components/importacao/importar-planilha");
  caixa = document.createElement("div"); document.body.appendChild(caixa); root = createRoot(caixa);
  const inicial = new File(["x"], "a.csv", { type: "text/csv" });
  await act(async () => {
    root.render(createElement(PermissoesProvider, { role: "GESTOR", permissoes: permissoesTotais(), children: createElement(AssistenteImportacao, { entidade, inicial }) } as any));
  });
  await flush();
}
afterEach(async () => { await act(async () => root.unmount()); caixa.remove(); vi.unstubAllGlobals(); });

describe("corrigir na prévia", () => {
  it("abre só o campo do problema, aplica e confere de novo; a confirmação leva a mesma correção", async () => {
    await abrir("clientes", [["Nome", "CNPJ"], ["Padaria", A], ["Mercado", "123"]]);
    expect($("[data-bloqueada]")!.textContent).toBe("Nenhuma linha entra enquanto houver erro. Corrija ou retire a linha marcada.");
    await clicar(linha(3).querySelector("[data-acao=corrigir-linha]"));
    expect($$("[data-corrigir-campo]").map((c) => c.dataset.corrigirCampo)).toEqual(["cnpj_cpf"]);
    expect($<HTMLInputElement>("[data-corrigir-campo]")!.value).toBe("123");
    await digitar($<HTMLInputElement>("[data-corrigir-campo]"), B);
    await clicar($("[data-acao=aplicar-correcao]"));
    expect($("[data-bloqueada]")).toBeNull();
    expect($("[data-resumo-ajustes]")!.textContent).toContain("1 linha corrigida nesta tela. O arquivo não muda.");
    await clicar($("[data-acao=confirmar-importacao]"));
    expect(envios.at(-1)).toMatchObject({ etapa: "confirmar", ajustes: { linhas: { 3: { cnpj_cpf: B } } } });
    expect($("[data-resultado]")).toBeTruthy();
  });
  it("o mesmo valor errado em várias linhas se corrige de uma vez", async () => {
    await abrir("clientes", [["Nome", "UF"], ["A Loja", "Xis"], ["B Loja", "Xis"], ["C Loja", "Xis"]]);
    await clicar(linha(2).querySelector("[data-acao=corrigir-linha]"));
    await digitar($<HTMLInputElement>("[data-corrigir-campo=estado]"), "MG");
    expect($("[data-corrigir-iguais]")!.dataset.corrigirIguais).toBe("2");
    await clicar($("[data-acao=aplicar-correcao]"));
    expect(Object.keys(envios.at(-1)!.ajustes.linhas)).toEqual(["2", "3", "4"]);
    expect($("[data-bloqueada]")).toBeNull();
  });
  it("várias linhas com erro saem de uma vez, e voltam pelo desfazer; com uma só ou com a coluna trocada, não oferece", async () => {
    await abrir("clientes", [["Nome", "CNPJ"], ["Padaria", A], ["Mercado", "123"], ["Hotel", B], ["Clínica", "456"]]);
    expect($("[data-acao=retirar-com-erro]")!.textContent).toBe("Retirar as 2 linhas com erro");
    await clicar($("[data-acao=retirar-com-erro]"));
    expect(envios.at(-1)!.ajustes.linhas).toEqual({ 3: null, 5: null });
    expect([$$("[data-linha-status]").length, $("[data-bloqueada]"), $("[data-acao=retirar-com-erro]")]).toEqual([2, null, null]);
    await clicar($("[data-acao=desfazer-correcoes]"));
    expect($$("[data-linha-status]")).toHaveLength(4);
  });
  it("coluna trocada (quase todas com o mesmo erro): manda corrigir a ligação, sem oferecer retirar tudo; uma linha só, também não", async () => {
    await abrir("clientes", [["Nome", "CNPJ"], ...["A", "B", "C", "D", "E"].map((n) => [`Loja ${n}`, "Rua das Flores"])]);
    expect([!!$("[data-coluna-trocada]"), $("[data-acao=retirar-com-erro]")]).toEqual([true, null]);
    await act(async () => root.unmount()); caixa.remove();
    await abrir("clientes", [["Nome", "CNPJ"], ["Padaria", A], ["Mercado", "123"]]);
    expect($("[data-acao=retirar-com-erro]")).toBeNull();
  });
  it("lido o arquivo, a prévia vem para a vista; corrigir a linha não mexe na rolagem", async () => {
    const rolou: string[] = [];
    const antes = Element.prototype.scrollIntoView;
    Element.prototype.scrollIntoView = function (this: Element) { rolou.push((this as HTMLElement).dataset.respostaPlanilha ?? "outro"); };
    try {
      await abrir("clientes", [["Nome", "CNPJ"], ["Padaria", A], ["Mercado", "123"]]);
      expect(rolou.filter((x) => x !== "outro")).toHaveLength(1);
      await clicar(linha(3).querySelector("[data-acao=retirar-linha]"));
      expect(rolou.filter((x) => x !== "outro")).toHaveLength(1);
    } finally { Element.prototype.scrollIntoView = antes; }
  });
  it("retirar a linha e desfazer", async () => {
    await abrir("clientes", [["Nome", "CNPJ"], ["Padaria", A], ["Mercado", "123"]]);
    await clicar(linha(3).querySelector("[data-acao=retirar-linha]"));
    expect($$("[data-linha-status]")).toHaveLength(1);
    await clicar($("[data-acao=desfazer-correcoes]"));
    expect($$("[data-linha-status]")).toHaveLength(2);
    expect($("[data-resumo-ajustes]")).toBeNull();
  });
  it("a linha com o CNPJ de outra vai para os locais, importados logo depois dos clientes", async () => {
    await abrir("clientes", [["Nome", "CNPJ", "Cidade"], ["Padaria", A, "Betim"], ["Padaria Norte", A, "Contagem"]]);
    await clicar(linha(3).querySelector("[data-acao=importar-como-local]"));
    expect($("[data-para-locais]")!.textContent).toBe("1 linha vira local do cliente, depois desta importação.");
    await clicar($("[data-acao=confirmar-importacao]"));
    expect($("[data-falta-locais]")!.textContent).toContain("1 local ainda não entrou.");
    await clicar($("[data-acao=importar-locais]"));
    expect(envios.at(-1)).toMatchObject({ entidade: "unidades", etapa: "previa" });
    // A segunda conferência não repete o modelo nem o envio
    expect($$("[data-acao=baixar-modelo-xlsx]")).toHaveLength(1);
    const csv = await envios.at(-1)!.arquivo.text();
    expect(csv).toContain("Padaria Norte");
    expect(csv).toContain(A);
  });
});

describe("coluna que a planilha não tem", () => {
  it("o mesmo valor em todas as linhas tira a planilha do impasse", async () => {
    await abrir("contratos", [["Numero", "Cliente", "Descrição", "Início"], ["CT-1", A, "Preventiva", "01/02/2026"]]);
    expect($<HTMLButtonElement>("[data-acao=aplicar-ligacao]")!.disabled).toBe(true);
    await digitar($<HTMLSelectElement>("[data-ligacao=tipo]"), "*valor-fixo*");
    await digitar($<HTMLSelectElement>("[data-valor-fixo=tipo]"), "Manutenção Preventiva");
    await clicar($("[data-acao=aplicar-ligacao]"));
    expect(envios.at(-1)!.ajustes).toEqual({ fixos: { tipo: "Manutenção Preventiva" } });
    expect($("[data-bloqueada]")).toBeNull();
    expect($$("[data-linha-status=criar]")).toHaveLength(1);
    await clicar($("[data-acao=abrir-ligacao]"));
    expect($<HTMLSelectElement>("[data-ligacao=tipo]")!.value).toBe("*valor-fixo*");
  });
});
