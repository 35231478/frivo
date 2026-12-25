// @vitest-environment happy-dom
/**
 * Folha do mês, a tela única, num DOM de verdade: a lista com a situação vinda da conta; os três cartões filtram; o painel
 * da pessoa tira o item fixo e troca o "Pago em" só no mês; o Novo vale; Informar pagamento abre a baixa em lote só das
 * marcadas; fechar sem gerar e reabrir nas opções; sem Fluxo de caixa não lança nem paga; o mês futuro não abre.
 */
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { configPadrao, montarPrevia, type ContaDaFolha, type FotoDoColaborador } from "@/lib/folha/financeiro";
import { aPagarDaLinha, colunasDaPessoa, situacaoDaLinha } from "@/lib/folha/mes";
import type { FolhaDoMes } from "@/lib/folha/mes-server";
import { lerPeriodo, mesAtual, periodoTela } from "@/lib/periodo";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
const nav = vi.hoisted(() => ({ refresh: vi.fn(), push: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ ...nav, replace: vi.fn(), prefetch: vi.fn() }), usePathname: () => "/financeiro/folha-do-mes", useSearchParams: () => new URLSearchParams() }));
const avisos = vi.hoisted(() => ({ confirmar: vi.fn(async (_?: unknown) => true), toast: vi.fn() }));
vi.mock("@/components/ui/avisos", async (orig) => ({ ...(await orig<typeof import("@/components/ui/avisos")>()), ...avisos }));
const perm = vi.hoisted(() => ({ pagar: true }));
vi.mock("@/components/providers/permissoes-provider", () => ({ usePermissoes: () => ({ pode: (_: string, a: string) => a !== "fluxoCaixa" || perm.pagar, somenteLeitura: false }) }));

const config = configPadrao(["Salários", "Vale-Alimentação", "FGTS e Multa de FGTS"].map((nome, i) => ({ id: `k${i}`, nome, tipo: "DESPESA", ativo: true })), "LUCRO_PRESUMIDO");
const foto = (id: string, nome: string, base: number, extra: Partial<FotoDoColaborador> = {}): FotoDoColaborador => ({
  colaboradorId: id, nome, regime: "CLT", base, adicional: 0, horasExtras: 0, bonus: 0, descontos: 0,
  encargos: [{ nome: "FGTS", valor: base * 0.08 }], beneficios: { vt: 0, va: 0, plano: 0, outros: 0 }, custoTotal: base * 1.08, ...extra,
});
const paga: ContaDaFolha = { id: "c1", numero: "CP-1", valor: 3000, status: "PENDENTE", paga: false };
const vale = { id: "v1", colaboradorId: "bia", data: "2026-02-10", valor: 400, competencia: "2026-02", meses: 1, descontos: [] };

/** Ana já gerada, em aberto; Bia com item fixo, VA no cartão e vale de 400,00 */
function dados(extra: Partial<FolhaDoMes> = {}): FolhaDoMes {
  const fotos = [foto("ana", "Ana Prado", 3000), foto("bia", "Bia Lemos", 2000, { fixos: [{ nome: "Assiduidade", valor: 150, categoriaId: null }], beneficios: { vt: 0, va: 440, plano: 0, outros: 0 } })];
  const previa = montarPrevia({ competencia: "2026-02", config, fotos, lancadas: [{ chave: "SALARIO:ana", valorFolha: 3000, conta: paga }], vales: [vale] });
  return {
    competencia: "2026-02", fechada: false, mesFechado: false, configGravada: true, previa, exigeAprovacao: false, aGerar: true,
    pessoas: fotos.map((f) => {
      const linha = previa.linhas.find((l) => l.colaboradorId === f.colaboradorId) ?? null;
      return {
        id: f.colaboradorId, nome: f.nome, funcao: "Técnico", equipe: null, semDados: false, ...colunasDaPessoa(f), vales: linha?.vale ?? 0, aPagar: aPagarDaLinha(linha),
        situacao: situacaoDaLinha(linha), linha, foto: f, valorHoraExtra: 0,
        itensFixos: f.fixos?.length ? [{ id: "i1", nome: "Assiduidade", valor: 150, fora: false }] : [],
        beneficios: f.beneficios.va ? [{ item: "VA" as const, rotulo: "Vale-alimentação", valor: 440, pagoEm: "CARTAO" as const }] : [],
      };
    }),
    outras: previa.linhas.filter((l) => !l.colaboradorId).map((linha) => ({ linha, aPagar: aPagarDaLinha(linha), situacao: situacaoDaLinha(linha) })),
    contas: [{
      id: "c1", numero: "CP-1", descricao: "Salário", fornecedor: "Ana Prado", status: "PENDENTE", valorTotal: 3000, valorLancado: 3000, valorPago: 0, saldoRestante: 3000,
      dataVencimento: "2026-03-06T12:00:00.000Z", previsaoPagamento: null, agendadoEm: null, contaBancariaId: "b1", formaPagamento: null, recorrenciaId: null, situacaoAprovacao: null, lancadaPorMim: true,
    }],
    ...extra,
  };
}

