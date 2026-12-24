// @vitest-environment happy-dom
/**
 * Tela "Faturamento de contratos" (componente real, num DOM de verdade). Prova:
 *  - cards do mês (contratos, concluídas, em andamento, precisam de você) com valor e quantidade;
 *  - planilha no desktop e cartões no celular com a etapa, a medição, a NF, o boleto e o erro;
 *  - sem execução: o que esperar ("Fatura no dia 20" / "Sem cobrança neste mês");
 *  - "Tentar de novo" só no que falhou/parou: chama a API, avisa o resultado e recarrega;
 *  - "Precisam de você" filtra pela URL; ⓘ fora de qualquer botão; mês a mês, sem período personalizado.
 */
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import type { LinhaFaturamentoContrato, ResumoFaturamentoContratos } from "@/lib/faturamento/painel-contratos-server";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;

const nav = vi.hoisted(() => ({ refresh: vi.fn(), replace: vi.fn(), sp: new URLSearchParams() }));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh: nav.refresh, push: () => {}, replace: nav.replace }),
  usePathname: () => "/financeiro/faturamento-contratos",
  useSearchParams: () => nav.sp,
}));
const avisos = vi.hoisted(() => ({ lista: [] as [string, string][] }));
vi.mock("@/components/ui/avisos", async (orig) => ({
  ...(await orig<typeof import("@/components/ui/avisos")>()),
  toast: (m: string, t = "sucesso") => { avisos.lista.push([m, t]); },
}));

let root: Root;
let caixa: HTMLDivElement;
let respostaTentar: { status: number; corpo: any };
const posts: string[] = [];

const linha = (o: Partial<LinhaFaturamentoContrato> & { contratoId: string }): LinhaFaturamentoContrato => ({
  contratoNumero: `CT-${o.contratoId}`, cliente: `Cliente ${o.contratoId}`, valor: 1000, frequencia: "por mês", aprovacaoAutomatica: false,
  previsto: null, execucao: null, ...o,
});
const exec = (o: Record<string, unknown>) => ({
  id: "x", etapa: "MEDICAO", situacao: "PENDENTE", erro: null, tentativas: 0, atualizadoEm: "2026-11-20T11:23:00.000Z", medicao: null, nf: null, cobrancas: [], ...o,
});
const LINHAS: LinhaFaturamentoContrato[] = [
  linha({ contratoId: "a", aprovacaoAutomatica: true, execucao: exec({ id: "ea", etapa: "CONCLUIDA", situacao: "CONCLUIDA", medicao: { id: "m1", numero: "MED-2026-0007", status: "NF_EMITIDA", nfNumero: "123", situacao: "NF emitida" }, nf: { numero: "123", situacao: "AUTORIZADA" }, cobrancas: [{ id: "cr1", numero: "CT-1/202611", boleto: "EMITIDO" }] }) as any }),
  linha({ contratoId: "b", valor: 900, frequencia: "a cada 3 meses", execucao: exec({ id: "eb", etapa: "APROVACAO", situacao: "AGUARDANDO", medicao: { id: "m2", numero: "MED-2026-0008", status: "AGUARDANDO_APROVACAO", nfNumero: null, situacao: "Aguardando aprovação" } }) as any }),
  linha({ contratoId: "c", execucao: exec({ id: "ec", etapa: "MEDICAO", situacao: "FALHA", tentativas: 3, erro: "banco fora do ar" }) as any }),
  linha({ contratoId: "f", execucao: exec({ id: "ef", etapa: "NFSE", situacao: "AGUARDANDO", medicao: { id: "m3", numero: "MED-2026-0009", status: "PC_RECEBIDO", nfNumero: null, situacao: "Pedido recebido" }, nf: { numero: null, situacao: "PREFEITURA" } }) as any }),
  linha({ contratoId: "g", execucao: exec({ id: "eg", etapa: "NFSE", situacao: "PENDENCIA", erro: "A prefeitura não aceitou a NFS-e: código inválido.", medicao: { id: "m4", numero: "MED-2026-0010", status: "PC_RECEBIDO", nfNumero: null, situacao: "Pedido recebido" }, nf: { numero: null, situacao: "NAO_ACEITA" } }) as any }),
  linha({ contratoId: "h", execucao: exec({ id: "eh", etapa: "BOLETO", situacao: "PENDENCIA", medicao: { id: "m5", numero: "MED-2026-0011", status: "NF_EMITIDA", nfNumero: "88", situacao: "NF emitida" }, nf: { numero: "88", situacao: "MANUAL" }, cobrancas: [{ id: "p1", numero: "CR-2026-0001/1", boleto: "EMITIDO" }, { id: "p2", numero: "CR-2026-0001/2", boleto: null }] }) as any }),
  linha({ contratoId: "d", previsto: "Fatura no dia 20" }),
  linha({ contratoId: "e", previsto: "Sem cobrança neste mês" }),
];
const RESUMO: ResumoFaturamentoContratos = { contratos: { q: 8, v: 7900 }, concluidas: { q: 1, v: 1000 }, andamento: { q: 1, v: 900 }, atencao: { q: 1, v: 1000 } };
const PERIODO = { tipo: "mes" as const, mes: "2026-11", de: null, ate: null, ref: null, dias: { de: "2026-11-01", ate: "2026-11-30" }, rotulo: "Novembro de 2026" };
const sp = (t: string) => t.replace(/ /g, " ");
const $ = <T extends Element = HTMLElement>(s: string) => caixa.querySelector(s) as T | null;
const $$ = (s: string) => [...caixa.querySelectorAll(s)];

