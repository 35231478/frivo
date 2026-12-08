// @vitest-environment happy-dom
/**
 * CAL-01 (varredura do operacional): filtrar o calendário não recarrega a tela.
 *  - o filtro roda no navegador; a URL muda por history.replaceState, sem router.replace (que ia ao servidor);
 *  - mês, ano, visão e dia continuam na URL;
 *  - os links de período e de visão levam os filtros escolhidos depois do carregamento.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { permissoesTotais } from "@/lib/permissoes";
import { hrefComFiltros } from "@/lib/calendario/filtros";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
vi.setConfig({ testTimeout: 30_000 });

const nav = vi.hoisted(() => ({ push: vi.fn(), refresh: vi.fn(), replace: vi.fn() }));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: nav.push, refresh: nav.refresh, replace: nav.replace, back: () => {} }),
  usePathname: () => "/calendario",
  useSearchParams: () => new URLSearchParams(window.location.search),
}));

let root: Root, caixa: HTMLDivElement;
const esperar = (ms = 0) => act(async () => { await new Promise((r) => setTimeout(r, ms)); });

const CELULAS = [{ dateKey: "2026-11-17", dayNum: 17, inMonth: true, isToday: false, rowIndex: 0 }];
const OPCOES = {
  clientes: [{ value: "c1", label: "Hospital Santa Clara" }],
  tiposOs: [{ value: "tp1", label: "Preventiva" }],
  tecnicos: [{ value: "t1", label: "João Silva" }],
  unidades: [{ value: "u1", label: "Matriz", clienteId: "c1" }],
};

beforeEach(() => {
  window.history.replaceState(null, "", "/calendario?mes=11&ano=2026&view=mensal");
  nav.replace.mockReset(); nav.push.mockReset(); nav.refresh.mockReset();
});
afterEach(() => { act(() => root?.unmount()); caixa?.remove(); document.body.innerHTML = ""; });

async function montar(eventosPorDia: Record<string, unknown[]> = {}) {
  const { PermissoesProvider } = await import("@/components/providers/permissoes-provider");
  const { CalendarioPainel } = await import("@/components/calendario/calendario-painel");
  caixa = document.createElement("div");
  document.body.appendChild(caixa);
  root = createRoot(caixa);
  await act(async () => {
    root.render(createElement(PermissoesProvider, {
      role: "OPERADOR", permissoes: permissoesTotais(),
      children: createElement(CalendarioPainel, { celulas: CELULAS, eventosPorDia, opcoes: OPCOES, totalMes: 0 } as any),
    }));
  });
  await esperar();
}

describe("CAL-01: filtro do calendário sem ida ao servidor", () => {
  it("digitar o número da OS grava na URL sem router.replace e mantém mês, ano e visão", async () => {
    await montar();
    const espia = vi.spyOn(window.history, "replaceState");
    const campo = document.querySelector('input[aria-label="Número da OS"]') as HTMLInputElement;
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(campo, "1295");
      campo.dispatchEvent(new Event("input", { bubbles: true }));
    });
    await esperar(400);
    const p = new URLSearchParams(window.location.search);
    expect(p.get("numero")).toBe("1295");
    expect([p.get("mes"), p.get("ano"), p.get("view")]).toEqual(["11", "2026", "mensal"]);
    expect(nav.replace).not.toHaveBeenCalled();
    expect(nav.refresh).not.toHaveBeenCalled();
    // estado nulo: com o estado interno do Next o useSearchParams não acompanha e o link do mês perde o filtro
    expect(espia.mock.calls.at(-1)![0]).toBeNull();
    espia.mockRestore();
  });
});

describe("Calendário compacto (Edione, 07/12)", () => {
  const card = (n: number) => ({
    chave: `o${n}:2026-11-17`, id: `o${n}`, numero: `OS-${n}`, origem: "MANUAL", atividadeId: `a${n}`, clienteId: "c1", tecnicoId: "t1",
    tipoOsId: "tp1", clienteCurto: "Hospital", clienteCompleto: "Hospital Santa Clara", unidadeId: "u1", unidade: "Matriz",
    tipoOs: "Preventiva", hora: `0${n}:00`, dataFmt: "17/11/2026", tecnicoNome: "João Silva", tecnicoAvatar: null,
    status: "AGENDADA", prioridade: "NORMAL", atrasada: false,
  });

  it("o \"+N mais\" fica na linha do número do dia, sem ocupar uma linha abaixo dos cartões", async () => {
    await montar({ "2026-11-17": [1, 2, 3, 4, 5].map(card) });
    const dia = document.querySelector('[data-dia="2026-11-17"]')!;
    expect(dia.querySelectorAll("[data-cartao-os]")).toHaveLength(3);
    const mais = dia.querySelector("[data-ver-mais-dia]")!;
    expect(mais.textContent).toBe("+2 mais");
    const linhaDoDia = dia.querySelector("[data-conteudo-dia] > div")!;
    expect(linhaDoDia.contains(mais)).toBe(true);
    expect(linhaDoDia.textContent).toContain("17");
  });

  it("dia e cartão com espaçamento menor: altura padrão de 92 px e cartão com py-0.5", async () => {
    await montar({ "2026-11-17": [card(1)] });
    const dia = document.querySelector('[data-dia="2026-11-17"]') as HTMLElement;
    expect(dia.style.minHeight).toBe("92px");
    const miolo = dia.querySelector("[data-cartao-os] > div:last-child")!;
    expect(miolo.className.split(" ")).toContain("py-0.5");
  });
});

describe("CAL-01: links de período levam os filtros atuais", () => {
  it("troca os filtros do link pelos atuais e mantém o período do link", () => {
    const atuais = new URLSearchParams("mes=11&ano=2026&clienteId=c1&tipos=tp1,tp2");
    const href = hrefComFiltros("?mes=12&ano=2026&view=mensal&numero=antigo", atuais);
    const p = new URLSearchParams(href.split("?")[1]);
    expect([p.get("mes"), p.get("ano"), p.get("view")]).toEqual(["12", "2026", "mensal"]);
    expect(p.get("clienteId")).toBe("c1");
    expect(p.get("tipos")).toBe("tp1,tp2");
    expect(p.has("numero")).toBe(false);
  });

  it("o nome antigo da unidade (unidade=) não volta no link", () => {
    const href = hrefComFiltros("?mes=1&unidade=Matriz", new URLSearchParams("unidadeId=u1"));
    const p = new URLSearchParams(href.split("?")[1]);
    expect(p.has("unidade")).toBe(false);
    expect(p.get("unidadeId")).toBe("u1");
  });
});
