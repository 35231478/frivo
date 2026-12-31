// @vitest-environment happy-dom
/** Configurações: o aviso antes de a regra pegar o passado, os limites iguais aos do servidor e o "Voltar ao padrão" que faltava */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, createElement, type ReactElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { FIXO_CONTRATO_MAX, FIXO_ITEM_MAX, configComissaoSchema, regraSchema } from "@/lib/comissoes/regras";
import { BASE_MAX_DIAS, REEMBOLSO_PADRAO, diaExiste, lerReembolsoConfig, reembolsoConfigSchema, somarDias } from "@/lib/reembolso/config";
import { chaveDiaBR } from "@/lib/fuso";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
const avisos = vi.hoisted(() => ({ toast: vi.fn(), confirmar: vi.fn(async (_o: any) => true) }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }), usePathname: () => "/x", useSearchParams: () => new URLSearchParams() }));
vi.mock("@/components/ui/avisos", async (o) => ({ ...(await o<object>()), ...avisos }));

let raiz: Root | null = null;
let caixa: HTMLDivElement;
let chamadas: { url: string; metodo: string; corpo: any }[] = [];
let respostas: Record<string, { status: number; corpo: unknown }> = {};
beforeEach(() => {
  chamadas = []; respostas = {}; avisos.toast.mockClear(); avisos.confirmar.mockReset(); avisos.confirmar.mockResolvedValue(true);
  vi.stubGlobal("fetch", vi.fn(async (url: string, init: RequestInit = {}) => {
    const metodo = String(init.method ?? "GET");
    chamadas.push({ url: String(url), metodo, corpo: init.body ? JSON.parse(String(init.body)) : null });
    const r = respostas[`${metodo} ${url}`] ?? { status: 200, corpo: metodo === "GET" ? TELA() : {} };
    if (r.status === 0) throw new Error("sem rede");
    return new Response(JSON.stringify(r.corpo), { status: r.status });
  }));
  caixa = document.createElement("div"); document.body.appendChild(caixa);
});
afterEach(() => { act(() => raiz?.unmount()); raiz = null; vi.unstubAllGlobals(); document.body.innerHTML = ""; });
const esperar = () => act(async () => { for (let i = 0; i < 10; i++) await new Promise((r) => setTimeout(r, 0)); });
async function montar(el: ReactElement) { raiz = createRoot(caixa); await act(async () => { raiz!.render(el); }); await esperar(); }
const $ = <T extends Element = HTMLElement>(s: string) => document.querySelector(s) as T | null;
const texto = (el: Element | null) => (el?.textContent ?? "").replace(/\s+/g, " ").trim();
const clicar = async (el: Element | null) => { expect(el).toBeTruthy(); await act(async () => { (el as HTMLElement).click(); }); await esperar(); };
async function digitar(el: Element | null, v: string) {
  await act(async () => { Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(el, v); el!.dispatchEvent(new Event("input", { bubbles: true })); }); await esperar();
}
async function escolher(el: Element | null, v: string) { await act(async () => { (el as HTMLSelectElement).value = v; el!.dispatchEvent(new Event("change", { bubbles: true })); }); await esperar(); }

const REGRA = { id: "r1", quemTipo: "TODOS", usuarioId: null, cargoId: null, papel: "EXECUTOR", sobreTipo: "TODOS_SERVICOS", categoria: null, servicoId: null, base: "PERC_VENDA", valor: 5, ativo: true, divisao: "IGUAL", divisaoCargos: null, tipoContrato: null, meses: null, nomes: { pessoa: null, cargo: null, servico: null } };
const TELA = (regras: any[] = [REGRA], config: any = {}) => ({
  regras, tetos: [],
  config: { quando: "RECEBIMENTO", liquidaImpostos: false, vencimento: { tipo: "DIA_UTIL", dia: 5 }, executorQuando: "CONCLUSAO_OS", retornoDias: 30, tiposRetorno: ["t2"], renovacaoGera: false, ...config },
  opcoes: { pessoas: [{ id: "u1", nome: "Ana" }], cargos: [], servicos: [], categorias: [], tiposOs: [{ id: "t1", nome: "Corretiva", ativo: true }, { id: "t2", nome: "Chamado", ativo: false }] },
}) as any;
const abrir = async (tela = TELA()) => { const { ComissoesClient } = await import("@/components/config/comissoes-client"); await montar(createElement(ComissoesClient, { inicial: tela })); };
const ALCANCE = "POST /api/comissoes/regras/alcance";
const gravou = () => chamadas.filter((c) => /regras(\/r1)?$/.test(c.url));

