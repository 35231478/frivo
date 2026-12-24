// @vitest-environment happy-dom
/**
 * O Cumprimento de prazos na aba PRAZOS dos Relatórios do Operacional, num DOM de verdade (happy-dom):
 *  - cada prazo com as cinco situações do Field, em palavra e cor; o "sem registro" e a causa do cliente à parte, FORA do
 *    percentual;
 *  - todo número abre a lista dele, com os filtros da tela;
 *  - a tabela das OS e, no celular, os cartões, com as mesmas situações;
 *  - o PDF do cliente só com Relatórios › Exportar (não aparece desabilitado);
 *  - o vazio diz se faltou OS ou faltou prazo.
 * Os filtros e as abas são os da página: tests/unit/relatorios-operacional.test.ts.
 */
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import {
  AJUDA_PRAZO, contarSituacoes, LEGENDA_ESTADO, linhaComPrazo, motivosDeViolacao, percentualCumprimento, PRAZOS, resumoCumprimento, textoPercentual,
  type EstadoCumprimento, type LinhaCumprimento, type SituacaoPrazoRelatado,
} from "@/lib/prazos/cumprimento";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;

const nav = vi.hoisted(() => ({ replace: vi.fn(), push: vi.fn(), qs: "" }));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: nav.push, refresh: () => {}, replace: nav.replace, back: () => {} }),
  usePathname: () => "/relatorios", useSearchParams: () => new URLSearchParams(nav.qs),
}));

let root: Root | null = null;
let caixa: HTMLDivElement;

beforeAll(async () => { await import("@/components/relatorios-operacional/aba-prazos"); }, 120_000);
beforeEach(() => {
  nav.replace.mockClear(); nav.qs = "";
  vi.useFakeTimers({ toFake: ["Date"] }); vi.setSystemTime(new Date("2026-11-18T18:00:00.000Z"));
});
afterEach(() => { act(() => root?.unmount()); root = null; caixa?.remove(); vi.useRealTimers(); document.body.innerHTML = ""; });

const esperar = () => act(async () => { for (let i = 0; i < 6; i++) await new Promise((r) => setTimeout(r, 0)); });
const $ = (sel: string) => document.querySelector(sel) as HTMLElement | null;
const $$ = (sel: string) => [...document.querySelectorAll(sel)] as HTMLElement[];
const txt = (el: Element | null) => (el?.textContent ?? "").replace(/\s+/g, " ").trim();
const SITUACAO: Record<EstadoCumprimento, SituacaoPrazoRelatado> = { CUMPRIDO: "CONCLUIDO", DESCUMPRIDO: "CONCLUIDO_VIOLADO", CAUSA_CLIENTE: "CAUSA_CLIENTE", SEM_REGISTRO: "SEM_REGISTRO" };
/** Uma linha do relatório, só com o que o caso precisa dizer. NO_PRAZO, EM_RISCO e VIOLADO: a OS ainda aberta */
type Caso = EstadoCumprimento | "NO_PRAZO" | "EM_RISCO" | "VIOLADO" | null;
const estado = (c: Caso): EstadoCumprimento | null => (c === "NO_PRAZO" || c === "EM_RISCO" ? null : c === "VIOLADO" ? "DESCUMPRIDO" : c);
const situacao = (c: Caso): SituacaoPrazoRelatado | null => (c === null || c === "NO_PRAZO" || c === "EM_RISCO" || c === "VIOLADO" ? c : SITUACAO[c]);
const linha = (numero: string, [a, b, c]: [Caso, Caso, Caso], extra: Partial<LinhaCumprimento> = {}): LinhaCumprimento => ({
  id: `os-${numero}`, numero, clienteNome: "Hospital Santa Luzia", contratoNumero: "CT-2026/001",
  abertura: new Date("2026-11-05T12:00:00.000Z"), status: "CONCLUIDA",
  comparecer: estado(a), resolver: estado(b), execucao: estado(c), situacoes: { comparecer: situacao(a), resolver: situacao(b), execucao: situacao(c) },
  justificativa: null, motivo: "", ...extra,
});

const LINHAS: LinhaCumprimento[] = [
  linha("CH-101", ["CUMPRIDO", "CUMPRIDO", "CUMPRIDO"]),
  linha("CH-102", ["DESCUMPRIDO", "DESCUMPRIDO", "DESCUMPRIDO"], { justificativa: "FALTA_DE_PECA", motivo: "Falta de peça" }),
  linha("CH-103", ["SEM_REGISTRO", "CUMPRIDO", null], { clienteNome: "Padaria do Bairro", contratoNumero: null }),
];

