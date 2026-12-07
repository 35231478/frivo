// @vitest-environment happy-dom
/**
 * SEGUNDA RODADA, ITEM 9: PAINEL INTERNO DE MÉTRICAS DO APP.
 *  - as contas (lib/metricas-app/painel): toques por equipamento, minutos de celular por OS, % de OS com materiais, % com
 *    acompanhante e aceite, % de fotos classificadas sem correção, mediana do fim do serviço à conclusão; a base é a
 *    mesma para todas; sem base, "Sem medição" (nunca zero); por técnico, o responsável;
 *  - o envio do app (lib/metricas-app/uso): o formato aceito, os limites e a linha gravada;
 *  - a chave "Medir o uso do app" (padrão ligada) no ConfigApp, na tela e na API;
 *  - o painel na tela (cartões, partes do aceite, período, tabela e cartões do celular).
 */
process.env.TZ = "America/Sao_Paulo";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, createElement, type ReactElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import fs from "node:fs";
import path from "node:path";
import {
  calcularMetricas, mediana, metricasPorTecnico, periodoDias, textoMinutos, textoNumero, textoPct, SEM_MEDICAO, METRICAS,
  type AtividadeBase, type MedicaoBase,
} from "@/lib/metricas-app/painel";
import { envioMedicoesSchema, linhaDaMedicao, medicaoSchema, MEDICOES_POR_ENVIO, ROTA_MEDICOES } from "@/lib/metricas-app/uso";
import { CONFIG_APP_PADRAO, configAppParaPayload, normalizarConfigApp } from "@/lib/tecnico/config-app";
import type { PainelMetricasApp } from "@/lib/metricas-app/painel-server";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
vi.mock("@/lib/prisma", () => ({ prisma: {} }));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn(), replace: vi.fn(), back: vi.fn() }),
  usePathname: () => "/equipes/app-colaborador/metricas", useSearchParams: () => new URLSearchParams(),
}));

const RAIZ = path.resolve(__dirname, "../..");
const T0 = new Date("2026-12-07T13:00:00.000Z");
const min = (n: number) => new Date(T0.getTime() + n * 60_000);

let root: Root | null = null;
let caixa: HTMLDivElement;
beforeEach(() => { vi.stubGlobal("fetch", vi.fn(async () => new Response("{}", { status: 200 }))); });
afterEach(() => { if (root) act(() => root!.unmount()); root = null; caixa?.remove(); vi.unstubAllGlobals(); document.body.innerHTML = ""; });
async function montar(el: ReactElement) {
  caixa = document.createElement("div"); document.body.appendChild(caixa); root = createRoot(caixa);
  await act(async () => { root!.render(el); });
  await act(async () => { await Promise.resolve(); });
}
const $ = <T extends Element = HTMLElement>(sel: string) => document.querySelector(sel) as T | null;
const txt = (el: Element | null) => (el?.textContent ?? "").replace(/\s+/g, " ").trim();

const at = (id: string, os: string, tecnicoId: string | null, extra: Partial<AtividadeBase> = {}): AtividadeBase =>
  ({ id, ordemServicoId: os, tecnicoId, acompanhante: false, materiais: false, ...extra });
const med = (atividadeId: string, tipo: string, extra: Partial<MedicaoBase> = {}): MedicaoBase => ({
  atividadeId, tipo, equipamentoId: null, toques: null, segundos: null, fotos: null, fotosCorrigidas: null,
  fimServicoEm: null, concluidoEm: null, registradoEm: T0, ...extra,
});

