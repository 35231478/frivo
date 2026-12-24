// @vitest-environment happy-dom
/**
 * LINHA DO TEMPO — a tela num DOM de verdade (o arrastar com o mouse é conferido no navegador):
 *  - uma linha por técnico, inclusive quem não tem atividade; a linha "Sem colaborador" só com atividade sem ninguém;
 *  - cada barra na cor da situação, com o nome do cliente; o deslocamento em cinza; a visita sem horário à parte;
 *  - a legenda com as 7 situações; os filtros (técnico, equipe, tipo, situação) e o "Limpar";
 *  - clicar abre a OS; sem "ordens › editar" não há a opção de arrastar; sem "criar" não há "+";
 *  - o item do menu entre a Agenda e o Mapa, com a permissão da Agenda.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { moduloDaRota } from "@/lib/permissoes";
import { PAGINAS_DO_PAINEL } from "@/lib/navegacao/paginas-painel";
import type { AtividadeDoDia, TecnicoDaOperacao } from "@/lib/operacao/atividades-do-dia-server";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
const push = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn(), push, replace: vi.fn() }), usePathname: () => "/linha-do-tempo", useSearchParams: () => new URLSearchParams() }));

const DIA = "2026-12-15";
const br = (hhmm: string) => new Date(`${DIA}T${hhmm}:00.000-03:00`).toISOString();
const ativ = (id: string, extra: Partial<AtividadeDoDia>): AtividadeDoDia => ({
  id, osId: `os-${id}`, numero: `OS-${id}`, cliente: `Cliente ${id}`, titulo: "Visita", unidade: null, tipoOs: { id: "tp1", nome: "Preventiva" },
  responsavelId: null, tecnicoIds: [], inicio: br("09:00"), semHorario: false, duracaoMin: 60, iniciadaEm: null, concluidaEm: null,
  deslocamento: null, situacao: "AGENDADA", movel: true, ...extra,
});
const TECNICOS: TecnicoDaOperacao[] = [
  { id: "tAna", nome: "Ana Campo", foto: null, equipeIds: ["eq1"] },
  { id: "tBia", nome: "Bia Campo", foto: null, equipeIds: [] },
  { id: "tCaio", nome: "Caio Livre", foto: null, equipeIds: [] },
];
const ATIVIDADES = [
  ativ("1", { tecnicoIds: ["tAna"], responsavelId: "tAna", deslocamento: { de: br("08:20"), ate: br("08:55") } }),
  ativ("2", { tecnicoIds: ["tBia"], responsavelId: "tBia", situacao: "EM_ANDAMENTO", iniciadaEm: br("08:00"), movel: false, tipoOs: { id: "tp2", nome: "Corretiva" } }),
  ativ("3", { tecnicoIds: ["tBia"], responsavelId: "tBia", semHorario: true }),
  ativ("4", { situacao: "PENDENTE", inicio: br("13:00") }),
];

let root: Root; let caixa: HTMLDivElement;
async function montar(props: Partial<Record<string, unknown>> = {}) {
  const { LinhaDoTempo } = await import("@/components/linha-do-tempo/linha-do-tempo");
  await act(async () => {
    root.render(createElement(LinhaDoTempo, {
      dia: DIA, hoje: DIA, agoraIso: br("10:00"), atividades: ATIVIDADES, tecnicos: TECNICOS, equipes: [{ id: "eq1", nome: "Equipe Norte" }],
      tiposOs: [{ id: "tp1", nome: "Preventiva" }, { id: "tp2", nome: "Corretiva" }], podeMover: true, podeCriar: true, ...props,
    } as any));
  });
}
const nomes = () => [...caixa.querySelectorAll("[data-nome-tecnico]")].map((e) => e.textContent);
const barras = () => [...caixa.querySelectorAll("[data-atividade][data-situacao]")].map((e) => e.getAttribute("data-atividade"));
async function escolher(rotulo: string, valor: string) {
  const s = document.querySelector<HTMLSelectElement>(`[data-corpo-filtro] select[aria-label="${rotulo}"]`)!;
  await act(async () => { s.value = valor; s.dispatchEvent(new Event("change", { bubbles: true })); });
}

beforeEach(() => { caixa = document.createElement("div"); document.body.appendChild(caixa); root = createRoot(caixa); push.mockClear(); window.localStorage.clear(); });
afterEach(() => { act(() => root.unmount()); caixa.remove(); });

describe("Linha do tempo — a tela", () => {
  it("ponto verde só em quem está com o app aberto há no máximo 2 minutos", async () => {
    await montar({ tecnicos: [{ ...TECNICOS[0], contatoEm: br("09:59") }, { ...TECNICOS[1], contatoEm: br("09:30") }, TECNICOS[2]] });
    const pontos = [...caixa.querySelectorAll("[data-ponto-presenca]")];
    expect(pontos).toHaveLength(1);
    expect(pontos[0].closest("[data-linha]")!.getAttribute("data-linha")).toBe("tAna");
    expect(pontos[0].getAttribute("aria-label")).toBe("No app agora");
  });

  it("uma linha por técnico (Caio sem atividade também) e a linha Sem colaborador no topo", async () => {
    await montar();
    expect(nomes()).toEqual(["Sem colaborador", "Ana Campo", "Bia Campo", "Caio Livre"]);
    expect(caixa.querySelector('[data-linha-tecnico="tCaio"] [data-atividade]')).toBeNull();
  });

  it("barras na cor da situação com o nome do cliente; deslocamento em cinza; sem horário à parte; a legenda", async () => {
    await montar();
    const b1 = caixa.querySelector<HTMLElement>('[data-atividade="1"][data-situacao]')!;
    expect(b1.textContent).toBe("Cliente 1");
    expect(b1.getAttribute("style")).toContain("background");
    expect(caixa.querySelector('[data-deslocamento="1"]')).not.toBeNull();
    expect(caixa.querySelector('[data-sem-hora][data-atividade="3"]')?.textContent).toBe("Cliente 3");
    expect(caixa.querySelector('[data-atividade="4"]')?.getAttribute("data-situacao")).toBe("PENDENTE");
    expect(caixa.querySelector("[data-legenda-situacoes]")!.textContent).toBe("PendenteAgendadaEm deslocamentoEm andamentoPausadaImpedidaConcluídaCanceladaDeslocamento");
    expect(caixa.querySelector("[data-agora]")).not.toBeNull();
  });

  it("filtros: equipe tira as linhas de fora; tipo e situação tiram as barras; Limpar volta tudo", async () => {
    await montar();
    await act(async () => { caixa.querySelector<HTMLButtonElement>("[data-abrir-filtros]")!.click(); });
    await escolher("Equipe", "eq1");
    expect(nomes()).toEqual(["Ana Campo"]);
    await escolher("Equipe", "");
    await escolher("Tipo de OS", "tp2");
    expect(barras()).toEqual(["2"]);
    expect(nomes()).toEqual(["Ana Campo", "Bia Campo", "Caio Livre"]); // técnico sem barra continua com a linha
    await escolher("Tipo de OS", "");
    await escolher("Situação", "PENDENTE");
    expect(barras()).toEqual(["4"]);
    await act(async () => { document.querySelector<HTMLButtonElement>("[data-limpar-gaveta]")!.click(); });
    expect(barras().sort()).toEqual(["1", "2", "4"]);
  });

  it("clicar (sem arrastar) abre a OS", async () => {
    await montar();
    const b = caixa.querySelector<HTMLElement>('[data-atividade="2"][data-situacao]')!;
    await act(async () => { b.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true, button: 0, clientX: 10, clientY: 10, pointerId: 1 })); });
    await act(async () => { b.dispatchEvent(new PointerEvent("pointerup", { bubbles: true, button: 0, clientX: 11, clientY: 10, pointerId: 1 })); });
    expect(push).toHaveBeenCalledWith("/ordens/os-2");
  });

  it("sem ordens › editar não há 'Permitir arrastar'; sem criar, não há Nova OS", async () => {
    await montar({ podeMover: false, podeCriar: false });
    expect(caixa.querySelector("[data-permitir-arrastar]")).toBeNull();
    expect(caixa.querySelector("[data-nova-os]")).toBeNull();
    expect(caixa.querySelector("[data-nova-os-tecnico]")).toBeNull();
  });

  it("o + Nova OS leva o dia; o + da linha leva também o técnico", async () => {
    await montar();
    expect(caixa.querySelector("[data-nova-os]")!.getAttribute("href")).toBe(`/ordens/nova?agendarPara=${encodeURIComponent(br("08:00"))}`);
    expect(caixa.querySelector('[data-nova-os-tecnico="tAna"]')!.getAttribute("href")).toContain("tecnicoId=tAna");
  });
});

describe("D-58: a obra na Linha do tempo", () => {
  const OBRA = { id: "p1", numero: "OBR-6", titulo: "Edifício Mirante", etapa: "3º andar: evaporadoras" };
  const DA_OBRA = ativ("5", { tecnicoIds: ["tAna"], responsavelId: "tAna", inicio: br("14:00"), obra: OBRA });
  const LIGADA = ativ("6", { tecnicoIds: ["tBia"], responsavelId: "tBia", inicio: br("15:00"), obra: { ...OBRA, etapa: null } });

  it("a barra mostra a etapa antes do cliente; a ligada sem etapa fica só com o cliente e a obra ao passar o mouse", async () => {
    await montar({ atividades: [...ATIVIDADES, DA_OBRA, LIGADA] });
    const barra = (id: string) => caixa.querySelector<HTMLElement>(`[data-atividade="${id}"][data-situacao]`)!;
    expect(barra("5").textContent).toBe("3º andar: evaporadoras · Cliente 5");
    expect(barra("5").title).toContain("OBR-6 Edifício Mirante · 3º andar: evaporadoras");
    expect(barra("6").textContent).toBe("Cliente 6");
    expect(barra("6").title).toContain("OBR-6 Edifício Mirante");
    expect(barra("1").textContent).toBe("Cliente 1");
  });

  it("o filtro Obra só existe no dia com visita de obra e deixa só as dela", async () => {
    const campo = () => document.querySelector('[data-corpo-filtro] select[aria-label="Obra"]');
    await montar();
    await act(async () => { caixa.querySelector<HTMLButtonElement>("[data-abrir-filtros]")!.click(); });
    expect(campo()).toBeNull();
    await montar({ atividades: [...ATIVIDADES, DA_OBRA, LIGADA] });
    await escolher("Obra", "p1");
    expect(barras().sort()).toEqual(["5", "6"]);
    expect(caixa.querySelector("[data-total-atividades]")!.textContent).toBe("2 atividades em 15/12/2026");
  });
});

describe("Linha do tempo — menu e permissão", () => {
  it("a rota usa a permissão da Agenda e está na lista de páginas", () => {
    expect(moduloDaRota("/linha-do-tempo")).toBe("calendario");
    expect(PAGINAS_DO_PAINEL).toContain("/linha-do-tempo");
  });
  it("no menu, entre a Agenda e o Mapa", async () => {
    const fs = await import("node:fs");
    const src = fs.readFileSync("components/layout/sidebar.tsx", "utf8");
    const i = (s: string) => src.indexOf(s);
    expect(i('href: "/calendario"')).toBeLessThan(i('href: "/linha-do-tempo"'));
    expect(i('href: "/linha-do-tempo"')).toBeLessThan(i('href: "/mapa"'));
  });
});