async function montar({ linhas = LINHAS, semPrazo = 0, podeExportar = true, abreOs = true, sp = { mes: "2026-11" } }: { linhas?: LinhaCumprimento[]; semPrazo?: number; podeExportar?: boolean; abreOs?: boolean; sp?: Record<string, string> } = {}) {
  const { ListaUrl } = await import("@/components/listagem/lista-url");
  const { AbaPrazos } = await import("@/components/relatorios-operacional/aba-prazos");
  if (root) { act(() => root!.unmount()); caixa.remove(); }
  caixa = document.createElement("div"); document.body.appendChild(caixa); root = createRoot(caixa);
  const comPrazo = linhas.filter(linhaComPrazo);
  const doPrazo = (f: (p: (typeof PRAZOS)[number]) => unknown) => Object.fromEntries(PRAZOS.map((p) => [p, f(p)]));
  const painel = {
    resumo: resumoCumprimento(linhas), situacoes: doPrazo((p) => contarSituacoes(linhas, p)), motivos: doPrazo((p) => motivosDeViolacao(linhas, p)),
    linhas: comPrazo, semPrazo, total: comPrazo.length, pagina: 1,
  };
  const tela = createElement(AbaPrazos, { painel, sp, abreOs, podeExportar, porPagina: 20 } as any);
  await act(async () => { root!.render(createElement(ListaUrl, { chave: "relatorios-operacional", qAtual: "", children: tela } as any)); });
  await esperar();
}
const quadro = (prazo: string) => $(`[data-quadro-prazo='${prazo}']`)!;
const valor = (prazo: string, s: string) => txt(quadro(prazo).querySelector(`[data-situacao-prazo='${s}'] [data-valor]`));
const destino = (el: Element | null) => Object.fromEntries(new URLSearchParams((el?.getAttribute("href") ?? "").split("?")[1] ?? ""));

