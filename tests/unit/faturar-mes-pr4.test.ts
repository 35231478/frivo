// @vitest-environment happy-dom
/**
 * Faturar o mês (PR4): regras puras do dia de corte e da geração automática, a tela de Configurações e o aviso no sino.
 */
import { describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";
import { createElement } from "react";
import { act } from "react";
import { createRoot } from "react-dom/client";
import {
  avisoDoResumo, competenciaDoAutomatico, competenciaPadrao, DIAS_AVISO_AUTOMATICO, limitarDia,
} from "@/lib/faturamento/faturar-mes";
import { itemPendencia } from "@/lib/alertas/pendencias";

vi.mock("next/navigation", async (original) => ({ ...(await original<typeof import("next/navigation")>()), useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn(), back: vi.fn() }) }));

const RAIZ = path.resolve(__dirname, "../..");
const ler = (rel: string) => readFileSync(path.join(RAIZ, rel), "utf8");
const br = (iso: string) => new Date(`${iso}T12:00:00Z`); // 9h em Brasília

describe("dia de corte e dia de gerar", () => {
  it("os dias vão de 1 a 28; fora disso, o padrão", () => {
    expect([limitarDia(15, 10), limitarDia(0, 10), limitarDia(29, 10), limitarDia("x", 5), limitarDia(null, 5)]).toEqual([15, 10, 10, 5, 5]);
  });
  it("o corte decide o mês que o Faturar o mês abre", () => {
    expect(competenciaPadrao(br("2026-12-12"), 10)).toEqual({ ano: 2026, mes: 12 });
    expect(competenciaPadrao(br("2026-12-12"), 15)).toEqual({ ano: 2026, mes: 11 });
    expect(competenciaPadrao(br("2027-01-03"), 10)).toEqual({ ano: 2026, mes: 12 });
  });
});

describe("a rotina gera sozinha?", () => {
  const ligado = { auto: true, dia: 5, ultima: null };
  it("desligado (o padrão) ou fora do dia: não", () => {
    expect(competenciaDoAutomatico({ ...ligado, auto: false }, br("2026-12-05"))).toBeNull();
    expect(competenciaDoAutomatico(ligado, br("2026-12-04"))).toBeNull();
  });
  it("no dia: o mês que acabou (janeiro fatura dezembro do ano anterior); uma vez por competência", () => {
    expect(competenciaDoAutomatico(ligado, br("2026-12-05"))).toEqual({ ano: 2026, mes: 11 });
    expect(competenciaDoAutomatico(ligado, br("2027-01-05"))).toEqual({ ano: 2026, mes: 12 });
    expect(competenciaDoAutomatico({ ...ligado, ultima: "2026-11" }, br("2026-12-05"))).toBeNull();
  });
  it("o dia é o de Brasília (23h do dia 4 em Brasília ainda é dia 4)", () => {
    expect(competenciaDoAutomatico(ligado, new Date("2026-12-05T02:00:00Z"))).toBeNull();
  });
});

describe("aviso no sino", () => {
  const em = br("2026-12-05");
  const r = { competencia: "2026-11", faturas: 3, total: 1500, fora: 1 };
  it(`só com fatura ou erro, por ${DIAS_AVISO_AUTOMATICO} dias`, () => {
    expect(avisoDoResumo(em, r, br("2026-12-08"))).toEqual(r);
    expect(avisoDoResumo(em, r, br("2026-12-20"))).toBeNull();
    expect(avisoDoResumo(em, { ...r, faturas: 0 }, br("2026-12-06"))).toBeNull();
    expect(avisoDoResumo(em, { ...r, faturas: 0, erro: "x" }, br("2026-12-06"))).not.toBeNull();
  });
  it("a pendência leva às faturas; com erro, ao Faturar o mês", () => {
    expect(itemPendencia("faturasAuto", { faturasAuto: { faturas: 3, total: 1500 } } as any)).toMatchObject({ valor: 3, href: "/financeiro/contas-receber?fatura=1" });
    expect(itemPendencia("faturasAuto", { faturasAuto: { faturas: 0, total: 0, erro: "x" } } as any)).toMatchObject({ valor: 1, href: "/financeiro/faturar" });
    expect(itemPendencia("faturasAuto", {} as any).valor).toBe(0);
  });
  it("aparece no sino, logo depois das OS a faturar", () => {
    const h = ler("components/layout/header.tsx");
    expect(h).toContain('{doPainel("faturasAuto")}');
    expect(h.indexOf('doPainel("faturasAuto")')).toBeGreaterThan(h.indexOf('doPainel("osAFaturar")'));
  });
});

