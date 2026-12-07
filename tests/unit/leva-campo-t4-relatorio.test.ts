// @vitest-environment happy-dom
/**
 * Leva campo 05/12 — T4, item 21 (parte do app): o envio do relatório ao cliente pelo WhatsApp do técnico sai do app e
 * vira a permissão de perfil "OS › Enviar relatório ao cliente":
 *  - a permissão existe no cadastro de perfis (mesmo jeito das outras: SECOES + ACOES_LABEL), o administrador tem sempre;
 *  - o perfil Técnico (preset) não a tem; o perfil GRAVADO antes, sem a chave, também não (ausente = desligada);
 *  - no app, sem ela: só "Baixar PDF do relatório" (sem o link do WhatsApp); com ela: os dois.
 */
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { EnviarRelatorio } from "@/components/tecnico/relatorio-cliente";
import { PermissoesProvider } from "@/components/providers/permissoes-provider";
import { ACOES_LABEL, MODULOS, PRESETS, montarPermissoes, pode, permissoesDoUsuario, type Permissoes } from "@/lib/permissoes";
import { botoesRelatorio } from "@/lib/tecnico/relatorio-cliente";
import type { ExecucaoTela, RetratoAtividade } from "@/lib/tecnico/offline/tipos";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;

describe("permissão de perfil: Enviar relatório ao cliente", () => {
  it("é uma ação do módulo OS, com o rótulo pedido", () => {
    expect(MODULOS.find((m) => m.id === "ordens")!.acoes).toContain("enviarRelatorio");
    expect(ACOES_LABEL.enviarRelatorio).toBe("Enviar relatório ao cliente");
  });

  it("UM jeito só: a mesma permissão do escritório (R2, 'Conferir e enviar'); nenhuma segunda chave de relatório", () => {
    const comORotulo = Object.entries(ACOES_LABEL).filter(([, r]) => /relat[oó]rio/i.test(r)).map(([k]) => k);
    expect(comORotulo).toEqual(["enviarRelatorio"]);
    const dasOs = MODULOS.find((m) => m.id === "ordens")!.acoes;
    expect(dasOs.filter((a) => /relat/i.test(a))).toEqual(["enviarRelatorio"]);
  });

  it("padrão desligado para o técnico; o administrador tem sempre", () => {
    expect(pode(PRESETS.TECNICO, "ordens", "enviarRelatorio", "TECNICO")).toBe(false);
    expect(pode(PRESETS.ADMINISTRADOR, "ordens", "enviarRelatorio", "OPERADOR")).toBe(true);
    expect(pode(null, "ordens", "enviarRelatorio", "ADMIN")).toBe(true);
  });

  it("perfil gravado antes (sem a chave nova) fica sem ela: nada de UPDATE em perfil existente", () => {
    const gravado = { ordens: { visualizar: true, criar: true, editar: true, concluir: true } } as Permissoes;
    const p = permissoesDoUsuario({ role: "TECNICO", perfilAcesso: { ativo: true, permissoes: gravado } });
    expect(pode(p, "ordens", "concluir", "TECNICO")).toBe(true);
    expect(pode(p, "ordens", "enviarRelatorio", "TECNICO")).toBe(false);
  });

  it("regra dos botões: o PDF é de todos; o WhatsApp só com a permissão; com gravação no aparelho, só a espera", () => {
    expect(botoesRelatorio("pronto", false)).toEqual({ aguardando: false, whatsapp: false, pdf: true });
    expect(botoesRelatorio("pronto", true)).toEqual({ aguardando: false, whatsapp: true, pdf: true });
    expect(botoesRelatorio("aguardando", true)).toEqual({ aguardando: true, whatsapp: false, pdf: false });
    expect(botoesRelatorio("aguardando", false)).toEqual({ aguardando: true, whatsapp: false, pdf: false });
  });
});

const REL = { link: "/relatorio/atividade/a1?t=TOKEN", empresa: "Polar Clima", osNumero: "OS-1301" };
const retrato = { relatorio: REL, aceite: null, whatsapp: "(11) 98765-4321" } as unknown as RetratoAtividade;
const tela = { atividade: { id: "a1", titulo: "Preventiva", status: "CONCLUIDA", tipoOs: null } } as ExecucaoTela;

let raiz: Root, el: HTMLElement;
beforeEach(() => { el = document.createElement("div"); document.body.appendChild(el); raiz = createRoot(el); });
afterEach(() => { act(() => raiz.unmount()); el.remove(); });
const montar = (permissoes: Permissoes, role = "TECNICO") => act(() => raiz.render(
  createElement(PermissoesProvider, { role, permissoes, children: createElement(EnviarRelatorio, { r: retrato, x: tela, aEnviar: 0 }) })));

describe("app: OS concluída", () => {
  it("técnico (sem a permissão): só Baixar PDF do relatório, sem o WhatsApp", () => {
    montar(PRESETS.TECNICO);
    expect(el.querySelector("[data-whatsapp-relatorio]")).toBeNull();
    const pdf = el.querySelector<HTMLAnchorElement>("[data-pdf-relatorio]")!;
    expect(pdf.textContent!.trim()).toBe("Baixar PDF"); // g4-45: o rótulo curto (o bloco já é o do relatório)
    expect(pdf.getAttribute("href")).toBe("/relatorio/atividade/a1/pdf?t=TOKEN");
    expect(el.innerHTML).not.toContain("wa.me");
  });

  it("perfil com a permissão: WhatsApp e PDF", () => {
    montar(montarPermissoes({ ordens: ["visualizar", "editar", "enviarRelatorio"] }), "OPERADOR");
    expect(el.querySelector("[data-whatsapp-relatorio]")!.textContent).toContain("Enviar relatório pelo WhatsApp");
    expect(el.querySelector("[data-pdf-relatorio]")).not.toBeNull();
  });
});
