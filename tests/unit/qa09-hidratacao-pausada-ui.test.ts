// @vitest-environment happy-dom
/**
 * QA-09: erro de hidratação #418 na lista de OS (o /prazos leva às atrasadas) e nas atividades da OS. O selo
 * "Pausada — motivo — há 12 min" era calculado com new Date() na renderização: o servidor e o navegador chegavam a
 * minutos diferentes quando o minuto virava no meio, e o texto não batia. Agora o HTML do servidor traz só
 * "Pausada — motivo", e o "há …" entra depois de montar, com o relógio do navegador.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { act, createElement } from "react";
import { renderToString } from "react-dom/server";
import { hydrateRoot, type Root } from "react-dom/client";
import { readFileSync } from "node:fs";
import path from "node:path";
import { TextoPausada } from "@/components/os/texto-pausada";
import { textoPausada } from "@/lib/pausas/regras";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
const ler = (arq: string) => readFileSync(path.resolve(__dirname, "../..", arq), "utf8");
const pausa = { motivo: "Falta de peça/material", inicio: "2026-12-08T12:00:00.000Z" };

let root: Root | null = null; let caixa: HTMLDivElement | null = null;
afterEach(async () => { await act(async () => root?.unmount()); caixa?.remove(); root = null; vi.useRealTimers(); });

describe("QA-09: o selo Pausada não depende do relógio na renderização do servidor", () => {
  it("sem relógio: só o motivo; com relógio: o motivo e há quanto tempo", () => {
    expect(textoPausada(pausa, null)).toBe("Pausada — Falta de peça/material");
    expect(textoPausada(pausa, Date.parse("2026-12-08T12:12:30.000Z"))).toBe("Pausada — Falta de peça/material — há 12 min");
    expect(textoPausada(pausa, "2026-12-08T14:05:00.000Z")).toBe("Pausada — Falta de peça/material — há 2 h 5 min");
  });

  it("o servidor e a primeira renderização do navegador batem, mesmo com o minuto virando no meio", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-12-08T12:12:59.900Z"));
    const html = renderToString(createElement(TextoPausada, { pausa }));
    expect(html).toContain("Pausada — Falta de peça/material");
    expect(html).not.toContain("há");
    // o navegador hidrata já no minuto seguinte
    vi.setSystemTime(new Date("2026-12-08T12:13:00.100Z"));
    const erros: unknown[] = [];
    caixa = document.createElement("div"); caixa.innerHTML = html; document.body.appendChild(caixa);
    await act(async () => { root = hydrateRoot(caixa!, createElement(TextoPausada, { pausa }), { onRecoverableError: (e) => erros.push(e) }); });
    expect(erros).toEqual([]);
    // depois de montar, o "há" aparece com o relógio do navegador
    expect(caixa.textContent).toBe("Pausada — Falta de peça/material — há 13 min");
  });

  it("a lista de OS e as atividades da OS usam o componente (nenhum new Date() no selo)", () => {
    const lista = ler("components/ordens/ordens-lista-client.tsx");
    const ativ = ler("components/os/os-atividades.tsx");
    expect(lista).toContain("<TextoPausada pausa={os.pausa} />");
    expect(ativ).toContain("<TextoPausada pausa={p} />");
    expect(lista).not.toContain("textoPausada(");
    expect(ativ).not.toContain("textoPausada(");
  });
});