// Três OS, quatro atividades concluídas: a OS o1 com duas atividades (a mesma OS conta uma vez)
const ATIVIDADES = [
  at("a1", "o1", "t1", { materiais: true, acompanhante: true }),
  at("a2", "o1", "t1"),
  at("a3", "o2", "t2", { acompanhante: true }),
  at("a4", "o3", "t2"),
];
const MEDICOES = [
  med("a1", "TOQUES", { equipamentoId: "e1", toques: 10 }),
  med("a1", "TOQUES", { equipamentoId: "e1", toques: 6 }),   // o mesmo equipamento: soma
  med("a2", "TOQUES", { equipamentoId: "e2", toques: 8 }),
  med("a3", "TOQUES", { equipamentoId: null, toques: 50 }),  // fora de um equipamento: não entra na média por equipamento
  med("a1", "TELA", { segundos: 600 }),
  med("a2", "TELA", { segundos: 300 }),                      // mesma OS: 15 min em o1
  med("a3", "TELA", { segundos: 900 }),                      // 15 min em o2
  med("a3", "FOTOS", { fotos: 8, fotosCorrigidas: 2 }),
  med("a4", "FOTOS", { fotos: 2, fotosCorrigidas: 0 }),
  med("a1", "CONCLUSAO", { fimServicoEm: min(0), concluidoEm: min(4), registradoEm: min(4) }),
  med("a1", "CONCLUSAO", { fimServicoEm: min(0), concluidoEm: min(2), registradoEm: min(1) }), // a mais antiga não vale
  med("a3", "CONCLUSAO", { fimServicoEm: min(0), concluidoEm: min(10), registradoEm: min(10) }),
  med("a4", "CONCLUSAO", { fimServicoEm: min(0), concluidoEm: min(180), registradoEm: min(180) }), // esquecida: mediana segura
  med("fora", "TOQUES", { equipamentoId: "e9", toques: 999 }),  // atividade fora da base: não conta
];
const ACEITES = new Set(["o1", "o3"]);

describe("as contas (lib/metricas-app/painel)", () => {
  const m = calcularMetricas(ATIVIDADES, MEDICOES, ACEITES);
  it("toques por equipamento: a soma dos toques nas telas de equipamento ÷ os equipamentos com medição", () => {
    expect(m.toquesPorEquipamento).toEqual({ valor: 12, base: 2 }); // (16 + 8) / 2
  });
  it("minutos de celular por OS: o tempo de tela somado ÷ as OS com medição (a OS com duas atividades conta uma vez)", () => {
    expect(m.minutosPorOs).toEqual({ valor: 15, base: 2 });
  });
  it("% de OS com materiais: as OS com material lançado ÷ as OS do período", () => {
    expect(m.osComMateriais.base).toBe(3);
    expect(m.osComMateriais.valor).toBeCloseTo(1 / 3);
  });
  it("% com acompanhante e aceite: só as OS com os dois; as partes também saem", () => {
    expect(m.acompanhanteEAceite.valor).toBeCloseTo(1 / 3);   // só o1 tem os dois
    expect(m.acompanhanteEAceite.acompanhante).toBeCloseTo(2 / 3);
    expect(m.acompanhanteEAceite.aceite).toBeCloseTo(2 / 3);
  });
  it("% de fotos sem correção: as que ficaram no equipamento sugerido ÷ as fotos com sugestão", () => {
    expect(m.fotosSemCorrecao).toEqual({ valor: 0.8, base: 10 });
  });
  it("do fim do serviço à conclusão: a mediana, com a última medição de cada atividade", () => {
    expect(m.fimAteConclusaoMin).toEqual({ valor: 10, base: 3 }); // 4, 10, 180
    expect(mediana([])).toBeNull();
    expect(mediana([3, 1, 4, 2])).toBe(2.5);
  });
  it("sem base, sem número (nunca zero)", () => {
    const vazio = calcularMetricas([], [], new Set());
    expect(Object.values(vazio).map((i) => i.valor)).toEqual([null, null, null, null, null, null]);
    const semMedicao = calcularMetricas([at("x", "ox", "t1", { materiais: true })], [], new Set());
    expect(semMedicao.osComMateriais.valor).toBe(1);
    expect(semMedicao.toquesPorEquipamento.valor).toBeNull();
    expect(semMedicao.fimAteConclusaoMin.valor).toBeNull();
  });
  it("por técnico: o responsável da atividade, em ordem do nome; sem técnico fica fora", () => {
    const linhas = metricasPorTecnico([...ATIVIDADES, at("a5", "o5", null)], MEDICOES, ACEITES, new Map([["t1", "Rui"], ["t2", "Ana"]]));
    expect(linhas.map((l) => [l.nome, l.os])).toEqual([["Ana", 2], ["Rui", 1]]);
    expect(linhas[1].metricas.toquesPorEquipamento.valor).toBe(12);
    expect(linhas[0].metricas.fotosSemCorrecao.valor).toBe(0.8);
  });
  it("textos: um jeito só; período só 7, 30 ou 90 dias (padrão 30)", () => {
    expect(textoPct(0.666)).toBe("67%");
    expect(textoNumero(12.25)).toBe("12,3");
    expect(textoMinutos(72)).toBe("1h12");
    expect(textoMinutos(0.4)).toBe("menos de 1 min");
    expect([textoPct(null), textoNumero(null), textoMinutos(null)]).toEqual([SEM_MEDICAO, SEM_MEDICAO, SEM_MEDICAO]);
    expect([periodoDias("7"), periodoDias("90"), periodoDias("15"), periodoDias(undefined)]).toEqual([7, 90, 30, 30]);
  });
});

