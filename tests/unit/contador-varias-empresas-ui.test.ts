// @vitest-environment happy-dom
/**
 * O contador que atende várias empresas (varredura "quem entra de fora", 24/12): o arquivo do mês leva a empresa no nome,
 * o LEIA-ME diz se o mês está fechado, e a tela aberta acompanha o fechar e o reabrir feitos no escritório.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, createElement as h } from "react";
import { createRoot, type Root } from "react-dom/client";
import { linhaDaSituacao, nomeDoZip } from "@/lib/contador/pacote";
import type { SituacaoDoMes } from "@/lib/financeiro/mes-fechado";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn(), push: vi.fn(), replace: vi.fn() }), usePathname: () => "/financeiro/fechamento", useSearchParams: () => new URLSearchParams() }));

const FECHADO: SituacaoDoMes = { mes: "2026-11", fechado: true, historico: [{ acao: "FECHAR", em: "2026-12-05T13:00:00.000Z", quem: "Helena" }] };
const REABERTO: SituacaoDoMes = { mes: "2026-11", fechado: false, historico: [{ acao: "REABRIR", em: "2026-12-10T13:00:00.000Z", quem: "Helena", motivo: "Nota esquecida" }, ...FECHADO.historico] };

describe("o arquivo do mês", () => {
  it("leva a empresa no nome: três empresas, três arquivos diferentes", () => {
    expect(["Polar Climatização", "Gelo Sul", "Vento Norte & Cia."].map((e) => nomeDoZip("2026-11", e))).toEqual([
      "pacote-contador-polar-climatizacao-2026-11.zip", "pacote-contador-gelo-sul-2026-11.zip", "pacote-contador-vento-norte-cia-2026-11.zip",
    ]);
  });
  it("diz a situação do mês: fechado, reaberto, aberto, em andamento e fechado pelo próprio envio", () => {
    const o = { mesDeHoje: "2026-12" };
    expect(linhaDaSituacao(FECHADO, o)).toBe("Situação: mês fechado em 05/12/2026 às 10:00.");
    expect(linhaDaSituacao(REABERTO, o)).toBe("Situação: mês reaberto em 10/12/2026 às 10:00, os números ainda podem mudar.");
    expect(linhaDaSituacao({ mes: "2026-11", fechado: false, historico: [] }, o)).toBe("Situação: mês aberto, os números ainda podem mudar.");
    expect(linhaDaSituacao({ mes: "2026-12", fechado: false, historico: [] }, { ...o, enviando: true })).toBe("Situação: mês em andamento, os números ainda mudam.");
    expect(linhaDaSituacao(REABERTO, { ...o, enviando: true })).toBe("Situação: mês fechado por este envio.");
  });
});

describe("Fechamento do mês com a tela aberta", () => {
  let root: Root, caixa: HTMLDivElement, situacao: SituacaoDoMes, falha: boolean;
  const pedidos: string[] = [], baixados: string[] = [];
  const esperar = () => act(async () => { for (let i = 0; i < 6; i++) await new Promise((r) => setTimeout(r, 0)); });
  const $ = (s: string) => document.querySelector(s) as HTMLElement | null;
  const estado = () => $("[data-situacao-mes]")?.getAttribute("data-situacao-mes");
  beforeEach(async () => {
    situacao = FECHADO; falha = false; pedidos.length = 0; baixados.length = 0;
    vi.stubGlobal("fetch", vi.fn(async (url: string) => {
      pedidos.push(url);
      if (falha) throw new TypeError("Failed to fetch");
      if (url.includes("/pacote/baixar")) return new Response("zip", { headers: { "content-disposition": "attachment; filename=\"pacote-contador-gelo-sul-2026-11.zip\"; filename*=UTF-8''x" } });
      return new Response(JSON.stringify({ mes: "2026-11", avisos: [], situacao }), { headers: { "Content-Type": "application/json" } });
    }));
    URL.createObjectURL = () => "blob:x"; URL.revokeObjectURL = () => {};
    vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(function (this: HTMLAnchorElement) { baixados.push(this.download); });
    const { FechamentoMes } = await import("@/components/contador/fechamento-mes");
    caixa = document.createElement("div"); document.body.appendChild(caixa); root = createRoot(caixa);
    await act(async () => { root.render(h(FechamentoMes, { meses: [{ valor: "2026-11", rotulo: "Novembro de 2026" }], padrao: "2026-11", inicial: { mes: "2026-11", avisos: [], situacao: FECHADO, depois: [] }, podeFechar: false, mesDeHoje: "2026-12" })); });
    await esperar();
  });
  afterEach(() => { act(() => root.unmount()); caixa.remove(); vi.unstubAllGlobals(); vi.restoreAllMocks(); });

  it("a DRE abre no mês do fechamento, não no mês de hoje", () => {
    expect($("[data-ver-dre]")?.getAttribute("href")).toBe("/financeiro/relatorios/dre?mes=2026-11");
  });
  it("abre sem consultar de novo o que já veio do servidor", () => { expect([estado(), pedidos]).toEqual(["fechado", []]); });
  it("voltar para a aba relê a situação", async () => {
    situacao = REABERTO;
    await act(async () => { document.dispatchEvent(new Event("visibilitychange")); }); await esperar();
    expect(estado()).toBe("aberto");
    expect($("[data-fechamento-historico]")?.textContent).toContain("Nota esquecida");
  });
  it("baixar relê a situação e usa o nome que o servidor deu", async () => {
    situacao = REABERTO;
    await act(async () => { $("[data-baixar-fechamento]")!.click(); }); await esperar();
    expect(baixados).toEqual(["pacote-contador-gelo-sul-2026-11.zip"]);
    expect(estado()).toBe("aberto");
  });
  it("reler sem internet mantém o que estava na tela", async () => {
    falha = true;
    await act(async () => { document.dispatchEvent(new Event("visibilitychange")); }); await esperar();
    expect(estado()).toBe("fechado");
    expect($("[data-conferencia-erro]")).toBeNull();
    expect($("[data-conferencia-ok]")).not.toBeNull();
  });
});

it("a faixa do contador diz a empresa no celular", async () => {
  const { renderToStaticMarkup } = await import("react-dom/server");
  const { AvisoSomenteLeitura } = await import("@/components/acesso/aviso-somente-leitura");
  expect(renderToStaticMarkup(h(AvisoSomenteLeitura, { empresa: "Gelo Sul" }))).toMatch(/lg:hidden[^>]*>Gelo Sul</);
  expect(renderToStaticMarkup(h(AvisoSomenteLeitura, {}))).not.toContain("<strong");
});
