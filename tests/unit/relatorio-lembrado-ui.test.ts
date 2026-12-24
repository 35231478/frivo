// @vitest-environment happy-dom
/**
 * Os relatórios do Financeiro lembram o período e os filtros (components/relatorios/use-relatorio-lembrado), pela mesma
 * regra das listas: por pessoa e empresa, no mesmo dia de Brasília.
 *  - o link do catálogo (o ano de hoje, o lado, o modelo) é a tela limpa: o que a pessoa escolheu volta;
 *  - Recebimentos e Pagamentos dividem a tela e não se misturam;
 *  - o link com filtro vence; o personalizado não lê nem grava; tirar os filtros também fica lembrado.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { permissoesTotais } from "@/lib/permissoes";
import { instanteBR } from "@/lib/fuso";
import { catalogoComLivres, padraoDoRelatorio } from "@/lib/financeiro/relatorios";
import { semOPadrao } from "@/lib/listagem/filtros-lembrados";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
const nav = vi.hoisted(() => ({ replace: vi.fn(), qs: "", caminho: "" }));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), refresh: () => {}, replace: nav.replace, back: () => {} }),
  usePathname: () => nav.caminho, useSearchParams: () => new URLSearchParams(nav.qs),
}));

let root: Root | undefined;
beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(instanteBR(2026, 11, 24, 12));
  nav.replace.mockClear();
  window.localStorage.clear();
});
afterEach(() => { if (root) act(() => root!.unmount()); root = undefined; vi.useRealTimers(); document.body.innerHTML = ""; });

let telas: Record<string, () => null> = {};
async function desenhar(id: string) {
  const { useRelatorioLembrado } = await import("@/components/relatorios/use-relatorio-lembrado");
  const { PermissoesProvider } = await import("@/components/providers/permissoes-provider");
  telas[id] ??= () => { useRelatorioLembrado(id); return null; };
  await act(async () => { root!.render(createElement(PermissoesProvider, { role: "ADMIN", permissoes: permissoesTotais(), usuarioId: "u1", empresaId: "e1" } as any, createElement(telas[id]))); });
}
/** Abre o relatório pelo endereço (a tela monta de novo, como ao vir de outra página) */
async function abrir(id: string, url: string) {
  [nav.caminho, nav.qs = ""] = url.split("?");
  nav.replace.mockClear();
  if (root) act(() => root!.unmount());
  root = createRoot(document.body.appendChild(document.createElement("div")));
  await desenhar(id);
}
/** A pessoa muda um filtro, com a tela aberta */
async function mudar(id: string, qs: string) { nav.qs = qs; await desenhar(id); }
const link = (id: string) => catalogoComLivres(2026).flatMap((g) => g.relatorios).find((r) => r.id === id)!.href;
const R = "/financeiro/relatorios";

describe("o relatório lembra o que a pessoa escolheu", () => {
  it("sair e voltar pelo catálogo devolve o período e a pílula", async () => {
    await abrir("margem", link("margem"));
    await mudar("margem", "de=2026-01-01&ate=2026-06-30&cliente=c1&cliente=c2&pagina=3");
    await abrir("margem", link("margem"));
    expect(nav.replace).toHaveBeenCalledTimes(1);
    expect(nav.replace.mock.calls[0][0]).toBe(`${R}/margem?de=2026-01-01&ate=2026-06-30&cliente=c1&cliente=c2`);
  });

  it("o ano do link é o padrão: 2025 escolhido na Visão de caixa volta, e só o centro de custo volta sem prender o ano", async () => {
    await abrir("visao-de-caixa", link("visao-de-caixa"));
    expect(nav.replace).not.toHaveBeenCalled();
    await mudar("visao-de-caixa", "ano=2025");
    await abrir("visao-de-caixa", link("visao-de-caixa"));
    expect(nav.replace.mock.calls[0][0]).toBe(link("visao-de-caixa").replace("2026", "2025"));
    await mudar("visao-de-caixa", "ano=2026&centro=cc1");
    await abrir("visao-de-caixa", link("visao-de-caixa"));
    expect(nav.replace.mock.calls[0][0]).toContain("centro=cc1");
    expect(nav.replace.mock.calls[0][0]).not.toContain("ano=");
  });

  it("Recebimentos e Pagamentos dividem a tela e guardam cada um o seu", async () => {
    await abrir("baixas", `${R}/baixas?lado=receber`);
    await mudar("baixas", "lado=receber&conta=k1");
    await abrir("baixas-pagar", `${R}/baixas?lado=pagar`);
    expect(nav.replace).not.toHaveBeenCalled();
    await abrir("baixas", `${R}/baixas?lado=receber`);
    expect(nav.replace.mock.calls[0][0]).toBe(`${R}/baixas?conta=k1&lado=receber`);
  });

  it("o link com filtro vence, o personalizado não lê nem grava, e tirar os filtros fica lembrado", async () => {
    await abrir("margem", `${R}/margem?mes=2026-05`);
    expect(nav.replace).not.toHaveBeenCalled();
    await abrir("margem", `${R}/margem?personalizado=p1&mes=2026-01`);
    await abrir("margem", link("margem"));
    expect(nav.replace.mock.calls[0][0]).toBe(`${R}/margem?mes=2026-05`);
    await mudar("margem", "mes=2026-05");
    await mudar("margem", "");
    await abrir("margem", link("margem"));
    expect(nav.replace).not.toHaveBeenCalled();
  });

  it("a tela que já lembra pela lista dela fica de fora", async () => {
    await abrir("custo-pessoal", "/financeiro/custo-pessoal");
    await mudar("custo-pessoal", "mes=2026-03");
    expect(window.localStorage.length).toBe(0);
  });
});

describe("o link do catálogo em partes", () => {
  it("separa o que diz qual relatório é do filtro que já vem", () => {
    expect(padraoDoRelatorio("fluxo-mensal", 2026)).toEqual({ caminho: "/financeiro/fluxo-caixa", fixos: { visao: "mensal" }, chavesFixas: ["visao"], padrao: { ano: "2026" } });
    expect(padraoDoRelatorio("cmv", 2026)?.fixos).toEqual({ modelo: "cmv" });
    expect(padraoDoRelatorio("nao-existe", 2026)).toBeNull();
    expect(semOPadrao("ano=2026&centro=a", { ano: "2026" })).toBe("centro=a");
    expect(semOPadrao("ano=2025", { ano: "2026" })).toBe("ano=2025");
  });
});