describe("o envio do app (lib/metricas-app/uso)", () => {
  const em = "2026-12-07T10:00:00-03:00";
  it("aceita os quatro tipos e grava cada um na sua coluna", () => {
    const ok = envioMedicoesSchema.safeParse({ medicoes: [
      { id: "med-00000001", tipo: "TOQUES", atividadeId: "a1", em, equipamentoId: "e1", toques: 12 },
      { id: "med-00000002", tipo: "TELA", atividadeId: "a1", em, segundos: 300 },
      { id: "med-00000003", tipo: "FOTOS", atividadeId: "a1", em, fotos: 5, corrigidas: 1 },
      { id: "med-00000004", tipo: "CONCLUSAO", atividadeId: "a1", em, fimServicoEm: "2026-12-07T09:50:00-03:00", concluidoEm: em },
    ] });
    expect(ok.success).toBe(true);
    const dono = { empresaId: "emp", usuarioId: "u1", ordemServicoId: "os1" };
    const [toques, tela, fotos, conclusao] = ok.data!.medicoes.map((m) => linhaDaMedicao(m, dono));
    expect(toques).toMatchObject({ tipo: "TOQUES", clientId: "med-00000001", equipamentoId: "e1", toques: 12, segundos: null, empresaId: "emp", usuarioId: "u1", ordemServicoId: "os1" });
    expect(tela).toMatchObject({ tipo: "TELA", segundos: 300, toques: null, equipamentoId: null });
    expect(fotos).toMatchObject({ tipo: "FOTOS", fotos: 5, fotosCorrigidas: 1 });
    expect(conclusao.concluidoEm!.getTime() - conclusao.fimServicoEm!.getTime()).toBe(10 * 60_000);
    expect(conclusao.registradoEm.toISOString()).toBe("2026-12-07T13:00:00.000Z");
  });
  it("recusa o que não faz sentido: campo a mais, mais corrigidas que fotos, conclusão antes do fim, números fora do limite, lote grande", () => {
    const base = { id: "med-00000001", atividadeId: "a1", em };
    expect(medicaoSchema.safeParse({ ...base, tipo: "TELA", segundos: 10, extra: 1 }).success).toBe(false);
    expect(medicaoSchema.safeParse({ ...base, tipo: "FOTOS", fotos: 2, corrigidas: 3 }).success).toBe(false);
    expect(medicaoSchema.safeParse({ ...base, tipo: "CONCLUSAO", fimServicoEm: em, concluidoEm: "2026-12-07T09:00:00-03:00" }).success).toBe(false);
    expect(medicaoSchema.safeParse({ ...base, tipo: "TELA", segundos: 0 }).success).toBe(false);
    expect(medicaoSchema.safeParse({ ...base, tipo: "TOQUES", equipamentoId: null, toques: 1.5 }).success).toBe(false);
    expect(medicaoSchema.safeParse({ ...base, id: "curto", tipo: "TELA", segundos: 10 }).success).toBe(false);
    const muitas = Array.from({ length: MEDICOES_POR_ENVIO + 1 }, (_, i) => ({ ...base, id: `med-${String(i).padStart(8, "0")}`, tipo: "TELA", segundos: 1 }));
    expect(envioMedicoesSchema.safeParse({ medicoes: muitas }).success).toBe(false);
    expect(envioMedicoesSchema.safeParse({ medicoes: [] }).success).toBe(false);
  });
  it("a rota é a do app (o módulo App do colaborador vale para ela) e fora da fila de gravações", () => {
    expect(ROTA_MEDICOES).toBe("/api/tecnico/metricas");
    const rota = fs.readFileSync(path.join(RAIZ, "app/api/tecnico/metricas/route.ts"), "utf8");
    expect(rota).toContain(`exigirModuloNaApi(user.empresaId, "app-tecnico")`);
    expect(fs.readFileSync(path.join(RAIZ, "lib/tecnico/sync.ts"), "utf8")).not.toContain("metricas-app");
  });
});

