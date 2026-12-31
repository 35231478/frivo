// @vitest-environment happy-dom
/**
 * Configurações do financeiro, na tela: as categorias que ninguém lê saíram e a troca que muda a DRE do passado avisa; o
 * aviso do fim do contrato tem campo; a NF-e troca o texto que a pessoa não editou; a busca de notas desliga com
 * confirmação; o Faturar o mês diz quando só gera no mês que vem.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, createElement, type ReactElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { renderToStaticMarkup } from "react-dom/server";
import { OPERACOES_DA_TELA, OPERACOES_PADRAO } from "@/lib/financeiro/plano-categorias";
import { soGeraNoMesQueVem } from "@/lib/faturamento/faturar-mes";
import { permissoesTotais } from "@/lib/permissoes";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: () => {}, refresh: () => {}, replace: () => {}, back: () => {} }), usePathname: () => "/x", useSearchParams: () => new URLSearchParams(),
}));
const avisos = vi.hoisted(() => ({ toast: vi.fn(), confirmar: vi.fn() }));
vi.mock("@/components/ui/avisos", async (orig) => ({ ...(await orig<object>()), ...avisos }));
const servidor = vi.hoisted(() => ({ contratos: true }));
vi.mock("@/lib/auth", () => ({ auth: async () => ({ user: { id: "u1", empresaId: "e1", role: "ADMIN", permissoes: permissoesTotais() } }) }));
vi.mock("@/lib/prisma", () => ({ prisma: { configuracao: { upsert: async () => ({ orcamentoValidadeDias: 10, orcamentoNormas: [], issAliquota: 0 }), findUnique: async () => ({ contratoAvisoDias: 45 }) } } }));
vi.mock("@/lib/modulos/servidor", async (orig) => ({ ...(await orig<object>()), temModulo: async (_e: string, m: string) => m === "contratos" && servidor.contratos }));
vi.mock("@/lib/ia/orcamento/preco-server", () => ({ lerConfigPreco: async () => ({ margemPct: 0, impostosPct: 0, custoKm: null, custoVisita: null, custoHora: null, kmVisita: null }), custoHoraDaEquipe: async () => ({ custoHora: null, pessoas: 0 }) }));

let root: Root | undefined, caixa: HTMLDivElement, enviados: { url: string; metodo: string; corpo: any }[], responder: (url: string, corpo: any) => unknown;
beforeEach(() => {
  enviados = []; responder = () => ({}); avisos.toast.mockClear(); avisos.confirmar.mockReset(); servidor.contratos = true;
  vi.stubGlobal("fetch", vi.fn(async (url: string, init?: RequestInit) => {
    const corpo = init?.body ? JSON.parse(String(init.body)) : null;
    if (init?.method && init.method !== "GET") enviados.push({ url, metodo: init.method, corpo });
    return new Response(JSON.stringify(responder(url, corpo)), { status: 200 });
  }));
});
afterEach(() => { act(() => root?.unmount()); root = undefined; caixa?.remove(); vi.unstubAllGlobals(); vi.useRealTimers(); document.body.innerHTML = ""; });
const esperar = (ms = 20) => act(async () => { await new Promise((r) => setTimeout(r, ms)); });
const montar = async (el: ReactElement) => {
  caixa = document.createElement("div"); document.body.appendChild(caixa); root = createRoot(caixa);
  await act(async () => { root!.render(el); });
  await esperar();
};
const $ = <T extends Element = HTMLInputElement>(s: string) => document.querySelector(s) as T | null;
const mudar = (s: string, v: string) => act(async () => {
  const el = $(s)!;
  const proto = el instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : el instanceof HTMLSelectElement ? HTMLSelectElement.prototype : HTMLInputElement.prototype;
  Object.getOwnPropertyDescriptor(proto, "value")!.set!.call(el, v);
  el.dispatchEvent(new Event(el instanceof HTMLSelectElement ? "change" : "input", { bubbles: true }));
});
const clicar = async (s: string) => { await act(async () => { $<HTMLButtonElement>(s)!.click(); }); await esperar(); };

describe("Categorias financeiras padrão", () => {
  it("as seis que ninguém lê saem da tela e do que se salva; as outras ficam; o aviso só na seção que muda o passado", async () => {
    const fora = OPERACOES_PADRAO.filter((o) => !OPERACOES_DA_TELA.includes(o)).map((o) => o.id);
    expect(fora).toEqual(["FRETES_RECEBIDOS", "FRETES_PAGOS", "IMPOSTOS_RETIDOS_VENDAS", "DESCONTOS_INCONDICIONAIS_OBTIDOS", "DESCONTOS_INCONDICIONAIS_CONCEDIDOS", "PERDAS"]);
    responder = () => ({ padroes: { PERDAS: "c1" } });
    const { ConfigurarCategoriasPadrao } = await import("@/components/financeiro/categorias-padrao");
    await montar(createElement(ConfigurarCategoriasPadrao, { aberto: true, onFechar: () => {}, itens: [], podeEditar: true }));
    expect([...document.querySelectorAll<HTMLElement>("[data-operacao]")].map((e) => e.dataset.operacao).sort()).toEqual(OPERACOES_DA_TELA.map((o) => o.id).sort());
    const alertas = [...document.querySelectorAll("[data-aviso-passado]")];
    expect(alertas.map((a) => a.closest("section")!.querySelector("h3")!.textContent)).toEqual(["Operações financeiras"]);
    expect(alertas[0].textContent).toContain("DRE dos meses passados");
    await clicar("[data-salvar-padrao]");
    expect(Object.keys(enviados[0].corpo.padroes).sort()).toEqual(OPERACOES_DA_TELA.map((o) => o.id).sort());
  });
});

describe("Aviso do fim do contrato", () => {
  const abrir = async (podeEditar = true) => montar(createElement((await import("@/components/config/contrato-aviso-config")).ContratoAvisoConfig, { inicial: 45, podeEditar }));
  it("vazio e acima do limite: erro no campo, nada vai; no limite, salva; volta ao padrão sem gravar", async () => {
    await abrir();
    for (const ruim of ["", "366", "-1"]) {
      await mudar("[data-contrato-aviso-dias]", ruim);
      await clicar("[data-salvar-contrato-aviso]");
      expect(document.body.textContent, ruim).toContain("Informe de 0 a 365 dias.");
    }
    expect(enviados).toEqual([]);
    await mudar("[data-contrato-aviso-dias]", "365");
    await clicar("[data-salvar-contrato-aviso]");
    expect(enviados).toEqual([{ url: "/api/configuracoes/contratos", metodo: "PUT", corpo: { avisoDias: 365 } }]);
    await clicar("[data-voltar-ao-padrao]");
    expect([$("[data-contrato-aviso-dias]")!.value, enviados.length]).toEqual(["60", 1]);
  });
  it("sem gerenciar, só leitura; a tela mostra o valor gravado e some com o módulo Contratos desligado", async () => {
    await abrir(false);
    expect([$<HTMLFieldSetElement>("fieldset")!.disabled, $("[data-salvar-contrato-aviso]"), $("[data-voltar-ao-padrao]")]).toEqual([true, null, null]);
    const { TelaOrcamento } = await import("@/components/config/telas/orcamento");
    expect(renderToStaticMarkup(await TelaOrcamento())).toMatch(/value="45"[^>]*data-contrato-aviso-dias|data-contrato-aviso-dias[^>]*value="45"/);
    servidor.contratos = false;
    expect(renderToStaticMarkup(await TelaOrcamento())).not.toContain("data-contrato-aviso-config");
  });
});

describe("NF-e: informações complementares", () => {
  const texto: Record<string, string> = { n1: "Texto da venda.", n2: "Texto da remessa." };
  const abrir = async () => {
    responder = (url, c) => (url.endsWith("/proposta") ? {
      origem: { rotulo: "Orçamento 1", link: "/x", linhasDaOrigem: true, valorReceita: null }, notaExistente: null,
      destinatario: { id: "c1", nome: "Escola Exemplo", cpfCnpj: "11222333000181", uf: "SP", email: null, indicadorIe: 9, orgaoPublico: false },
      naturezas: [{ id: "n1", nome: "Venda", tipo: "VENDA" }, { id: "n2", nome: "Remessa", tipo: "REMESSA" }], naturezaId: c.naturezaId ?? "n1",
      series: [{ id: "s1", serie: 1, proximoNumero: 1, padrao: true }], serieId: "s1", itens: [], valores: { valorProdutos: 1, valorFrete: 0, valorDesconto: 0, valorTotal: 1 },
      pendencias: [], avisos: [], informacoesComplementares: c.informacoesComplementares ?? texto[c.naturezaId ?? "n1"],
    } : {});
    await montar(createElement((await import("@/components/fiscal/emitir-nfe")).EmitirNfe, { origem: { tipo: "ORCAMENTO", id: "o1" }, aberto: true, onFechar: () => {} }));
    await esperar(40);
  };
  const campo = () => $<HTMLTextAreaElement>("[data-campo=informacoes]")!.value;
  it("sem editar, troca com a natureza; editado (ou apagado), fica", async () => {
    await abrir();
    expect(campo()).toBe("Texto da venda.");
    await mudar("[data-campo=natureza]", "n2"); await esperar(550);
    expect([campo(), enviados.at(-1)!.corpo.informacoesComplementares]).toEqual(["Texto da remessa.", null]);
    await mudar("[data-campo=informacoes]", "");
    await mudar("[data-campo=natureza]", "n1"); await esperar(550);
    expect([campo(), enviados.at(-1)!.corpo.informacoesComplementares]).toEqual(["", ""]);
  });
});

describe("Busca automática de notas recebidas", () => {
  const busca = { temEmitente: true, ativa: true, ativadaEm: null, buscaEm: null, erro: null, erroEm: null, aviso: null };
  const abrir = async (podeAtivar = true, b: object = busca) => montar(createElement((await import("@/components/fiscal/notas-recebidas")).PainelBusca, { busca: b as any, podeAtivar }));
  it("desliga só depois de confirmar", async () => {
    await abrir();
    avisos.confirmar.mockResolvedValueOnce(false);
    await clicar("[data-desligar-busca]");
    expect(enviados).toEqual([]);
    avisos.confirmar.mockResolvedValueOnce(true);
    await clicar("[data-desligar-busca]");
    expect(enviados.map((e) => [e.metodo, e.url])).toEqual([["DELETE", "/api/fiscal/recebidas/ativar"]]);
  });
  it("sem a permissão, ou já desligada, o botão não aparece", async () => {
    await abrir(false);
    expect([$("[data-desligar-busca]"), !!$("[data-ultima-busca]")]).toEqual([null, true]);
    act(() => root!.unmount());
    await abrir(true, { ...busca, ativa: false });
    expect([$("[data-desligar-busca]"), !!$("[data-ligar-busca]")]).toEqual([null, true]);
  });
});

describe("Faturar o mês: ligar com o dia já passado", () => {
  it("a regra é a mesma que o Salvar grava", () => {
    const br = (d: string) => new Date(`${d}T15:00:00Z`);
    expect([soGeraNoMesQueVem(5, null, br("2027-02-12")), soGeraNoMesQueVem(12, null, br("2027-02-12")), soGeraNoMesQueVem(20, null, br("2027-02-12"))]).toEqual([true, false, false]);
    expect(soGeraNoMesQueVem(20, "2027-01", br("2027-02-12"))).toBe(true); // a competência já saiu
  });
  it("a tela diz antes de salvar e no aviso; com o dia por vir, não", async () => {
    vi.useFakeTimers({ now: new Date("2027-02-12T15:00:00Z"), toFake: ["Date"] });
    const { FaturarMesConfigClient } = await import("@/components/config/faturar-mes-config-client");
    await montar(createElement(FaturarMesConfigClient, { inicial: { corte: 10, auto: false, dia: 5 }, ligadoPor: null, ultima: null, podeEditar: true }));
    expect($("[data-so-mes-que-vem]")).toBeNull();
    await clicar('[data-secao="automatico"] [role=switch]');
    expect($("[data-so-mes-que-vem]")!.textContent).toContain("no dia 5 do mês que vem");
    await clicar("[data-salvar-faturar-mes]");
    expect(avisos.toast).toHaveBeenLastCalledWith("Salvo. A próxima geração é no dia 5 do mês que vem.");
    await mudar("[data-campo=dia]", "20");
    expect($("[data-so-mes-que-vem]")).toBeNull();
    await clicar("[data-salvar-faturar-mes]");
    expect(avisos.toast).toHaveBeenLastCalledWith("Salvo. As faturas saem sozinhas no dia 20.");
  });
});