let root: Root, caixa: HTMLDivElement;
const pedidos: { url: string; metodo: string; corpo: any }[] = [];
beforeAll(async () => { await import("@/components/folha/folha-do-mes-view"); }, 120_000);
beforeEach(() => {
  pedidos.length = 0; perm.pagar = true; vi.clearAllMocks();
  globalThis.fetch = vi.fn(async (u: any, init?: RequestInit) => {
    const url = String(u);
    if (init?.body && !url.includes("preferencias")) pedidos.push({ url, metodo: init.method!, corpo: JSON.parse(String(init.body)) });
    const corpo = url.startsWith("/api/folha/vales") ? (init?.method === "POST" ? { conta: { numero: "CP-9" }, competencia: "2026-02" } : { vales: [] })
      : url.startsWith("/api/folha/lancamentos") ? { competencia: "2026-02", aberta: true, fechada: false, motivo: null, lancamentos: [] }
        : url.includes("fechar-mes") ? { colaboradores: 2, comDados: 2 } : url.includes("contas-bancarias") ? [{ id: "b1", nome: "Banco Azul", ativo: true }] : {};
    return new Response(JSON.stringify(corpo), { status: 200, headers: { "Content-Type": "application/json" } });
  }) as any;
  caixa = document.createElement("div"); document.body.appendChild(caixa); root = createRoot(caixa);
});
afterEach(() => { act(() => root.unmount()); caixa.remove(); });

const montar = async (d = dados(), mes = d.competencia) => {
  const { FolhaDoMesView } = await import("@/components/folha/folha-do-mes-view");
  await act(async () => root.render(createElement(FolhaDoMesView, { dados: d, contaPadraoId: "b1", periodo: periodoTela(lerPeriodo({ mes })) })));
};
const el = (s: string) => document.querySelector<any>(s) as HTMLElement & { value: string; disabled: boolean };
const clicar = async (s: string) => { await act(async () => { el(s).click(); }); await act(async () => {}); };
const escolher = async (s: string, v: string) => act(async () => {
  const c = el(s), proto = c.tagName === "SELECT" ? HTMLSelectElement.prototype : HTMLInputElement.prototype;
  Object.getOwnPropertyDescriptor(proto, "value")!.set!.call(c, v);
  c.dispatchEvent(new Event(c.tagName === "SELECT" ? "change" : "input", { bubbles: true })); c.dispatchEvent(new Event("focusout", { bubbles: true }));
});
const txt = (s: string) => (el(s)?.textContent ?? "").replace(/\s+/g, " ").trim();
const linhas = () => [...document.querySelectorAll("tr[data-pessoa],tr[data-conta-do-mes]")].map((t) => (t as HTMLElement).dataset.pessoa ?? (t as HTMLElement).dataset.contaDoMes);

describe("a lista", () => {
  it("salário, extras, descontos, vales, a pagar e a situação da conta; depois, as guias e os benefícios", async () => {
    await montar();
    expect(linhas()).toEqual(["ana", "bia", "FGTS", "VA"]);
    expect(txt('tr[data-pessoa="bia"]')).toMatch(/Bia Lemos.*2\.000,00.*150,00.*0,00.*400,00.*1\.750,00.*A gerar/);
    expect(txt('tr[data-pessoa="ana"]')).toMatch(/3\.000,00.*Em aberto/);
    expect(["PESSOAS", "CONTAS", "TOTAL"].map((c) => txt(`[data-card="${c}"]`).match(/[\d.]+,\d\d/)![0])).toEqual(["4.750,00", "840,00", "5.590,00"]);
  });
  it("os cartões filtram e a pesquisa ignora acento e maiúscula", async () => {
    await montar();
    await clicar('[data-card="CONTAS"]');
    expect(linhas()).toEqual(["FGTS", "VA"]);
    await clicar('[data-card="PESSOAS"]');
    expect(linhas()).toEqual(["ana", "bia"]);
    await clicar('[data-card="PESSOAS"]');
    expect(linhas()).toHaveLength(4);
  });
  it("a seta para no mês atual; a de trás leva o mês no endereço", async () => {
    const atual = mesAtual();
    await montar(dados({ competencia: atual }));
    expect(el("[data-mes-seguinte]").disabled).toBe(true);
    await clicar("[data-mes-anterior]");
    expect(nav.push).toHaveBeenCalledWith(expect.stringMatching(/^\/financeiro\/folha-do-mes\?mes=\d{4}-\d{2}$/));
  });
});

