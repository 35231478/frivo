// @vitest-environment happy-dom
/**
 * Loja de Módulos — PR 9, as telas num DOM de verdade:
 *  - o aviso do App desligado: diz que a empresa desligou, SOBE o que ficou no aparelho (a fila da execução e a do
 *    checklist do veículo) e diz quantas gravações ainda faltam; recusada fica guardada; sem nada, "tudo já subiu";
 *  - a tela "App do colaborador": com o App desligado, o aviso no lugar das opções e as Conversas ficam; com o Mapa
 *    desligado, o rastreio travado com o porquê.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { AppDesligado, type AparelhoDesligado } from "@/components/tecnico/app-desligado";
import { AppColaboradorClient } from "@/components/equipes/app-colaborador-client";
import { CONFIG_APP_PADRAO } from "@/lib/tecnico/config-app";
import type { EstadoSync } from "@/lib/tecnico/offline/motor";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
vi.mock("next-auth/react", () => ({ signOut: vi.fn() }));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh: vi.fn(), push: vi.fn(), replace: vi.fn() }),
  usePathname: () => "/equipes/app-colaborador",
  useSearchParams: () => new URLSearchParams(),
}));

let caixa: HTMLDivElement;
let raiz: Root;
beforeEach(() => {
  caixa = document.createElement("div");
  document.body.appendChild(caixa);
  raiz = createRoot(caixa);
});
afterEach(() => {
  act(() => raiz.unmount());
  caixa.remove();
});
const esperar = () => act(async () => { for (let i = 0; i < 5; i++) await Promise.resolve(); });
const $ = (sel: string) => caixa.querySelector(sel);

/** Um aparelho falso: a fila da execução com `pendentes`/`erros` e a do checklist com `diario` envios */
function aparelho(pendentes: number, erros = 0, diario = 0) {
  const log: string[] = [];
  const estado: EstadoSync = { situacao: pendentes ? "pendente" : "sincronizado", pendentes, erros, ultimoSync: null, versao: 1 };
  const a: AparelhoDesligado = {
    motor: {
      ligar: () => { log.push("ligar"); },
      parar: () => { log.push("parar"); },
      sincronizar: async () => {},
      assinar: (fn: (e: EstadoSync) => void) => { fn(estado); return () => {}; },
    },
    diario: {
      enviar: async () => { log.push("diario.enviar"); },
      ler: async () => ({ pendentes: Array.from({ length: diario }, () => ({} as any)), registros: [], erro: null }),
    },
    fechar: () => { log.push("fechar"); },
  };
  return { log, abrir: vi.fn(async () => a) };
}

describe("o aviso do App desligado", () => {
  it("diz que a empresa desligou, sobe as duas filas do aparelho e conta o que falta", async () => {
    const ap = aparelho(2, 0, 1);
    act(() => raiz.render(createElement(AppDesligado, { usuarioId: "uT", empresaNome: "Clima Fictício", abrir: ap.abrir })));
    await esperar();
    expect($("[data-app-desligado]")?.textContent).toContain("Clima Fictício desligou o app do colaborador");
    expect(ap.abrir).toHaveBeenCalledWith("uT");
    expect(ap.log).toEqual(["ligar", "diario.enviar"]); // o motor sobe a fila; o checklist do veículo também
    expect($("[data-fila-desligado]")?.getAttribute("data-fila-desligado")).toBe("3");
    expect($("[data-fila-desligado]")?.textContent).toContain("3 gravações deste celular ainda estão subindo.");
    expect($("[data-sair-desligado]")).not.toBeNull();

    act(() => raiz.unmount());
    expect(ap.log).toContain("parar");
    expect(ap.log).toContain("fechar");
    raiz = createRoot(caixa);
  });

  it("sem nada guardado: 'tudo já subiu'; recusada fica guardada no celular", async () => {
    const ap = aparelho(0, 1);
    act(() => raiz.render(createElement(AppDesligado, { usuarioId: "uT", empresaNome: "", abrir: ap.abrir })));
    await esperar();
    expect($("[data-app-desligado]")?.textContent).toContain("A empresa desligou o app do colaborador");
    expect($("[data-fila-desligado]")?.textContent).toContain("Tudo o que estava neste celular já subiu.");
    expect($("[data-recusadas-desligado]")?.textContent).toContain("1 gravação foi recusada e ficou guardada no celular.");
  });

  it("sem o banco do aparelho (navegador sem IndexedDB): só o aviso, sem contar a fila", async () => {
    act(() => raiz.render(createElement(AppDesligado, { usuarioId: "uT", empresaNome: "", abrir: async () => { throw new Error("sem banco"); } })));
    await esperar();
    expect($("[data-app-desligado]")).not.toBeNull();
    expect($("[data-fila-desligado]")).toBeNull();
  });
});

describe("a tela 'App do colaborador'", () => {
  const montar = (appLigado: boolean, mapaLigado: boolean) =>
    act(() => raiz.render(createElement(AppColaboradorClient, { inicial: { ...CONFIG_APP_PADRAO, rastrearLocalizacao: true }, appLigado, mapaLigado })));

  it("tudo ligado: as opções do app, sem aviso", () => {
    montar(true, true);
    expect($("[data-app-desligado-config]")).toBeNull();
    expect($("[data-secao-localizacao]")).not.toBeNull();
    expect($("[data-mapa-desligado-config]")).toBeNull();
  });

  it("App desligado: o aviso no lugar das opções; as Conversas e o salvar ficam", () => {
    montar(false, false);
    expect($("[data-app-desligado-config]")?.textContent).toContain("As opções dele ficam guardadas.");
    expect($("[data-secao-localizacao]")).toBeNull();
    expect($("[data-secao-notificacoes]")).toBeNull();
    expect($("[data-secao-andamento]")).toBeNull();
    expect(caixa.textContent).toContain("Conversa");
    expect($("[data-salvar]")).not.toBeNull();
  });

  it("Mapa desligado (App ligado): o rastreio travado, dizendo por quê; a opção salva não muda", () => {
    montar(true, false);
    const secao = $("[data-secao-localizacao]")!;
    expect(secao.querySelector("[data-mapa-desligado-config]")?.textContent).toContain("o app não envia a localização");
    const chave = secao.querySelector("button[role=switch], input[type=checkbox]") as HTMLButtonElement | HTMLInputElement;
    expect(chave.disabled).toBe(true);
  });
});