/** A tela manda junto o que leu ao abrir (`antes`), para o servidor conferir a mudança de outra pessoa */
const semAntes = ({ antes: _lido, ...corpo }: any) => corpo;

describe("D3: a regra do técnico avisa antes de pegar serviço já feito", () => {
  const nova = async (papel: string) => { await clicar($("[data-nova-regra]")); await escolher($("[data-campo-papel]"), papel); await digitar($("[data-campo-valor]"), "5"); await clicar($("[data-salvar-regra]")); };
  it("com OS já atendidas: pergunta com o número; Voltar não grava, confirmar grava", async () => {
    respostas[ALCANCE] = { status: 200, corpo: { os: 42, dias: 180 } };
    avisos.confirmar.mockResolvedValueOnce(false);
    await abrir(TELA([]));
    await nova("EXECUTOR");
    expect(avisos.confirmar.mock.calls[0][0].mensagem).toBe("Até 42 OS já atendidas nos últimos 180 dias entram nesta regra. A comissão liberada vai para o próximo fechamento.");
    expect(gravou()).toHaveLength(0);
    await clicar($("[data-salvar-regra]"));
    expect(gravou().map((c) => c.metodo)).toEqual(["POST"]);
  });
  it("sem OS no passado, ou regra de vendedor: grava sem perguntar", async () => {
    respostas[ALCANCE] = { status: 200, corpo: { os: 0, dias: 180 } };
    await abrir(TELA([]));
    await nova("EXECUTOR");
    await nova("VENDEDOR");
    expect(avisos.confirmar).not.toHaveBeenCalled();
    expect(chamadas.filter((c) => c.url.endsWith("alcance"))).toHaveLength(1);
    expect(gravou()).toHaveLength(2);
  });
  it("a contagem falhou: avisa mesmo assim, sem o número", async () => {
    respostas[ALCANCE] = { status: 0, corpo: {} };
    await abrir(TELA([]));
    await nova("EXECUTOR");
    expect(avisos.confirmar.mock.calls[0][0].mensagem).toMatch(/^OS já atendidas nos últimos 180 dias entram/);
  });
  it("editar só o valor não pergunta; mudar para quem pergunta e fala da prevista; reativar pergunta", async () => {
    respostas[ALCANCE] = { status: 200, corpo: { os: 1, dias: 180 } };
    await abrir();
    await clicar($("[data-editar-regra]")); await digitar($("[data-campo-valor]"), "7"); await clicar($("[data-salvar-regra]"));
    expect(avisos.confirmar).not.toHaveBeenCalled();
    await clicar($("[data-editar-regra]")); await escolher($("[data-campo-quem]"), "PESSOA"); await escolher($("[data-campo-pessoa]"), "u1"); await clicar($("[data-salvar-regra]"));
    expect(avisos.confirmar.mock.calls[0][0].mensagem).toBe("Até 1 OS já atendida nos últimos 180 dias entra nesta regra. A comissão liberada vai para o próximo fechamento. A ainda prevista passa para quem a regra indicar.");
    act(() => raiz!.unmount());
    await abrir(TELA([{ ...REGRA, ativo: false }]));
    await clicar($("[data-alternar-regra]"));
    expect(avisos.confirmar).toHaveBeenCalledTimes(2);
    expect(gravou().at(-1)!.corpo.ativo).toBe(true);
  });
});

