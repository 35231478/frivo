// @vitest-environment happy-dom
/**
 * Alertas dispensados (lib/alertas/dispensados): o alerta que não interessa some de Pendências e do sino e não volta até
 * a pessoa pedir. Todo alerta do sino pode ser dispensado; dispensar um não mexe nos outros.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { readFileSync } from "node:fs";
import { PENDENCIAS, itemPendencia, type IdPendencia } from "@/lib/alertas/pendencias";
import { AVISOS_DO_NUMERO, numeroDoSino, totalDoSino } from "@/lib/alertas/lidos";
import { SO_NO_SINO, alertasDoSino, areasSemDispensados, ehDispensavel, lerDispensados, mudarDispensado, outrosAlertas, rotuloDoAlerta, semDispensados, type IdDispensavel } from "@/lib/alertas/dispensados";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
const nav = vi.hoisted(() => ({ refresh: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => nav }));
const avisos = vi.hoisted(() => ({ toast: vi.fn() }));
vi.mock("@/components/ui/avisos", async (o) => ({ ...(await o<object>()), toast: avisos.toast }));

const header = readFileSync("components/layout/header.tsx", "utf8");
const doPainel = [...header.matchAll(/doPainel\("(\w+)"\)/g)].map((m) => m[1] as IdPendencia);
/** A resposta com 2 em cada alerta do número e em cada item que o sino lê do catálogo */
const cheia = () => {
  const d: Record<string, unknown> = Object.fromEntries(Object.keys(AVISOS_DO_NUMERO).map((c) => [c, 2]));
  Object.assign(d, { materiaisAConferir: 2, osAFaturar: 2, faturasAuto: { faturas: 2, total: 10 }, despesasDuplicadas: 2, receitasSemNfse: 2, rotinasComFalha: 2 });
  return { sino: d, fora: { contasPagarVencidas: 2, contasReceberVencidas: 2 } };
};
const valores = (r: { sino: object; foraDoNumero: object }) => Object.fromEntries(doPainel.map((id) => [id, itemPendencia(id, { ...r.sino, foraDoNumero: r.foraDoNumero } as never).valor]));

describe("Alertas dispensados: a regra", () => {
  it("todo alerta do sino pode ser dispensado, com o rótulo que o sino mostra", () => {
    expect(doPainel.length).toBeGreaterThan(20);
    for (const id of doPainel) expect(ehDispensavel(id), id).toBe(true);
    for (const id of Object.keys(AVISOS_DO_NUMERO)) expect(ehDispensavel(id === "atendimentosAtraso" ? "osAtrasadas" : id), id).toBe(true);
    for (const [id, a] of Object.entries(SO_NO_SINO)) {
      if (id !== "pedidosAtrasados") expect(header, id).toContain(`label="${a.rotulo}"`); // o do sino diz os dias da empresa
      expect(PENDENCIAS, id).not.toHaveProperty(id);
    }
  });

  it("dispensar um alerta zera só ele no sino", () => {
    const { sino, fora } = cheia();
    const antes = valores(semDispensados(sino, fora, []));
    expect(Object.values(antes).every((v) => v > 0)).toBe(true);
    for (const id of doPainel) {
      const depois = valores(semDispensados(sino, fora, [id]));
      expect(depois[id], id).toBe(0);
      expect({ ...depois, [id]: antes[id] }, id).toEqual(antes);
    }
    // No número: cada alerta tira exatamente o que ele somava
    for (const id of Object.keys(SO_NO_SINO) as IdDispensavel[]) {
      const v = semDispensados(sino, fora, [id]).sino;
      expect(totalDoSino(sino) - totalDoSino(v), id).toBe(2);
      expect(numeroDoSino(v, {}, "2026-12-24"), id).toBe(totalDoSino(v));
    }
    expect(sino.nfseAutorizadas).toBe(2); // a contagem de origem não muda
  });

  it("registro novo não traz de volta; só Mostrar de novo", () => {
    const { sino, fora } = cheia();
    expect(semDispensados({ ...sino, nfseAutorizadas: 99, nfseAutorizadaMedicaoId: "outra" }, fora, ["nfseAutorizadas"]).sino.nfseAutorizadas).toBe(0);
    const d = mudarDispensado(mudarDispensado([], "nfseAutorizadas", true), "nfseAutorizadas", true);
    expect(d).toEqual(["nfseAutorizadas"]);
    expect(mudarDispensado(d, "nfseAutorizadas", false)).toEqual([]);
  });

  it("guardado malformado não esconde nada", () => {
    for (const v of [null, "x", {}, { nfseAutorizadas: 1 }]) expect(lerDispensados(v)).toEqual([]);
    expect(lerDispensados(["nfseAutorizadas", "nfseAutorizadas", "naoExiste", "toString", 3, "osAtrasadas"])).toEqual(["nfseAutorizadas", "osAtrasadas"]);
  });

  it("Pendências: o item sai, a área vazia também; Outros alertas traz o que só o sino mostra", () => {
    const item = (id: IdPendencia) => itemPendencia(id, { osSemTecnico: 3, atendimentosAtraso: 2, estoqueNegativoCampo: 1 } as never);
    const areas = [
      { area: "operacao" as const, rotulo: "Operação", itens: [item("osSemTecnico"), item("osAtrasadas")] },
      { area: "estoque" as const, rotulo: "Estoque", itens: [item("estoqueNegativoCampo")] },
    ];
    expect(areasSemDispensados(areas, ["osAtrasadas", "estoqueNegativoCampo"]).map((a) => [a.area, a.itens.map((i) => i.id)])).toEqual([["operacao", ["osSemTecnico"]]]);
    const d = { nfseAutorizadas: 5, aceitesConfirmados: 1, aceiteConfirmadoOsId: "os9", osSemTecnico: 3, boletosPagos: 0 };
    expect(outrosAlertas(d, []).map((a) => [a.id, a.valor, a.href])).toEqual([
      ["aceitesConfirmados", 1, "/ordens/os9"], ["nfseAutorizadas", 5, "/financeiro/notas-fiscais?situacao=emitidas&periodo=todos"]]);
    expect(outrosAlertas(d, ["nfseAutorizadas"]).map((a) => a.id)).toEqual(["aceitesConfirmados"]);
    // Mais de uma OS: a lista com as mesmas OS do número, o endereço que o sino abre, e não só a mais nova delas
    // (os três que pedem ação ficam na área deles; o confirmado, que só informa, em Outros alertas)
    const varias = { avaliacoesBaixas: 2, avaliacaoBaixaOsId: "a", aceitesRessalva: 3, aceiteRessalvaOsId: "b", aceitesConfirmados: 53, aceiteConfirmadoOsId: "c", pedidosAtrasados: 4, pedidoAtrasadoOsId: "d" };
    expect(alertasDoSino(varias, []).map((a) => [a.id, a.href])).toEqual([
      ["avaliacoesBaixas", "/ordens?aviso=nota-baixa&periodo=todos"], ["aceitesRessalva", "/ordens?aviso=ressalva&periodo=todos"],
      ["aceitesConfirmados", "/ordens?aviso=confirmado&periodo=todos"], ["pedidosAtrasados", "/ordens?aviso=pedido-parado&periodo=todos&sort=criadoEm&dir=asc"]]);
    expect(rotuloDoAlerta("osAtrasadas")).toBe("OS atrasadas");
    expect(rotuloDoAlerta("nfseAutorizadas")).toBe("NFS-e emitidas");
  });
});

