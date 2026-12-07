// @vitest-environment happy-dom
/**
 * Notificações do colaborador definidas pela gestão — as TELAS (componentes de verdade):
 *  - Equipes › App do colaborador: "Notificações no celular", os 7 avisos do app com Obrigatório / Opcional / Desligado
 *    (o padrão ao nascer; alvos de 44 px, 3 por linha, cabe em 360 px); salvar manda a regra junto das outras opções;
 *  - Meu dia: com aviso obrigatório, o cartão FIXO "Ative as notificações: exigido pela empresa" (não some com o tempo
 *    nem com "Agora não"; some quando está feito); sem obrigatório, o cartão dos primeiros dias de sempre.
 * E as regras puras (os 3 estados, a preferência antiga, a inscrição que vale, os dias).
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { CONFIG_APP_PADRAO } from "@/lib/tecnico/config-app";
import {
  diasSemNotificacao, inscricaoValida, lerRegrasApp, ligadoComRegra, regraPara, REGRAS_PADRAO, temObrigatorio, textoSemNotificacoes, TIPOS_DO_APP,
} from "@/lib/push/regras-app";
import { deveReceber } from "@/lib/push/tipos";
import { passoPrimeirosDias } from "@/lib/tecnico/primeiros-dias";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn(), replace: vi.fn() }) }));
const avisos = vi.hoisted(() => ({ toast: vi.fn() }));
vi.mock("@/components/ui/avisos", () => ({ toast: avisos.toast, confirmar: vi.fn(async () => true) }));
const ctx = vi.hoisted(() => {
  const dados = new Map<string, unknown>();
  const motor = { banco: { ler: async (k: string) => dados.get(k) ?? null, gravar: async (k: string, v: unknown) => { dados.set(k, structuredClone(v)); } } };
  return { dados, valor: { motor, config: null as any } };
});
vi.mock("@/components/tecnico/contexto", () => ({ useTecnico: () => ctx.valor, irPara: vi.fn() }));
const push = vi.hoisted(() => ({ estado: { situacao: "inativo", chave: "k" } as any, instalado: true }));
vi.mock("@/lib/push", () => ({ estadoDoAparelho: async () => push.estado, appInstalado: () => push.instalado, ativarNesteAparelho: async () => null }));

let root: Root | null = null; let caixa: HTMLDivElement | null = null;
const $ = (s: string) => document.querySelector(s) as HTMLElement | null;
const $$ = (s: string) => [...document.querySelectorAll(s)] as HTMLElement[];
const esperar = (ms = 20) => new Promise((r) => setTimeout(r, ms));
async function montar(el: any) { caixa = document.createElement("div"); document.body.appendChild(caixa); root = createRoot(caixa); await act(async () => { root!.render(el); }); await act(async () => { await esperar(); }); }
const desmontar = async () => { await act(async () => root?.unmount()); caixa?.remove(); root = null; };
async function clicar(el: Element | null) { expect(el).toBeTruthy(); await act(async () => { (el as HTMLElement).click(); await esperar(); }); }
let corpos: any[] = [];
beforeEach(() => {
  corpos = []; ctx.dados.clear(); ctx.valor.config = { ...CONFIG_APP_PADRAO }; push.estado = { situacao: "inativo", chave: "k" }; push.instalado = true;
  vi.stubGlobal("fetch", vi.fn(async (_u: string, init?: RequestInit) => { corpos.push(JSON.parse(String(init?.body ?? "null"))); return new Response("{}", { status: 200 }); }));
});
afterEach(async () => { await desmontar(); vi.unstubAllGlobals(); document.body.innerHTML = ""; });

describe("Equipes › App do colaborador: Notificações no celular", () => {
  it("os 7 avisos do app, cada um com os 3 estados; o padrão ao nascer; o chat com o nome novo", async () => {
    const { AppColaboradorClient } = await import("@/components/equipes/app-colaborador-client");
    await montar(createElement(AppColaboradorClient, { inicial: { ...CONFIG_APP_PADRAO } }));
    const linhas = $$("[data-regra-aviso]");
    expect(linhas.map((l) => l.getAttribute("data-regra-aviso"))).toEqual([...TIPOS_DO_APP]);
    const marcado = Object.fromEntries(linhas.map((l) => [l.getAttribute("data-regra-aviso"), l.querySelector("[aria-checked=true]")!.getAttribute("data-regra")]));
    expect(marcado).toEqual(REGRAS_PADRAO);
    expect(linhas.find((l) => l.getAttribute("data-regra-aviso") === "OS_COMENTARIO")!.textContent).toContain("Mensagem nova no chat");
    // 3 por linha, alvo de 44 px (cabe em 360 px: grade de 3 colunas iguais, o rótulo em cima no celular)
    for (const l of linhas) {
      const grupo = l.querySelector("[role=radiogroup]")!;
      expect(grupo.className).toContain("grid-cols-3");
      expect([...grupo.querySelectorAll("[role=radio]")].map((b) => b.textContent)).toEqual(["Obrigatório", "Opcional", "Desligado"]);
      expect([...grupo.querySelectorAll("[role=radio]")].every((b) => b.className.includes("min-h-[44px]"))).toBe(true);
    }
    expect(l0(linhas).className).toContain("flex-col");
  });

  it("trocar e salvar: a regra vai com as outras opções do app", async () => {
    const { AppColaboradorClient } = await import("@/components/equipes/app-colaborador-client");
    await montar(createElement(AppColaboradorClient, { inicial: { ...CONFIG_APP_PADRAO } }));
    await clicar($("[data-regra-aviso='DESPESA'] [data-regra='OBRIGATORIO']"));
    await clicar($("[data-regra-aviso='ACEITE'] [data-regra='DESLIGADO']"));
    expect($("[data-regra-aviso='DESPESA'] [data-regra='OBRIGATORIO']")!.getAttribute("aria-checked")).toBe("true");
    await clicar($("[data-salvar]"));
    expect(corpos.at(-1).appPushRegras).toEqual({ ...REGRAS_PADRAO, DESPESA: "OBRIGATORIO", ACEITE: "DESLIGADO" });
    expect(corpos.at(-1)).toHaveProperty("appUmDispositivo"); // junto das outras opções
  });
});
const l0 = (l: HTMLElement[]) => l[0];

describe("Meu dia: 'Ative as notificações: exigido pela empresa'", () => {
  it("com obrigatório: o cartão fixo, sem 'Agora não', mesmo depois dos primeiros dias e já dispensado antes", async () => {
    ctx.dados.set("primeirosDias", { desde: Date.now() - 30 * 86_400_000, dispensado: true });
    const { CartaoPrimeirosDias } = await import("@/components/tecnico/primeiros-dias");
    await montar(createElement(CartaoPrimeirosDias));
    expect($("[data-exigido]")).not.toBeNull();
    // uma linha só: o rótulo curto e o "Ativar"; o porquê ("exigido pela empresa") vai para Perfil › Avisos
    expect($("[data-passo-primeiros-dias]")!.textContent).toBe("Notificações desligadas");
    expect($("[data-ativar-notificacoes]")!.textContent).toBe("Ativar");
    expect($("[data-dispensar-primeiros-dias]")).toBeNull();
    expect($("[data-primeiros-dias]")!.getAttribute("aria-label")).toBe("Notificações exigidas pela empresa");
    await desmontar();
    const { PorqueDosAvisos } = await import("@/components/tecnico/primeiros-dias");
    await montar(createElement(PorqueDosAvisos));
    expect($("[data-avisos-exigido]")!.textContent).toBe("Exigido pela empresa");
    // Varredura g1-32: o passo curto; o porquê no (i)
    expect($("[data-avisos-passo]")!.textContent!.trim()).toBe("Ative as notificações.");
    const dica = $("[data-avisos-passo] [data-dica]")!;
    expect(document.getElementById(dica.getAttribute("aria-describedby")!)!.textContent).toBe("Você fica sabendo na hora de OS nova, reagendada ou de recado do escritório.");
  });

  it("feito (ativas neste aparelho): some; sem obrigatório: o cartão de sempre (dispensável, 7 dias)", async () => {
    push.estado = { situacao: "ativo", chave: "k", endpoint: "e" };
    const { CartaoPrimeirosDias } = await import("@/components/tecnico/primeiros-dias");
    await montar(createElement(CartaoPrimeirosDias));
    expect($("[data-primeiros-dias]")).toBeNull();
    await desmontar();
    push.estado = { situacao: "inativo", chave: "k" };
    ctx.valor.config = { ...CONFIG_APP_PADRAO, pushRegras: Object.fromEntries(TIPOS_DO_APP.map((t) => [t, "OPCIONAL"])) };
    await montar(createElement(CartaoPrimeirosDias));
    expect($("[data-exigido]")).toBeNull();
    expect($("[data-passo-primeiros-dias]")!.textContent).toBe("Notificações desligadas");
    expect($("[data-dispensar-primeiros-dias]")).not.toBeNull();
    // sem obrigatório, Avisos não diz "exigido"
    await desmontar();
    const { PorqueDosAvisos } = await import("@/components/tecnico/primeiros-dias");
    await montar(createElement(PorqueDosAvisos));
    expect($("[data-avisos-exigido]")).toBeNull();
  });

  it("iPhone sem instalar e com obrigatório: o passo do Safari", async () => {
    push.instalado = false; push.estado = { situacao: "instalar-iphone" };
    Object.defineProperty(window.navigator, "userAgent", { configurable: true, get: () => "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X)" });
    const { CartaoPrimeirosDias } = await import("@/components/tecnico/primeiros-dias");
    await montar(createElement(CartaoPrimeirosDias));
    expect($("[data-primeiros-dias]")!.getAttribute("data-primeiros-dias")).toBe("instalar-iphone");
    expect($("[data-passo-primeiros-dias]")!.textContent).toBe("App não instalado");
    await desmontar();
    const { PorqueDosAvisos } = await import("@/components/tecnico/primeiros-dias");
    await montar(createElement(PorqueDosAvisos));
    expect($("[data-avisos-exigido]")!.textContent).toBe("Exigido pela empresa");
    expect($("[data-avisos-passo]")!.textContent).toContain("Adicionar à Tela de Início");
  });
});

describe("as regras (puras)", () => {
  it("lerRegrasApp: o padrão; só os avisos do app e só os 3 estados", () => {
    expect(lerRegrasApp(null)).toEqual(REGRAS_PADRAO);
    expect(lerRegrasApp({ OS_NOVA: "DESLIGADO", DESPESA: "x", ESTOQUE_NEGATIVO: "OBRIGATORIO", ACEITE: "OBRIGATORIO" })).toEqual({ ...REGRAS_PADRAO, OS_NOVA: "DESLIGADO", ACEITE: "OBRIGATORIO" });
    expect(lerRegrasApp([1])).toEqual(REGRAS_PADRAO);
    expect(REGRAS_PADRAO).toEqual({ OS_NOVA: "OBRIGATORIO", OS_REAGENDADA: "OBRIGATORIO", OS_CANCELADA: "OBRIGATORIO", ATIVIDADE_ESQUECIDA: "OBRIGATORIO", OS_COMENTARIO: "OBRIGATORIO", ACEITE: "OPCIONAL", DESPESA: "OPCIONAL" });
    expect(temObrigatorio(REGRAS_PADRAO)).toBe(true);
    expect(temObrigatorio(Object.fromEntries(TIPOS_DO_APP.map((t) => [t, "OPCIONAL"])) as never)).toBe(false);
  });
  it("os 3 estados × a preferência antiga; só no modo técnico e só nos avisos do app", () => {
    expect([true, false].map((p) => ligadoComRegra("OBRIGATORIO", p))).toEqual([true, true]);
    expect([true, false].map((p) => ligadoComRegra("DESLIGADO", p))).toEqual([false, false]);
    expect([true, false].map((p) => ligadoComRegra("OPCIONAL", p))).toEqual([true, false]);
    expect([true, false].map((p) => ligadoComRegra(null, p))).toEqual([true, false]);
    expect(regraPara(false, REGRAS_PADRAO, "OS_NOVA")).toBeNull(); // escritório
    expect(regraPara(true, REGRAS_PADRAO, "ESTOQUE_NEGATIVO")).toBeNull(); // não é aviso do app
    expect(regraPara(true, null, "OS_NOVA")).toBeNull();
    expect(regraPara(true, REGRAS_PADRAO, "ACEITE")).toBe("OPCIONAL");
    const tecnico = { permissoes: {}, restrito: true, temTecnico: true } as never;
    expect(deveReceber(tecnico, { OS_NOVA: false }, "OS_NOVA", REGRAS_PADRAO)).toBe(true);
    expect(deveReceber(tecnico, { OS_NOVA: false }, "OS_NOVA")).toBe(false); // sem regras: a preferência, como antes
    expect(deveReceber(tecnico, { DESPESA: true }, "DESPESA", { ...REGRAS_PADRAO, DESPESA: "DESLIGADO" })).toBe(false);
    expect(deveReceber(tecnico, {}, "TESTE", { ...REGRAS_PADRAO })).toBe(true);
    // a regra nunca passa por cima da permissão: o aviso só do escritório não vai para o técnico
    expect(deveReceber(tecnico, {}, "ESTOQUE_NEGATIVO", REGRAS_PADRAO)).toBe(false);
  });
  it("a inscrição que ainda recebe; os dias sem notificação; o texto", () => {
    expect(inscricaoValida({ ultimoStatus: null, falhas: 0 })).toBe(true);
    expect(inscricaoValida({ ultimoStatus: 201, falhas: 4 })).toBe(true);
    for (const s of [403, 404, 410]) expect(inscricaoValida({ ultimoStatus: s, falhas: 0 })).toBe(false);
    expect(inscricaoValida({ ultimoStatus: 500, falhas: 5 })).toBe(false);
    const agora = new Date("2027-01-10T12:00:00Z");
    expect(diasSemNotificacao({ ultimaEntrega: null, usuarioDesde: new Date("2027-01-01T12:00:00Z"), agora })).toBe(9);
    expect(diasSemNotificacao({ ultimaEntrega: new Date("2027-01-07T13:00:00Z"), usuarioDesde: new Date("2027-01-01T12:00:00Z"), agora })).toBe(2);
    expect(diasSemNotificacao({ ultimaEntrega: new Date("2026-12-01T12:00:00Z"), usuarioDesde: new Date("2027-01-05T12:00:00Z"), agora })).toBe(5);
    expect(diasSemNotificacao({ ultimaEntrega: null, usuarioDesde: new Date("2027-01-11T12:00:00Z"), agora })).toBe(0);
    expect([0, 1, 7].map(textoSemNotificacoes)).toEqual(["Sem notificações no celular desde hoje", "Sem notificações no celular há 1 dia", "Sem notificações no celular há 7 dias"]);
  });
  it("o cartão do Meu dia: exigido não olha os 7 dias nem o 'Agora não'; feito ou sem servidor, nada", () => {
    const base = { guardado: { desde: 0, dispensado: true }, agora: 99 * 86_400_000, instalado: true, iphone: false, push: "inativo" as const };
    expect(passoPrimeirosDias({ ...base, exigido: true })).toBe("ativar");
    expect(passoPrimeirosDias({ ...base, guardado: null, exigido: true })).toBe("ativar");
    expect(passoPrimeirosDias(base)).toBeNull();
    expect(passoPrimeirosDias({ ...base, exigido: true, push: "ativo" })).toBeNull();
    expect(passoPrimeirosDias({ ...base, exigido: true, push: "desligado" })).toBeNull();
    expect(passoPrimeirosDias({ ...base, exigido: true, instalado: false, iphone: true, push: "instalar-iphone" })).toBe("instalar-iphone");
  });
});