describe("a chave \"Medir o uso do app\"", () => {
  it("padrão de fábrica ligado; vai e volta pelo ConfigApp; a API aceita", () => {
    expect(CONFIG_APP_PADRAO.medirUso).toBe(true);
    expect(normalizarConfigApp(null).medirUso).toBe(true);
    expect(normalizarConfigApp({}).medirUso).toBe(true);
    expect(normalizarConfigApp({ appMedirUso: false }).medirUso).toBe(false);
    expect(configAppParaPayload({ ...CONFIG_APP_PADRAO, medirUso: false }).appMedirUso).toBe(false);
    expect(fs.readFileSync(path.join(RAIZ, "app/api/configuracoes/route.ts"), "utf8")).toContain("appMedirUso: z.boolean().optional(),");
  });
  it("na tela do App do colaborador: ligada, com o link do painel e a explicação no (i); desligar some o link e salva", async () => {
    const { AppColaboradorClient } = await import("@/components/equipes/app-colaborador-client");
    const fetchFalso = vi.fn(async () => new Response("{}", { status: 200 }));
    vi.stubGlobal("fetch", fetchFalso);
    await montar(createElement(AppColaboradorClient, { inicial: CONFIG_APP_PADRAO }));
    const secao = $("[data-secao-metricas-app]")!;
    expect(txt(secao)).toContain("Medir o uso do app");
    expect($<HTMLAnchorElement>("[data-link-metricas-app]")!.getAttribute("href")).toBe("/equipes/app-colaborador/metricas");
    const chave = secao.querySelector<HTMLElement>("[role='switch']")!;
    expect(chave.getAttribute("aria-checked")).toBe("true");
    await act(async () => { chave.click(); });
    expect($("[data-link-metricas-app]")).toBeNull();
    await act(async () => { $("[data-salvar]")!.click(); });
    await act(async () => { await Promise.resolve(); });
    const corpo = JSON.parse(String((fetchFalso.mock.calls[0] as unknown as [string, RequestInit])[1].body));
    expect(corpo.appMedirUso).toBe(false);
  });
  it("com o App do colaborador desligado (Módulos), a seção não aparece", async () => {
    const { AppColaboradorClient } = await import("@/components/equipes/app-colaborador-client");
    await montar(createElement(AppColaboradorClient, { inicial: CONFIG_APP_PADRAO, appLigado: false }));
    expect($("[data-secao-metricas-app]")).toBeNull();
  });
  it("a página do painel volta ao App do colaborador com a medição ou o módulo desligado, e exige quem configura", () => {
    const pagina = fs.readFileSync(path.join(RAIZ, "app/(dashboard)/equipes/app-colaborador/metricas/page.tsx"), "utf8");
    expect(pagina).toContain(`pode(u.permissoes, "configuracoes", "gerenciar", u.role)`);
    expect(pagina).toContain(`if (!appLigado || !medindo) redirect("/equipes/app-colaborador")`);
  });
});