beforeAll(async () => { await import("@/components/financeiro/faturamento-contratos-view"); }, 120_000);
beforeEach(() => {
  avisos.lista = []; posts.length = 0; nav.refresh.mockClear(); nav.replace.mockClear(); nav.sp = new URLSearchParams();
  respostaTentar = { status: 200, corpo: { ok: true, execucao: { situacao: "CONCLUIDA" } } };
  globalThis.fetch = vi.fn(async (u: any, init?: RequestInit) => {
    // A preferência da planilha (TabelaPro, Leva I.2) não conta: só as chamadas da tela
    if (!String(u).startsWith("/api/preferencias/")) posts.push(`${init?.method ?? "GET"} ${String(u)}`);
    return new Response(JSON.stringify(respostaTentar.corpo), { status: respostaTentar.status, headers: { "Content-Type": "application/json" } });
  }) as any;
  caixa = document.createElement("div");
  document.body.appendChild(caixa);
  root = createRoot(caixa);
});
afterEach(() => { act(() => root.unmount()); caixa.remove(); });

async function montar(soAtencao = false, linhas = LINHAS, resumo = RESUMO) {
  const { FaturamentoContratosView } = await import("@/components/financeiro/faturamento-contratos-view");
  await act(async () => root.render(createElement(FaturamentoContratosView, { periodo: PERIODO, linhas, resumo, soAtencao })));
}
const tr = (id: string) => $(`table [data-linha-contrato="${id}"]`)!;
const card = (id: string) => $(`li[data-linha-contrato="${id}"]`)!;

