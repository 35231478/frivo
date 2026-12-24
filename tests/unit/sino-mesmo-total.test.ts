// @vitest-environment happy-dom
/**
 * Um total só (lib/alertas/resumo): o número do sino, a aba Pendências e a soma do que ela lista são o total da tela
 * Pendências, sem os dispensados e sem o lido hoje. O banco e a tela estão em pendencias-pg.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { readFileSync } from "node:fs";
import { permissoesTotais } from "@/lib/permissoes";
import { escopoDoSino } from "@/lib/alertas/sino";
import { PENDENCIAS, type DadosPendencias, type IdPendencia } from "@/lib/alertas/pendencias";
import { AVISOS_DO_NUMERO, type AvisoDoNumero } from "@/lib/alertas/lidos";
import { SO_NO_SINO, semDispensados, soInforma, type IdDispensavel } from "@/lib/alertas/dispensados";
import { NO_FIM_DA_ABA, contaNoTotal, resumoPendencias, textoDoTotal } from "@/lib/alertas/resumo";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
vi.mock("next-auth/react", () => ({ signOut: () => {}, useSession: () => ({ data: null, update: vi.fn() }) }));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), refresh: () => {}, replace: vi.fn(), back: () => {} }),
  usePathname: () => "/x", useSearchParams: () => new URLSearchParams(""),
}));

const ESCOPO = escopoDoSino({ permissoes: permissoesTotais(), role: "ADMIN", restrito: false });
const TODOS = [...Object.keys(PENDENCIAS), ...Object.keys(SO_NO_SINO)] as IdDispensavel[];
/** Todos os alertas de pé, com 700 cada: o campo de cada um é o que o catálogo lê */
function tudoDePe() {
  const d: Record<string, any> = Object.fromEntries(Object.keys(AVISOS_DO_NUMERO).map((c) => [c, 700]));
  const fora: Record<string, any> = {};
  const fonte = readFileSync("lib/alertas/pendencias.ts", "utf8");
  for (const m of fonte.matchAll(/valor: \(d\) =>[^\n]*?d\.(foraDoNumero\?\.)?(\w+)/g)) (m[1] ? fora : d)[m[2]] = 700;
  return { ...d, faturasAuto: { faturas: 700, total: 10 }, foraDoNumero: { ...fora, certificadoBancoDias: -1, certificadoDigitalDias: 5 } } as unknown as DadosPendencias;
}

/** O que /api/alertas responde (a rota faz as mesmas contas) */
const resposta = (dispensados: IdDispensavel[], lidos: AvisoDoNumero[], notificacoes = 0) => {
  const d = tudoDePe(), { foraDoNumero, ...sino } = d, v = semDispensados(sino, foraDoNumero!, dispensados);
  return { ...v.sino, foraDoNumero: v.foraDoNumero, dispensados, lidos, notificacoes, total: resumoPendencias(d, ESCOPO, dispensados, lidos).total };
};

let root: Root | undefined, atual: object = {};
beforeEach(() => { vi.stubGlobal("fetch", vi.fn(async (u: string) => new Response(JSON.stringify(u === "/api/alertas" ? atual : { itens: [], total: 2, favoritas: 0, naoLidas: 2 }), { status: 200 }))); });
afterEach(() => { act(() => root?.unmount()); root = undefined; vi.unstubAllGlobals(); document.body.innerHTML = ""; });
const esperar = () => act(async () => { for (let i = 0; i < 6; i++) await new Promise((r) => setTimeout(r, 0)); });
const $ = (s: string) => document.querySelector<HTMLElement>(s);
const txt = (e: Element | null) => (e?.textContent ?? "").replace(/\s+/g, " ").trim();
const clicar = async (e: HTMLElement | null) => { expect(e).not.toBeNull(); await act(async () => { e!.addEventListener("click", (x) => x.preventDefault(), { once: true }); e!.click(); }); await esperar(); };
async function abrir(r: object) {
  atual = r;
  act(() => root?.unmount()); document.body.innerHTML = "";
  const { Header } = await import("@/components/layout/header");
  const { PermissoesProvider } = await import("@/components/providers/permissoes-provider");
  const permissoes = permissoesTotais();
  const sessao = { user: { id: "u1", name: "Ana", email: "a@x.com", empresaId: "e1", role: "ADMIN", permissoes }, expires: "2099-01-01T00:00:00Z" };
  root = createRoot(document.body.appendChild(document.createElement("div")));
  await act(async () => { root!.render(createElement(PermissoesProvider, { role: "ADMIN", permissoes } as any, createElement(Header, { session: sessao, avatarUrl: null } as any))); });
  await esperar();
  await clicar($("[data-botao-sino]")); await clicar($("[data-aba-sino=pendencias]"));
}
/** Os três números do sino: o do botão, o da aba e a soma do que a aba lista (sem os apagados e sem Outros alertas) */
const tres = () => {
  const itens = [...document.querySelectorAll<HTMLElement>("[data-sino-menu] [data-sino-item=novo]")].filter((e) => !e.closest("[data-sino-outros]"));
  return [txt($("[data-sino-numero]")), /\((.*)\)/.exec(txt($("[data-aba-sino=pendencias]")))?.[1], textoDoTotal(itens.reduce((s, e) => s + Number(txt(e.lastElementChild)), 0))];
};
const iguais = (n: number) => [textoDoTotal(n), textoDoTotal(n), textoDoTotal(n)];