describe("Pagamento das comissões", () => {
  const cfg = async (tela = TELA()) => { await abrir(tela); await clicar($("[data-alterar-config]")); };
  const salvar = () => $<HTMLButtonElement>("[data-salvar-config-comissao]")!;
  it("D8: o prazo do retorno vai de 1 a 365 (o campo para em 365), como no servidor; o 0 antigo não trava o resto", async () => {
    await cfg();
    for (const [v, ok] of [["0", false], ["1", true], ["365", true]] as const) {
      await digitar($("[data-comissao-retorno-dias]"), v);
      expect([v, salvar().disabled]).toEqual([v, !ok]);
      expect(document.body.textContent!.includes("Prazo do retorno: de 1 a 365 dias.")).toBe(!ok);
      expect(configComissaoSchema.safeParse({ quando: "RECEBIMENTO", liquidaImpostos: false, retornoDias: Number(v) }).success).toBe(ok);
    }
    act(() => raiz!.unmount());
    await cfg(TELA([], { retornoDias: 0 }));
    await escolher($("[data-comissao-quando]"), "APROVACAO");
    expect(salvar().disabled).toBe(false);
  });
  it("D11 e D12: o aviso do passado só aparece ao mexer; o tipo inativo marcado aparece e desmarca", async () => {
    await cfg();
    expect($("[data-retorno-passado]")).toBeNull();
    expect(texto($("[data-tipo-retorno='t2']"))).toBe("Chamado (inativo)");
    await clicar($("[data-tipo-retorno='t2']"));
    expect(texto($("[data-retorno-passado]"))).toContain("serviços já feitos");
    await clicar(salvar());
    expect(chamadas.find((c) => c.metodo === "PUT")!.corpo.tiposRetorno).toEqual([]);
  });
  it("D15: Voltar ao padrão preenche e não grava; os tipos de retorno ficam", async () => {
    await cfg(TELA([], { quando: "APROVACAO", liquidaImpostos: true, vencimento: { tipo: "DIA_FIXO", dia: 20 }, executorQuando: "ACEITE", retornoDias: 90, renovacaoGera: true }));
    await clicar($("[data-voltar-ao-padrao]"));
    expect(chamadas).toHaveLength(0);
    await clicar(salvar());
    expect(semAntes(chamadas[0].corpo)).toEqual({ quando: "RECEBIMENTO", liquidaImpostos: false, vencimentoTipo: "DIA_UTIL", vencimentoDia: 5, executorQuando: "CONCLUSAO_OS", tiposRetorno: ["t2"], renovacaoGera: false, retornoDias: 30 });
  });
});

describe("D15: a folha e a admissão", () => {
  it("Configurar lançamento volta ao sugerido pelo sistema", async () => {
    const { configPadrao } = await import("@/lib/folha/financeiro");
    const { ConfigurarLancamentoFolha } = await import("@/components/folha/configurar-lancamento-folha");
    const padrao = configPadrao([], "SIMPLES_NACIONAL");
    const inicial = { ...padrao, itens: { ...padrao.itens, INSS: { ...padrao.itens.INSS, conta: true } } };
    await montar(createElement(ConfigurarLancamentoFolha, { inicial, padrao, encargos: [], simples: true }));
    await clicar($("[data-voltar-ao-padrao]"));
    await clicar($("[data-salvar-config-folha]"));
    expect(semAntes(chamadas.find((c) => c.metodo === "PUT")!.corpo)).toEqual(JSON.parse(JSON.stringify(padrao)));
  });
  it("Admissão: prazos e documentos voltam; o contrato e as orientações ficam", async () => {
    const gravada = { contratoModelo: "Texto da empresa", orientacoes: "Exame", documentos: [], validadeDias: 30, experienciaDias: 0, experienciaProrrogacaoDias: 10, camposDesconhecidos: [] };
    respostas["GET /api/admissoes/config"] = respostas["PUT /api/admissoes/config"] = { status: 200, corpo: gravada };
    const { AdmissaoConfigClient } = await import("@/components/config/admissao-config-client");
    await montar(createElement(AdmissaoConfigClient));
    await clicar($("[data-voltar-ao-padrao]"));
    await clicar($("[data-salvar-config]"));
    const { DOCUMENTOS_PADRAO } = await import("@/lib/admissao/admissao");
    expect(semAntes(chamadas.find((c) => c.metodo === "PUT")!.corpo)).toEqual({ contratoModelo: "Texto da empresa", orientacoes: "Exame", documentos: DOCUMENTOS_PADRAO, validadeDias: 7, assinaturaReforcada: false, experienciaDias: 45, experienciaProrrogacaoDias: 45 });
  });
});