describe("Faturamento de contratos", () => {
  it("cards do mês e a planilha: etapa, medição, NF, boleto, erro; sem execução, o que esperar", async () => {
    await montar();
    expect(sp($('[data-card="contratos"]')!.textContent!)).toBe("Contratos automáticos (8)R$ 7.900,00");
    expect(sp($('[data-card="concluidas"]')!.textContent!)).toBe("Concluídas (1)R$ 1.000,00");
    expect(sp($('[data-card="atencao"]')!.textContent!)).toContain("Com pendência");
    expect($("[data-mes-rotulo]")!.textContent).toBe("Novembro de 2026");
    expect($("[data-alternar-periodo]")).toBeNull(); // por competência: só mês a mês

    expect(tr("a").querySelector("[data-situacao]")!.textContent).toBe("Concluída");
    expect(tr("a").querySelector("[data-medicao]")!.textContent).toBe("2026-0007");
    expect(tr("a").querySelector("[data-medicao]")!.getAttribute("href")).toBe("/financeiro/faturas/m1");
    expect([tr("a").querySelector("[data-nf]")!.textContent, tr("a").querySelector("[data-boleto]")!.textContent]).toEqual(["nº 123", "Emitido"]);
    // NF → a medição (onde ficam a nota e o PDF); boleto → a conta a receber aberta na gaveta
    expect(tr("a").querySelector("[data-nf] a")!.getAttribute("href")).toBe("/financeiro/faturas/m1");
    expect(tr("a").querySelector("[data-nf] a")!.className).toContain("whitespace-nowrap"); // o nº da NF numa linha só
    expect(tr("a").querySelector("[data-boleto] a")!.getAttribute("href")).toBe("/financeiro/contas-receber?conta=cr1&periodo=todos");
    expect(tr("a").textContent).toContain("aprova sozinho");
    expect(tr("b").querySelector("[data-situacao]")!.textContent).toBe("Aprovação · Aguardando");
    expect(sp(tr("b").textContent!)).toContain("a cada 3 meses");
    expect(tr("b").querySelector("[data-valor]")!.textContent).toBe("900,00");
    expect([tr("b").querySelector("[data-nf]")!.textContent, tr("b").querySelector("[data-boleto]")!.textContent]).toEqual(["—", "—"]);
    expect(tr("c").querySelector("[data-situacao]")!.textContent).toBe("Fatura · Falhou");
    expect(tr("c").querySelector("[data-erro]")!.textContent).toBe("banco fora do ar");
    expect(tr("d").querySelector("[data-previsto]")!.textContent).toBe("Fatura no dia 20");
    expect(tr("e").querySelector("[data-previsto]")!.textContent).toBe("Sem cobrança neste mês");
    // "Tentar de novo" só no que falhou/parou
    expect($$("table [data-tentar]").map((b) => b.getAttribute("data-tentar"))).toEqual(["ec", "eg", "eh"]);
    // NF: na prefeitura, não aceita, manual — com o link para a medição
    expect([tr("f"), tr("g"), tr("h")].map((t) => [t.querySelector("[data-nf]")!.textContent, t.querySelector("[data-nf] a")!.getAttribute("href")])).toEqual([
      ["Na prefeitura", "/financeiro/faturas/m3"], ["Não aceita", "/financeiro/faturas/m4"], ["nº 88", "/financeiro/faturas/m5"],
    ]);
    expect(tr("f").querySelector("[data-situacao]")!.textContent).toBe("NFS-e · Aguardando");
    expect(tr("h").querySelector("[data-situacao]")!.textContent).toBe("Boleto · Pendência");
    // Parcelas: um boleto por cobrança, cada uma com o seu link
    expect([...tr("h").querySelectorAll("[data-boleto] a")].map((a) => [a.textContent, a.getAttribute("href")])).toEqual([
      ["1: Emitido", "/financeiro/contas-receber?conta=p1&periodo=todos"], ["2: Sem boleto", "/financeiro/contas-receber?conta=p2&periodo=todos"],
    ]);
    // Celular: os mesmos dados em cartões
    expect(card("c").textContent).toContain("banco fora do ar");
    expect(card("a").textContent).toContain("Fatura 2026-0007");
    expect(card("a").textContent).toContain("NF nº 123");
    expect(card("a").textContent).toContain("Boleto Emitido");
    expect(card("d").textContent).toContain("Fatura no dia 20");
    // ⓘ fora de qualquer botão/link
    for (const d of $$('button[aria-label^="Sobre"], button[aria-describedby]')) expect(d.parentElement!.closest("button, a")).toBeNull();
  });

  it("Tentar de novo: chama a API, avisa e recarrega; se ainda falha, mostra o erro; erro da API aparece", async () => {
    await montar();
    await act(async () => { tr("c").querySelector<HTMLButtonElement>("[data-tentar]")!.click(); });
    await act(async () => { await new Promise((r) => setTimeout(r, 0)); });
    expect(posts).toEqual(["POST /api/faturamento-contratos/ec/tentar"]);
    expect(avisos.lista).toEqual([["Cobrança enviada.", "sucesso"]]);
    expect(nav.refresh).toHaveBeenCalledTimes(1);

    respostaTentar = { status: 200, corpo: { ok: true, execucao: { situacao: "PENDENTE", erro: "banco fora do ar" } } };
    await act(async () => { card("c").querySelector<HTMLButtonElement>("[data-tentar]")!.click(); });
    await act(async () => { await new Promise((r) => setTimeout(r, 0)); });
    expect(avisos.lista[1]).toEqual(["banco fora do ar", "erro"]);

    respostaTentar = { status: 403, corpo: { erro: "Sem permissão para esta ação. Fale com o administrador." } };
    await act(async () => { tr("c").querySelector<HTMLButtonElement>("[data-tentar]")!.click(); });
    await act(async () => { await new Promise((r) => setTimeout(r, 0)); });
    expect(avisos.lista[2]).toEqual(["Sem permissão para esta ação. Fale com o administrador.", "erro"]);
    expect(nav.refresh).toHaveBeenCalledTimes(2); // erro da API não recarrega
  });

  it("“Precisam de você” filtra (pela URL) e o vazio explica; nenhum contrato automático: diz onde ligar", async () => {
    await montar();
    await act(async () => { $<HTMLButtonElement>('[data-card="atencao"]')!.click(); });
    expect(nav.replace.mock.calls.at(-1)![0]).toBe("/financeiro/faturamento-contratos?atencao=1");
    act(() => root.unmount());
    root = createRoot(caixa);
    await montar(true);
    expect($$("table [data-linha-contrato]").map((l) => l.getAttribute("data-linha-contrato"))).toEqual(["c", "g", "h"]);
    expect($('[data-card="atencao"]')!.getAttribute("aria-pressed")).toBe("true");
    act(() => root.unmount());
    root = createRoot(caixa);
    await montar(true, LINHAS.filter((l) => !["c", "g", "h"].includes(l.contratoId)));
    expect($("[data-lista-vazia]")!.textContent).toContain("Nada parado neste mês");
    act(() => root.unmount());
    root = createRoot(caixa);
    await montar(false, []);
    // FIN-60: o caminho é um botão para os contratos, com a instrução numa linha
    expect($("[data-lista-vazia]")!.textContent).toContain("Nenhum contrato com faturamento automático");
    expect($("[data-lista-vazia] [data-abrir-contratos]")!.getAttribute("href")).toBe("/contratos");
    expect($("[data-lista-vazia]")!.textContent).toContain("Ligue Faturamento automático no contrato, em Valores e faturamento.");
  });

  it("FIN-61: sem contrato automático, nada de cards zerados; 'Ver medições' é botão", async () => {
    const ZERO: ResumoFaturamentoContratos = { contratos: { q: 0, v: 0 }, concluidas: { q: 0, v: 0 }, andamento: { q: 0, v: 0 }, atencao: { q: 0, v: 0 } };
    await montar(false, [], ZERO);
    expect($("[data-cards]")).toBeNull();
    expect($("[data-lista-vazia]")).not.toBeNull();
    expect($("[data-ver-medicoes]")!.className).toContain("btn-secondary");
    act(() => root.unmount());
    root = createRoot(caixa);
    await montar();
    expect($("[data-cards]")).not.toBeNull();
  });
  it("QA-40: contratos sem faturamento automático do mês — fatura ou conta no mesmo padrão (documento · situação), ou Falta gerar; sem o Gerar medições", async () => {
    const ZERO: ResumoFaturamentoContratos = { contratos: { q: 0, v: 0 }, concluidas: { q: 0, v: 0 }, andamento: { q: 0, v: 0 }, atencao: { q: 0, v: 0 } };
    const manuais = [
      { contratoId: "m1", contratoNumero: "CT-45", cliente: "Colégio", valor: 1500, medicao: null, conta: null },
      { contratoId: "m2", contratoNumero: "CT-41", cliente: "Colégio", valor: 2100, medicao: { id: "med2", numero: "MED-2", status: "RASCUNHO", situacao: "Rascunho" }, conta: null },
      { contratoId: "m3", contratoNumero: "CT-38", cliente: "Clínica", valor: 2450, medicao: null, conta: { id: "cr939", numero: "CR-939", situacao: "Recebido" } },
    ];
    const { FaturamentoContratosView } = await import("@/components/financeiro/faturamento-contratos-view");
    await act(async () => root.render(createElement(FaturamentoContratosView, { periodo: PERIODO, linhas: [], resumo: ZERO, soAtencao: false, manuais, competencia: { ano: 2026, mes: 11 } })));
    // Sem automático: o vazio "Nenhum contrato com faturamento automático" não aparece em cima da lista dos manuais
    expect($("[data-lista-vazia]")).toBeNull();
    const secao = $("[data-contratos-manuais]")!;
    expect(secao.querySelector("[data-faltam-gerar]")!.textContent).toBe("1 falta gerar");
    expect($('[data-contrato-manual="m1"] [data-falta-gerar]')!.textContent).toBe("Falta gerar");
    expect($('[data-contrato-manual="m2"] [data-manual-medicao]')!.getAttribute("href")).toBe("/financeiro/faturas/med2");
    expect($('[data-contrato-manual="m2"]')!.textContent).toContain("Fatura 2 · Rascunho");
    // Ajustes do Faturar o mês (ponto 7): a conta no mesmo padrão da fatura, o documento e a situação
    expect($('[data-contrato-manual="m3"] [data-manual-conta]')!.textContent).toBe("CR-939 · Recebido");
    expect($('[data-contrato-manual="m3"] [data-manual-conta]')!.getAttribute("href")).toBe("/financeiro/contas-receber?conta=cr939&periodo=todos");
    // Ajustes do Faturar o mês (ponto 5): um caminho só, o "Faturar o mês" do topo (o "Gerar medições do mês" saiu)
    expect(document.body.textContent).not.toContain("Gerar medições do mês");
    expect([...secao.querySelectorAll("button")].map((b) => b.textContent ?? "").filter((t) => /gerar/i.test(t))).toEqual([]);
    expect($("[data-faturar-mes]")!.getAttribute("href")).toBe("/financeiro/faturar?competencia=2026-11");
    // No filtro "Com pendência", a lista dos manuais não aparece
    act(() => root.unmount());
    root = createRoot(caixa);
    await act(async () => root.render(createElement(FaturamentoContratosView, { periodo: PERIODO, linhas: [], resumo: ZERO, soAtencao: true, manuais, competencia: { ano: 2026, mes: 11 } })));
    expect($("[data-contratos-manuais]")).toBeNull();
  });
});