describe("o painel na tela", () => {
  const total = calcularMetricas(ATIVIDADES, MEDICOES, ACEITES);
  const painel: PainelMetricasApp = {
    dias: 30, total, tecnicos: metricasPorTecnico(ATIVIDADES, MEDICOES, ACEITES, new Map([["t1", "Rui"], ["t2", "Ana"]])),
  };
  it("os seis cartões com o número e a base; o aceite com as partes; o (i) de cada um", async () => {
    const { MetricasApp } = await import("@/components/equipes/metricas-app");
    await montar(createElement(MetricasApp, { painel }));
    const cartao = (k: string) => txt($(`[data-metrica='${k}'] [data-valor]`));
    const base = (k: string) => txt($(`[data-metrica='${k}'] [data-base]`));
    expect(cartao("toquesPorEquipamento")).toBe("12");
    expect(base("toquesPorEquipamento")).toBe("em 2 equipamentos");
    expect(cartao("minutosPorOs")).toBe("15 min");
    expect(cartao("osComMateriais")).toBe("33%");
    expect(base("osComMateriais")).toBe("em 3 OS");
    expect(cartao("acompanhanteEAceite")).toBe("33%");
    expect(base("acompanhanteEAceite")).toBe("em 3 OS · acompanhante 67%, aceite 67%");
    expect(cartao("fotosSemCorrecao")).toBe("80%");
    expect(base("fotosSemCorrecao")).toBe("em 10 fotos");
    expect(cartao("fimAteConclusaoMin")).toBe("10 min");
    expect(base("fimAteConclusaoMin")).toBe("em 3 atividades");
    for (const k of Object.keys(METRICAS)) expect($(`[data-metrica='${k}'] button[aria-label]`)).not.toBeNull();
  });
  it("o período marcado; a tabela por técnico e os cartões do celular com os mesmos números", async () => {
    const { MetricasApp } = await import("@/components/equipes/metricas-app");
    await montar(createElement(MetricasApp, { painel }));
    expect($("[data-periodo-dias='30']")!.getAttribute("aria-current")).toBe("page");
    expect($("[data-periodo-dias='7']")!.getAttribute("href")).toBe("?dias=7");
    const linhas = [...document.querySelectorAll("[data-tecnico]")].map((l) => txt(l.querySelector("td")));
    expect(linhas).toEqual(["Ana", "Rui"]);
    expect(txt($("[data-tecnico='t1'] [data-celula='toquesPorEquipamento']"))).toBe("12");
    expect(txt($("[data-tecnico='t1'] [data-celula='fotosSemCorrecao']"))).toBe(SEM_MEDICAO);
    expect(txt($("[data-tecnico-celular='t2']"))).toContain("Fotos classificadas sem correção80%");
  });
  it("sem atividades no período: a frase, sem tabela; cartões com \"Sem medição\"", async () => {
    const { MetricasApp } = await import("@/components/equipes/metricas-app");
    await montar(createElement(MetricasApp, { painel: { dias: 7, total: calcularMetricas([], [], new Set()), tecnicos: [] } }));
    expect(txt($("[data-sem-atividades]"))).toBe("Nenhuma atividade concluída nos últimos 7 dias.");
    expect(txt($("[data-metrica='osComMateriais'] [data-valor]"))).toBe(SEM_MEDICAO);
    expect($("[data-tecnico]")).toBeNull();
  });
});
