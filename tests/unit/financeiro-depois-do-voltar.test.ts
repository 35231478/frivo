// @vitest-environment happy-dom
/**
 * Varredura 16/12: depois de "Informar recebimento/pagamento", a lista de Contas a receber/pagar ficava parada até
 * recarregar. Fechar o painel faz history.back(); o popstate restaurava a página de antes e descartava o
 * router.refresh() do mesmo clique. Agora a atualização espera o popstate.
 */
import { describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import { depoisDoVoltar, marcarVoltando } from "@/components/financeiro/detalhe/depois-do-voltar";

describe("depoisDoVoltar", () => {
  it("sem volta em curso, roda na hora", () => {
    const fn = vi.fn();
    depoisDoVoltar(fn);
    expect(fn).toHaveBeenCalledTimes(1);
  });

  it("com volta em curso, espera o popstate e roda uma vez só", () => {
    vi.useFakeTimers();
    const fn = vi.fn();
    marcarVoltando();
    depoisDoVoltar(fn);
    expect(fn).not.toHaveBeenCalled();
    window.dispatchEvent(new PopStateEvent("popstate"));
    expect(fn).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(2000);
    expect(fn).toHaveBeenCalledTimes(1);
    vi.useRealTimers();
  });

  it("se o popstate não vier, roda mesmo assim", () => {
    vi.useFakeTimers();
    const fn = vi.fn();
    marcarVoltando();
    depoisDoVoltar(fn);
    vi.advanceTimersByTime(1600);
    expect(fn).toHaveBeenCalledTimes(1);
    vi.useRealTimers();
  });

  it("o painel marca a volta, e receber, pagar, extrato e competência atualizam depois dela", () => {
    const ler = (arq: string) => readFileSync(arq, "utf8");
    expect(ler("components/financeiro/detalhe/use-detalhe-na-url.ts").match(/marcarVoltando\(\); h\.back\(\)/g)).toHaveLength(2);
    for (const arq of ["components/financeiro/conta-receber-acoes.tsx", "components/financeiro/conta-pagar-acoes.tsx"]) {
      expect(ler(arq), arq).not.toMatch(/ctlPainel\.fechar\(\);\s*router\.refresh\(\)/);
      expect(ler(arq), arq).toMatch(/depoisDoVoltar\(\(\) => router\.refresh\(\)\)/);
    }
    for (const arq of ["components/financeiro/extrato-view.tsx", "components/financeiro/competencia-view.tsx"]) {
      expect(ler(arq), arq).not.toContain("onAlterada={() => router.refresh()}");
    }
  });
});