describe("os limites", () => {
  const regra = (base: string, valor: number, ativo?: boolean) => regraSchema.safeParse({ quemTipo: "TODOS", papel: "VENDEDOR", sobreTipo: base === "FIXO_CONTRATO" ? "CONTRATOS" : "TODOS_SERVICOS", base, valor, ...(ativo === undefined ? {} : { ativo }) }).success;
  it("D7: o valor fixo tem teto; a regra antiga acima dele ainda pode ser inativada", () => {
    expect([regra("FIXO_ITEM", FIXO_ITEM_MAX), regra("FIXO_ITEM", FIXO_ITEM_MAX + 0.01)]).toEqual([true, false]);
    expect([regra("FIXO_CONTRATO", FIXO_CONTRATO_MAX), regra("FIXO_CONTRATO", FIXO_CONTRATO_MAX + 0.01)]).toEqual([true, false]);
    expect([regra("FIXO_ITEM", 50_000, false), regra("FIXO_ITEM", 50_000, true), regra("FIXO_ITEM", 100_000_000, false)]).toEqual([true, false, false]);
  });
  it("D9: A partir de só aceita dia que existe, até 1 ano à frente; com outro modo, a data escondida não trava", () => {
    const hoje = chaveDiaBR(new Date());
    const vale = (base: string, quando = "A_CADA_N_DIAS") => reembolsoConfigSchema.safeParse({ ...REEMBOLSO_PADRAO, quando, base }).success;
    expect([vale(hoje), vale(somarDias(hoje, BASE_MAX_DIAS)), vale(somarDias(hoje, BASE_MAX_DIAS + 1)), vale("2099-01-01")]).toEqual([true, true, false, false]);
    expect([vale("2027-02-31"), vale("2027-99-99"), vale("")]).toEqual([false, false, false]);
    expect(vale("2099-01-01", "SALARIO")).toBe(true);
    expect([diaExiste("2028-02-29"), diaExiste("2027-02-29")]).toEqual([true, false]);
    // o que já está gravado continua valendo como está
    expect(lerReembolsoConfig({ quando: "A_CADA_N_DIAS", base: "2099-01-01" }).base).toBe("2099-01-01");
  });
  it("D9: apagar a data não quebra a tela, e o erro aparece no campo", async () => {
    const { DespesasReembolsoClient } = await import("@/components/config/despesas-reembolso-client");
    await montar(createElement(DespesasReembolsoClient, { inicial: { ...REEMBOLSO_PADRAO, quando: "A_CADA_N_DIAS", base: "2099-01-01" }, centros: [], hoje: "2026-12-24", podeEditar: true }));
    expect(texto($("[data-previa-quando]"))).toContain("01/01/2099");
    await clicar($("[data-salvar-reembolso]"));
    expect(texto($("[data-erro-campo='base']"))).toBe("A data vai até 1 ano à frente.");
    expect(chamadas).toHaveLength(0);
    await digitar($("[aria-label='A cada quantos dias']"), "");
    expect($("[data-previa-quando]")).toBeNull();
    expect(texto($("[data-sinais-antigos]"))).toContain("despesas já lançadas");
  });
});