describe("Prazos: os quadros", () => {
  it("cada prazo com os cinco cartões do Field, na ordem, e o que ficou fora da conta à parte", async () => {
    await montar({ linhas: [...LINHAS, linha("CH-104", ["NO_PRAZO", "EM_RISCO", "VIOLADO"])] });
    const li = [...quadro("comparecer").querySelectorAll("li[data-situacao-prazo]")].map((l) => [l.getAttribute("data-situacao-prazo"), txt(l)]);
    expect(li).toEqual([["NO_PRAZO", "Dentro do prazo1"], ["EM_RISCO", "Em risco0"], ["VIOLADO", "Violado0"], ["CONCLUIDO", "Concluído no prazo1"], ["CONCLUIDO_VIOLADO", "Concluído com violação1"]]);
    expect(valor("comparecer", "SEM_REGISTRO")).toBe("1");
    expect(quadro("resolver").querySelector("[data-situacao-prazo='SEM_REGISTRO']")).toBeNull();
    expect([valor("resolver", "EM_RISCO"), valor("execucao", "VIOLADO")]).toEqual(["1", "1"]);
    expect(PRAZOS.map((p) => txt(quadro(p).querySelector("h2")))).toEqual(["Prazo de resposta", "Prazo de solução", "Prazo de execução"]);
    expect(Object.keys(AJUDA_PRAZO).sort()).toEqual([...PRAZOS].sort());
  });

  it("todo número com dado abre a lista dele com os filtros da tela; o zerado não é link", async () => {
    await montar({ sp: { mes: "2026-11", clienteId: "c1", contratoId: "ct1" } });
    const base = { aba: "prazos", mes: "2026-11", clienteId: "c1", contratoId: "ct1", lista: "prazos" };
    expect(destino(quadro("comparecer").querySelector("[data-situacao-prazo='CONCLUIDO'] a"))).toEqual({ ...base, prazo: "comparecer", sit: "CONCLUIDO" });
    expect(destino(quadro("comparecer").querySelector("[data-situacao-prazo='SEM_REGISTRO'] a"))).toEqual({ ...base, prazo: "comparecer", sit: "SEM_REGISTRO" });
    expect(destino(quadro("resolver").querySelector("[data-percentual]"))).toEqual({ ...base, prazo: "resolver", sit: "MEDIDOS" });
    expect(destino(quadro("geral").querySelector("[data-percentual]"))).toEqual({ ...base, sit: "MEDIDOS" });
    expect(destino(quadro("resolver").querySelector("[data-motivos] a"))).toEqual({ ...base, prazo: "resolver", sit: "VIOLADOS", motivo: "FALTA_DE_PECA" });
    expect(quadro("resolver").querySelector("[data-situacao-prazo='EM_RISCO'] a")).toBeNull();
  });

  it("o gráfico da situação soma os cinco cartões e abre as mesmas listas; o prazo sem nada diz isso em uma linha", async () => {
    await montar({ linhas: LINHAS.map((l) => ({ ...l, resolver: null, situacoes: { ...l.situacoes, resolver: null } })) });
    const barras = [...quadro("comparecer").querySelectorAll("[data-grafico-situacao] a")];
    expect(barras.map((a) => [destino(a).sit, a.getAttribute("aria-label")])).toEqual([["CONCLUIDO", "Concluído no prazo: 1. Abrir a lista"], ["CONCLUIDO_VIOLADO", "Concluído com violação: 1. Abrir a lista"]]);
    expect(txt(quadro("resolver"))).toBe("Prazo de soluçãoNenhum prazo no período.");
  });

  it("o percentual do período e o de cada prazo, com o 'sem registro' dito à parte, fora da conta", async () => {
    await montar();
    expect($$("[data-quadro-prazo]").map((q) => [q.getAttribute("data-quadro-prazo"), txt(q.querySelector("[data-percentual]")), txt(q.querySelector("[data-detalhe]"))])).toEqual([
      ["geral", "57%", "4 de 7 prazos cumpridos · 1 sem registro, fora da conta"],
      ["comparecer", "50%", "1 de 2 prazos cumpridos · 1 sem registro, fora da conta"],
      ["resolver", "67%", "2 de 3 prazos cumpridos"],
      ["execucao", "50%", "1 de 2 prazos cumpridos"],
    ]);
    // a conta da tela é a da lib: 4/7 = 57%. Se o "sem registro" contasse como descumprido, seriam 4/8 = 50%
    expect(percentualCumprimento(resumoCumprimento(LINHAS).geral)).toBe(57);
  });

  it("a causa do cliente fica fora do percentual, com o motivo entre os da violação e a explicação na ⓘ", async () => {
    await montar({ linhas: [linha("CH-301", ["CUMPRIDO", "CUMPRIDO", "CUMPRIDO"]), linha("CH-302", ["CAUSA_CLIENTE", "CAUSA_CLIENTE", null], { justificativa: "CLIENTE_AUSENTE", motivo: "Cliente ausente" })] });
    expect(txt(quadro("geral").querySelector("[data-percentual]"))).toBe("100%");
    expect(txt(quadro("geral").querySelector("[data-detalhe]"))).toBe("3 de 3 prazos cumpridos · 2 por causa do cliente, fora da conta");
    expect(valor("comparecer", "CAUSA_CLIENTE")).toBe("1");
    expect(txt(quadro("comparecer").querySelector("[data-motivos]"))).toContain("Cliente ausente");
    expect(txt(quadro("execucao").querySelector("[data-motivos]"))).toContain("Nenhuma violação no período.");
    expect(LEGENDA_ESTADO.CAUSA_CLIENTE).toContain("fora do percentual");
  });

  it("só casos sem registro: nada foi medido, então mostra '—' e não 0%, sem link", async () => {
    const linhas = [linha("CH-201", ["SEM_REGISTRO", "SEM_REGISTRO", null]), linha("CH-202", ["SEM_REGISTRO", "SEM_REGISTRO", null])];
    await montar({ linhas });
    const p = quadro("geral").querySelector("[data-percentual]")!;
    expect([txt(p), p.tagName]).toEqual(["—", "SPAN"]);
    expect(txt(quadro("geral").querySelector("[data-detalhe]"))).toBe("nenhum prazo medido · 4 sem registro, fora da conta");
    expect(txt($("[data-aba-prazos]"))).not.toContain("0%");
    expect(textoPercentual(resumoCumprimento(linhas).geral)).toBe("—");
  });
});