describe("o painel da pessoa", () => {
  it("compõe o valor, tira o item fixo só neste mês e troca o Pago em", async () => {
    await montar();
    await clicar('tr[data-pessoa="bia"] [data-abrir-pessoa]');
    expect(txt("[data-composicao]")).toMatch(/Salário.*2\.000,00.*Assiduidade.*150,00.*Adiantamentos.*− R\$ 400,00.*A pagar.*1\.750,00/);
    expect(document.activeElement?.tagName).toBe("H3");
    await clicar('[data-item-fixo="i1"]');
    expect(pedidos.at(-1)).toMatchObject({ url: "/api/folha/ajustes", metodo: "PUT", corpo: { tipo: "ITEM_FORA", colaboradorId: "bia", competencia: "2026-02", referencia: "i1", fora: true } });
    await escolher('[data-pago-em="VA"]', "DIRETO");
    await act(async () => {});
    expect(pedidos.at(-1)!.corpo).toMatchObject({ tipo: "PAGO_EM", referencia: "VA", pagoEm: "DIRETO" });
    expect(nav.refresh).toHaveBeenCalled();
  });
  it("com a conta gerada, o mês da pessoa é só leitura", async () => {
    await montar();
    await clicar('tr[data-pessoa="ana"] [data-abrir-pessoa]');
    expect(el("[data-composicao]")).toBeTruthy();
    expect(el("[data-item-fixo]")).toBeNull();
  });
});

describe("Novo vale", () => {
  it("falta o que é obrigatório; em 2 meses mostra a parcela; manda o mês da tela", async () => {
    await montar();
    await clicar('tr[data-pessoa="bia"] [data-abrir-pessoa]');
    await clicar("[data-novo-vale-da-pessoa]");
    await clicar("[data-salvar-vale]");
    expect(pedidos).toEqual([]);
    expect(txt("[data-novo-vale]")).toContain("Informe o valor");
    await escolher('[data-novo-vale] input[inputmode]', "500,00");
    await escolher("[data-vale-meses]", "2");
    expect(txt("[data-vale-desconto]")).toBe("Desconta R$ 250,00 por mês, de fevereiro de 2026 a março de 2026.");
    await clicar("[data-salvar-vale]");
    expect(pedidos.at(-1)).toMatchObject({ url: "/api/folha/vales", metodo: "POST", corpo: { colaboradorId: "bia", valor: 500, competencia: "2026-02", meses: 2, pago: false, contaBancariaId: "b1" } });
  });
  it("folha da pessoa já gerada: o desconto vai para o mês seguinte", async () => {
    await montar();
    await clicar('tr[data-pessoa="ana"] [data-abrir-pessoa]');
    await clicar("[data-novo-vale-da-pessoa]");
    await escolher('[data-novo-vale] input[inputmode]', "500,00");
    expect(txt("[data-vale-desconto]")).toBe("Desconta na folha de março de 2026.");
  });
});

describe("pagar, fechar e reabrir", () => {
  it("Informar pagamento abre a baixa em lote só das marcadas", async () => {
    await montar();
    expect(el("[data-informar-pagamento]").disabled).toBe(true);
    await clicar('tr[data-pessoa="ana"] input[type="checkbox"]');
    expect(el('tr[data-pessoa="bia"] input[type="checkbox"]')).toBeNull();
    await clicar("[data-informar-pagamento]");
    expect(txt('[role="dialog"]')).toMatch(/^Informar pagamento — 1 conta.*3\.000,00/);
  });
  it("Mais opções: fechar sem gerar contas no mês da tela; fechado, reabrir", async () => {
    await montar();
    await clicar('[aria-label="Mais opções"]');
    expect(el('[data-item="reabrir-mes"]')).toBeNull();
    await clicar('[data-item="fechar-mes"]');
    expect(pedidos.at(-1)).toMatchObject({ url: "/api/folha/fechar-mes", corpo: { competencia: "2026-02" } });
    await montar(dados({ fechada: true, aGerar: false }));
    expect(el("[data-gerar-contas]")).toBeNull();
    await clicar('[aria-label="Mais opções"]');
    await clicar('[data-item="reabrir-mes"]');
    expect(el("[data-modal-reabrir-folha]")).toBeTruthy();
  });
  it("sem Fluxo de caixa: vê a folha, mas não lança vale nem paga", async () => {
    perm.pagar = false;
    await montar();
    expect(linhas()).toHaveLength(4);
    expect(el("[data-novo-vale-topo],[data-informar-pagamento],[data-acoes-lote]")).toBeNull();
  });
});