describe("rotina, SQL e Configurações", () => {
  it("a rotina diária roda a geração automática; o SQL só acrescenta colunas", () => {
    expect(ler("app/api/cron/faturar-contratos/route.ts")).toContain("() => rodarFaturarMesAutomatico()");
    const sql = ler("prisma/sql/2027-06-10_configuracao_faturar_mes.sql");
    expect(sql).not.toMatch(/DROP|ALTER COLUMN|UPDATE |DELETE /i);
    expect(sql.match(/^ALTER TABLE "configuracoes" ADD COLUMN IF NOT EXISTS/gm)).toHaveLength(7);
    expect(sql).toContain('"faturar_mes_auto" BOOLEAN NOT NULL DEFAULT false');
    expect(sql).toContain('"faturar_mes_corte" INTEGER NOT NULL DEFAULT 10');
  });

  it("a tela: corte, gerar sozinho (o dia só aparece ligado), a última geração; salvar manda os três", async () => {
    vi.doMock("@/components/ui/avisos", () => ({ toast: vi.fn() }));
    const { FaturarMesConfigClient, textoDaUltima } = await import("@/components/config/faturar-mes-config-client");
    expect(textoDaUltima({ em: "2026-12-05T12:00:00Z", resumo: { competencia: "2026-11", faturas: 3, total: 1500, fora: 1 } }))
      .toMatch(/^05\/12\/2026, novembro de 2026: 3 faturas, R\$\s?1\.500,00; 1 item ficou de fora\.$/);
    expect(textoDaUltima({ em: "2026-12-05T12:00:00Z", resumo: { competencia: "2026-11", faturas: 0, total: 0, fora: 0 } })).toBe("05/12/2026, novembro de 2026: nada a faturar.");
    const chamadas: unknown[] = [];
    vi.stubGlobal("fetch", vi.fn(async (_u: string, o: RequestInit) => { chamadas.push(JSON.parse(String(o.body))); return new Response("{}", { status: 200 }); }));
    const el = document.createElement("div");
    document.body.appendChild(el);
    const raiz = createRoot(el);
    await act(async () => raiz.render(createElement(FaturarMesConfigClient, { inicial: { corte: 10, auto: false, dia: 5 }, ligadoPor: null, ultima: null, podeEditar: true })));
    expect(el.querySelector("[data-dia-gerar]")).toBeNull();
    await act(async () => (el.querySelector('[role="switch"], input[type="checkbox"]') as HTMLElement).click());
    expect(el.querySelector("[data-dia-gerar]")).not.toBeNull();
    await act(async () => (el.querySelector("[data-salvar-faturar-mes]") as HTMLElement).click());
    expect(chamadas).toEqual([{ corte: 10, auto: true, dia: 5, antes: { corte: 10, auto: false, dia: 5 } }]);
    await act(async () => raiz.unmount());
    vi.unstubAllGlobals();
  });

  it("C-2: quem ligou não pode mais — a tela avisa, e depois de Salvar as faturas saem em nome de quem salvou", async () => {
    vi.doMock("@/components/ui/avisos", () => ({ toast: vi.fn() }));
    const { FaturarMesConfigClient } = await import("@/components/config/faturar-mes-config-client");
    vi.stubGlobal("fetch", vi.fn(async () => new Response("{}", { status: 200 })));
    const el = document.createElement("div");
    document.body.appendChild(el);
    const raiz = createRoot(el);
    await act(async () => raiz.render(createElement(FaturarMesConfigClient, {
      inicial: { corte: 10, auto: true, dia: 5 }, ligadoPor: null, responsavelSemAcesso: "Ana", ultima: null, podeEditar: true,
    })));
    expect(el.querySelector("[data-responsavel-sem-acesso]")?.textContent).toBe(
      "Ana não pode mais responder pela geração (inativo ou sem Financeiro › Faturamento de contratos) e as faturas não saem. Salve para elas saírem em seu nome.");
    expect(el.querySelector("[data-ligado-por]")).toBeNull();
    await act(async () => (el.querySelector("[data-salvar-faturar-mes]") as HTMLElement).click());
    expect(el.querySelector("[data-responsavel-sem-acesso]")).toBeNull();
    expect(el.querySelector("[data-ligado-por]")?.textContent).toBe("As faturas saem em seu nome.");
    await act(async () => raiz.unmount());
    vi.unstubAllGlobals();
  });

  it("o cartão nas Configurações (Financeiro › Medições) e a gaveta registrada", () => {
    expect(ler("lib/navegacao/configuracoes.ts")).toMatch(/id: "faturar-mes", href: "\/configuracoes", modulo: "financeiro", acao: "medicoes"/);
    expect(ler("components/config/telas/index.tsx")).toContain('"faturar-mes": () => <TelaFaturarMes />');
  });
});