describe("um total só: o número do sino, a aba e a tela Pendências", () => {
  it("com todos os alertas de pé, os três números do sino são o total da tela; o que só informa fica à parte", async () => {
    const r = resumoPendencias(tudoDePe(), ESCOPO, [], []);
    expect(r.areas.flatMap((a) => a.itens)).toHaveLength(TODOS.filter((id) => !soInforma(id)).length - 2); // cada certificado: ou vencido, ou vencendo
    await abrir(resposta([], []));
    expect(tres()).toEqual(iguais(r.total));
    expect(r.outros.map((o) => o.id).sort()).toEqual(["aceitesConfirmados", "boletosPagos", "checklistNaoVaiUsar", "nfPedidos", "nfseAutorizadas", "veiculosManutencao"]);
    expect(document.querySelectorAll("[data-sino-outros] [data-sino-item]")).toHaveLength(r.outros.length);
  });

  it("dispensar qualquer alerta desconta o valor dele, e só ele, do total", () => {
    const d = tudoDePe(), cheio = resumoPendencias(d, ESCOPO, [], []);
    for (const id of TODOS) {
      const valor = cheio.areas.flatMap((a) => a.itens).find((i) => i.id === id)?.valor ?? 0;
      expect(cheio.total - resumoPendencias(d, ESCOPO, [id], []).total, id).toBe(valor);
    }
  });

  it("com dispensados de cada tipo e um lido, os três continuam iguais; o toque desconta dos dois na hora", async () => {
    const dispensados: IdDispensavel[] = ["osAtrasadas", "nfseAutorizadas", "nfseRejeitadas", "contasPagarHoje", "documentosEmpresaVencendo", "certificadoBancoVencido", "chamadosPortal"];
    const r = resumoPendencias(tudoDePe(), ESCOPO, dispensados, ["osSemTecnico"]);
    expect(r.lidosHoje).toBe(700);
    await abrir(resposta(dispensados, ["osSemTecnico"]));
    expect(tres()).toEqual(iguais(r.total));
    const item = (rotulo: string) => [...document.querySelectorAll<HTMLElement>("[data-sino-menu] a")].find((a) => txt(a).startsWith(rotulo)) ?? null;
    expect([item("OS atrasadas"), item("NFS-e emitidas"), item("Contas a pagar vencendo hoje"), item("Solicitações de clientes")]).toEqual([null, null, null, null]);
    await clicar(item("Compras pendentes"));
    await clicar($("[data-botao-sino]")); await clicar($("[data-aba-sino=pendencias]"));
    expect(tres()).toEqual(iguais(r.total - 700));
    // O que só informa nunca esteve no total: o toque só apaga
    await clicar(item("Boletos pagos hoje"));
    await clicar($("[data-botao-sino]")); await clicar($("[data-aba-sino=pendencias]"));
    expect(tres()).toEqual(iguais(r.total - 700));
    expect([contaNoTotal("pedidosPendentes"), contaNoTotal("boletosPagos")]).toEqual([true, false]);
  });

  it("tudo dispensado: sem número; a notificação por ler acende o ponto", async () => {
    await abrir(resposta(TODOS, [], 2));
    expect([$("[data-sino-numero]"), txt($("[data-aba-sino=pendencias]"))]).toEqual([null, "Pendências (0)"]);
    expect($("[data-sino-ponto]")).not.toBeNull();
    expect(txt($("[data-sino-menu]"))).toContain("Nada pendente.");
  });

  it("cada item do catálogo está uma vez no sino: um a um ou no fim da aba", () => {
    const header = readFileSync("components/layout/header.tsx", "utf8");
    const umAUm = [...header.matchAll(/doPainel\("(\w+)"\)/g)].map((m) => m[1] as IdPendencia);
    expect([...umAUm, "chamadosPortal", "documentosVencendo", ...NO_FIM_DA_ABA].sort()).toEqual(Object.keys(PENDENCIAS).sort());
  });
});
