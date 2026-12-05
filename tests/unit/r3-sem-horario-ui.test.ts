// @vitest-environment happy-dom
/**
 * Teste de campo 05/12, R3 (3): na abertura da OS pelo escritório, escolher só o dia não põe mais 08:00.
 * Sem hora, a OS nasce "sem horário"; com hora, vale a hora. Hora começada continua barrando o salvar.
 */
import { afterEach, describe, expect, it } from "vitest";
import { act, createElement, useState } from "react";
import { createRoot, type Root } from "react-dom/client";
import { MSG_HORA_INVALIDA } from "@/components/ui/input-data-hora";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
let root: Root; let caixa: HTMLDivElement;
afterEach(() => { act(() => root?.unmount()); caixa?.remove(); document.body.innerHTML = ""; });

const esperar = () => act(async () => { for (let i = 0; i < 4; i++) await new Promise((r) => setTimeout(r, 0)); });
const $ = <T extends Element = HTMLElement>(sel: string) => document.querySelector(sel) as T | null;
async function montar(el: any) {
  caixa = document.createElement("div"); document.body.appendChild(caixa); root = createRoot(caixa);
  await act(async () => { root.render(el); });
  await esperar();
}
async function digitar(el: HTMLInputElement | null, v: string) {
  expect(el).toBeTruthy();
  await act(async () => { Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(el, v); el!.dispatchEvent(new Event("input", { bubbles: true })); });
  await esperar();
}
const sair = async (el: Element | null) => { await act(async () => { el!.dispatchEvent(new FocusEvent("focusout", { bubbles: true })); }); await esperar(); };

describe("InputDataHora com hora opcional (abertura de OS)", () => {
  const emitidos: { iso: string; sem?: boolean }[] = []; const problemas: (string | null)[] = [];
  async function montarCampo(inicial = "", inicialSem = false) {
    emitidos.length = 0; problemas.length = 0;
    const { InputDataHora } = await import("@/components/ui/input-data-hora");
    function Caso() {
      const [v, setV] = useState(inicial); const [sem, setSem] = useState(inicialSem);
      return createElement(InputDataHora, {
        value: v, semHorario: sem, permiteSemHorario: true, "aria-label": "Agendar para",
        onChange: (iso: string, s?: boolean) => { emitidos.push({ iso, sem: s }); setV(iso); setSem(!!s); },
        onProblema: (p: string | null) => problemas.push(p),
      });
    }
    await montar(createElement(Caso));
    return { dia: $<HTMLInputElement>("input[aria-label='Agendar para — data']")!, hora: $<HTMLInputElement>("input[aria-label='Agendar para — hora']")! };
  }

  it("escolher o dia NÃO põe 08:00: entrega o dia sem horário e avisa na tela", async () => {
    const { dia, hora } = await montarCampo();
    await digitar(dia, "17112026");
    expect(hora.value).toBe("");
    expect(emitidos.at(-1)).toEqual({ iso: "2026-11-17T15:00:00.000Z", sem: true });
    expect(problemas.at(-1)).toBeNull();
    expect($("[data-sem-horario]")!.textContent).toBe("Sem horário: fica só o dia.");
    await sair(hora);
    expect(hora.getAttribute("aria-invalid")).toBeNull();
  });

  it("digitar a hora vale a hora (sem a marca) e o aviso some", async () => {
    const { dia, hora } = await montarCampo();
    await digitar(dia, "17112026");
    await digitar(hora, "0930");
    expect(emitidos.at(-1)).toEqual({ iso: "2026-11-17T12:30:00.000Z", sem: false });
    expect($("[data-sem-horario]")).toBeNull();
  });

  it("hora começada continua barrando; apagar volta a sem horário", async () => {
    const { dia, hora } = await montarCampo();
    await digitar(dia, "17112026");
    await digitar(hora, "25");
    expect(problemas.at(-1)).toBe(MSG_HORA_INVALIDA);
    await digitar(hora, "");
    expect(problemas.at(-1)).toBeNull();
    expect(emitidos.at(-1)).toEqual({ iso: "2026-11-17T15:00:00.000Z", sem: true });
  });

  it("valor de fora sem horário: a hora fica vazia, nunca 12:00", async () => {
    const { dia, hora } = await montarCampo("2026-11-17T15:00:00.000Z", true);
    expect(dia.value).toBe("17/11/2026");
    expect(hora.value).toBe("");
  });

  it("sem a opção (demais telas), segue como antes: 08:00 à vista", async () => {
    const { InputDataHora } = await import("@/components/ui/input-data-hora");
    const vistos: string[] = [];
    function Caso() { const [v, setV] = useState(""); return createElement(InputDataHora, { value: v, onChange: (iso: string) => { vistos.push(iso); setV(iso); }, "aria-label": "X" }); }
    await montar(createElement(Caso));
    await digitar($<HTMLInputElement>("input[aria-label='X — data']"), "17112026");
    expect($<HTMLInputElement>("input[aria-label='X — hora']")!.value).toBe("08:00");
    expect(vistos.at(-1)).toBe("2026-11-17T11:00:00.000Z");
  });
});

describe("relatório da OS: início da visita sem horário", () => {
  it("mostra o dia e 'sem horário', não o meio-dia gravado", async () => {
    const { SecaoAtividade } = await import("@/components/relatorio/secao-atividade");
    const base = { id: "a1", titulo: "Preventiva", criadoEm: "2026-11-10T12:00:00.000Z", dataAgendada: "2026-11-17T15:00:00.000Z", respostas: [] };
    await montar(createElement(SecaoAtividade, { atividade: { ...base, semHorario: true } }));
    const t = document.body.textContent ?? "";
    // R4: sem as horas reais gravadas pelo app, o relatório diz que é a data AGENDADA (nunca a apresenta como início)
    expect(t).toContain("Agendada para 17/11/2026, sem horário");
    expect(t).not.toContain("12:00");
  });
  it("com hora marcada, a hora continua", async () => {
    const { SecaoAtividade } = await import("@/components/relatorio/secao-atividade");
    await montar(createElement(SecaoAtividade, { atividade: { id: "a1", titulo: "P", criadoEm: "2026-11-10T12:00:00.000Z", dataAgendada: "2026-11-17T17:00:00.000Z", respostas: [] } }));
    expect(document.body.textContent).toContain("14:00");
  });
});