describe("Prazos: a tabela das OS", () => {
  const selos = (sel: string) => $$(`${sel} [data-situacao]`).map((e) => [e.getAttribute("data-situacao"), txt(e)]);

  it("cada prazo em PALAVRA; o que não existe fica num traço", async () => {
    await montar();
    expect($$("[data-linha-cumprimento]").map((l) => l.getAttribute("data-linha-cumprimento"))).toEqual(["CH-101", "CH-102", "CH-103"]);
    expect(selos("[data-linha-cumprimento='CH-102']")).toEqual(Array(3).fill(["CONCLUIDO_VIOLADO", "Concluído com violação"]));
    expect(selos("[data-linha-cumprimento='CH-103']")).toEqual([["SEM_REGISTRO", "Sem registro"], ["CONCLUIDO", "Concluído no prazo"]]);
    expect(txt($("[data-linha-cumprimento='CH-103']"))).toContain("—");
    // o justificado sem causa do cliente continua violado, com a nota
    expect(txt($("[data-linha-cumprimento='CH-102'] [data-atraso-justificado]"))).toBe("Justificado");
    expect($("[data-linha-cumprimento='CH-101'] [data-atraso-justificado]")).toBeNull();
  });

  it("a cor reforça a palavra: só a violação leva a cor de atraso", async () => {
    await montar({ linhas: [...LINHAS, linha("CH-104", ["NO_PRAZO", "EM_RISCO", "VIOLADO"]), linha("CH-105", ["CAUSA_CLIENTE", null, null], { justificativa: "ACESSO_NEGADO", motivo: "Acesso ao local negado" })] });
    const classe = (s: string) => $(`[data-situacao='${s}']`)!.className;
    expect(classe("CONCLUIDO")).toContain("pill-ok");
    for (const s of ["CONCLUIDO_VIOLADO", "VIOLADO"]) expect(classe(s), s).toContain("pill-atrasado");
    expect(classe("EM_RISCO")).toContain("pill-atencao");
    for (const s of ["NO_PRAZO", "SEM_REGISTRO"]) expect(classe(s), s).toContain("pill-previsto");
    expect(classe("CAUSA_CLIENTE")).toContain("pill-acento");
    // o motivo da pausa vem na própria linha, sem o selo genérico de justificado
    expect(txt($("[data-linha-cumprimento='CH-105'] [data-motivo-pausa]"))).toBe("Acesso ao local negado");
    expect($("[data-linha-cumprimento='CH-105'] [data-atraso-justificado]")).toBeNull();
  });

  it("o contador e o vazio dizem quantas OS do período não tinham prazo", async () => {
    await montar({ semPrazo: 4 });
    expect(txt($("[data-contador]"))).toBe("3 OS · 4 sem prazo definido");
    expect($("[data-sem-prazo]")!.getAttribute("href")).toMatch(/lista=prazos&sit=SEM_PRAZO/);
    await montar({ linhas: [], semPrazo: 7 });
    expect($("[data-tabela-cumprimento]")).toBeNull();
    expect(txt($("[data-lista-vazia]"))).toContain("Nenhuma OS do período tem prazo definido.");
    expect(txt(quadro("geral").querySelector("[data-percentual]"))).toBe("—");
    await montar({ linhas: [], semPrazo: 0 });
    expect(txt($("[data-lista-vazia]"))).toContain("Nenhuma OS aberta no período.");
  });

  it("no celular, os cartões trazem o número, o cliente e as mesmas situações", async () => {
    await montar();
    expect($$("[data-cartao-cumprimento]").map((c) => c.getAttribute("data-cartao-cumprimento"))).toEqual(["CH-101", "CH-102", "CH-103"]);
    const cartao = txt($("[data-cartao-cumprimento='CH-103']"));
    for (const x of ["Padaria do Bairro", "05/11/2026", "Prazo de resposta"]) expect(cartao).toContain(x);
    expect(selos("[data-cartao-cumprimento='CH-103']")).toEqual([["SEM_REGISTRO", "Sem registro"], ["CONCLUIDO", "Concluído no prazo"]]);
    expect(cartao).not.toContain("Prazo de execução"); // o prazo que não existe não ocupa espaço
  });

  it("sem OS › Visualizar, o número não é link", async () => {
    await montar();
    expect($("[data-linha-cumprimento='CH-101'] a")?.getAttribute("href")).toBe("/ordens/os-CH-101");
    await montar({ abreOs: false });
    expect($$("[data-tabela-cumprimento] a[href^='/ordens/'], [data-cartao-cumprimento] a")).toHaveLength(0);
  });
});

describe("Prazos: o PDF do cliente", () => {
  it("leva os filtros da tela; sem período no endereço, os últimos 7 dias da aba (o papel sozinho abre no mês)", async () => {
    await montar({ sp: { mes: "2026-11", clienteId: "c1" } });
    expect(txt($("[data-baixar-pdf]"))).toBe("PDF do cliente");
    expect($("[data-baixar-pdf]")!.getAttribute("href")).toBe("/api/relatorios/cumprimento-prazos?mes=2026-11&clienteId=c1");
    await montar({ sp: {} });
    expect($("[data-baixar-pdf]")!.getAttribute("href")).toBe("/api/relatorios/cumprimento-prazos?periodo=7d");
  });

  it("sem Relatórios › Exportar o botão NÃO existe, e o relatório continua todo lá", async () => {
    await montar({ podeExportar: false });
    expect($("[data-baixar-pdf]")).toBeNull();
    expect($$("[data-linha-cumprimento]")).toHaveLength(3);
  });
});