describe("Alertas dispensados: o botão", () => {
  let raiz: Root, caixa: HTMLElement, ok = true;
  const chamadas: unknown[] = [];
  beforeEach(() => {
    ok = true; chamadas.length = 0; nav.refresh.mockClear(); avisos.toast.mockClear();
    vi.stubGlobal("fetch", vi.fn(async (_u: string, i: RequestInit) => { chamadas.push(JSON.parse(String(i.body))); return new Response("{}", { status: ok ? 200 : 500 }); }));
    caixa = document.body.appendChild(document.createElement("div")); raiz = createRoot(caixa);
  });
  afterEach(() => { act(() => raiz.unmount()); caixa.remove(); vi.unstubAllGlobals(); });
  const tocar = async (dispensado = false) => {
    const { DispensarAlerta } = await import("@/components/alertas/dispensar-alerta");
    act(() => raiz.render(createElement(DispensarAlerta, { id: "osAtrasadas", rotulo: "OS atrasadas", dispensado })));
    const b = caixa.querySelector("button")!;
    await act(async () => { b.click(); await new Promise((r) => setTimeout(r, 0)); });
    return b;
  };

  it("Dispensar grava, relê a tela e o sino, e o aviso tem Desfazer", async () => {
    const sino = vi.fn(); window.addEventListener("frivo:sino", sino);
    expect((await tocar()).getAttribute("aria-label")).toBe("Dispensar: OS atrasadas");
    window.removeEventListener("frivo:sino", sino);
    expect(chamadas).toEqual([{ id: "osAtrasadas", dispensar: true }]);
    expect(nav.refresh).toHaveBeenCalledTimes(1);
    expect(sino).toHaveBeenCalledTimes(1);
    const [msg, , acao] = avisos.toast.mock.calls[0];
    expect([msg, acao.rotulo]).toEqual(["Alerta dispensado. Fica em Dispensados, no fim da tela.", "Desfazer"]);
    await act(async () => { acao.onClick(); await new Promise((r) => setTimeout(r, 0)); });
    expect(chamadas[1]).toEqual({ id: "osAtrasadas", dispensar: false });
  });

  it("Mostrar de novo devolve; na falha, diz o erro e a tela não muda", async () => {
    await tocar(true);
    expect(chamadas).toEqual([{ id: "osAtrasadas", dispensar: false }]);
    ok = false; nav.refresh.mockClear();
    await tocar();
    expect(nav.refresh).not.toHaveBeenCalled();
    expect(avisos.toast).toHaveBeenLastCalledWith("Não foi possível salvar. Tente de novo.", "erro");
  });
});
