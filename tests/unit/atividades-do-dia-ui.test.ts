// @vitest-environment happy-dom
/**
 * Operações › Atividades do dia (Field): cada visita com número, cliente, situação, tipo, local, endereço, descrição, quem
 * vai e a hora; o dia no meio com as setas; o resumo que filtra; a seleção e o vazio de cada caso.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { montarPermissoes, permissoesTotais } from "@/lib/permissoes";
import type { VisitaDoDia } from "@/lib/atividades/dia";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
vi.setConfig({ testTimeout: 30_000 });
const nav = vi.hoisted(() => ({ replace: vi.fn(), qs: "" }));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn(), replace: nav.replace, back: () => {} }),
  usePathname: () => "/atividades-do-dia", useSearchParams: () => new URLSearchParams(nav.qs),
}));
let root: Root | null = null, caixa: HTMLDivElement | null = null;
beforeEach(() => { nav.replace.mockClear(); nav.qs = ""; localStorage.clear(); vi.stubGlobal("fetch", vi.fn(async () => new Response("{}", { status: 200 }))); });
afterEach(() => { act(() => root?.unmount()); caixa?.remove(); root = null; document.body.innerHTML = ""; vi.unstubAllGlobals(); });
const $ = (s: string) => document.querySelector(s) as HTMLElement | null;
const txt = (s: string) => ($(s)?.textContent ?? "").replace(/\s+/g, " ").trim();
const clicar = async (s: string) => { expect($(s), s).toBeTruthy(); await act(async () => { $(s)!.click(); }); };
const url = () => String(nav.replace.mock.calls.at(-1)?.[0] ?? "");

const V: VisitaDoDia = {
  id: "a1", osId: "os1", identificador: "OS-12", agendada: "2026-12-22T11:30:00.000Z", semHorario: false, duracaoMin: 60, descricao: "Limpeza dos filtros", cliente: "Hotel Modelo",
  localizacao: "Recepção", endereco: "Rua A, 10 — Goiânia/GO", titulo: "Visita", tipo: "Preventiva", situacao: "AGENDADA", situacaoDia: "AGENDADA", colaborador: "João", colaboradorAvatar: null,
  colaboradorId: "t1", arquivada: false, executores: [{ id: "t1", nome: "João", foto: null }, { id: "t2", nome: "Rita", foto: null }], desde: null,
};
const RESUMO = { concluidas: 1, total: 3, noDia: 3, contagem: [{ situacao: "AGENDADA", quantidade: 2 }, { situacao: "EM_ANDAMENTO", quantidade: 0 }, { situacao: "CONCLUIDA", quantidade: 1 }] };
async function montar(qs = "", extra: object = {}, admin = true) {
  nav.qs = qs;
  const [{ AtividadesDoDiaClient }, { PermissoesProvider }] = await Promise.all([import("@/components/atividades/atividades-do-dia-client"), import("@/components/providers/permissoes-provider")]);
  caixa = document.body.appendChild(document.createElement("div")); root = createRoot(caixa);
  const props = { visitas: [V], total: 1, pagina: 1, porPagina: 25, opcoes: { clientes: [], colaboradores: [], tiposOs: [{ value: "tp1", label: "Preventiva" }, { value: "tp2", label: "Corretiva" }] }, resumo: RESUMO, dia: "2026-12-22", hoje: "2026-12-22", verAgenda: true, ...extra };
  await act(async () => { root!.render(createElement(PermissoesProvider, { role: admin ? "ADMIN" : "OPERADOR", permissoes: admin ? permissoesTotais() : montarPermissoes({ ordens: ["visualizar"] }), children: createElement(AtividadesDoDiaClient as any, props) })); });
}

describe("Atividades do dia no padrão do Field", () => {
  it("a visita traz tudo do Field e abre a OS", async () => {
    await montar();
    const t = txt('[data-visita="a1"]');
    for (const parte of ["OS-12 - Hotel Modelo", "Agendada", "Preventiva", "Recepção", "Rua A, 10", "Limpeza dos filtros", "João e mais 1", "08:30 até 09:30"]) expect(t).toContain(parte);
    expect($('[data-visita="a1"] a')!.getAttribute("href")).toBe("/ordens/os1");
  });
  it("a visita de obra diz a obra e a etapa", async () => {
    await montar("", { visitas: [{ ...V, obra: { id: "p1", numero: "OBR-1", titulo: "Sede", etapa: "3º andar: evaporadoras" } }, { ...V, id: "a2" }] });
    expect(txt('[data-visita="a1"] [data-etapa-da-obra]')).toBe("OBR-1 · 3º andar: evaporadoras");
    expect($('[data-visita="a2"] [data-etapa-da-obra]')).toBeNull();
  });
  it("sem horário, sem colaborador e em curso desde outro dia dizem isso", async () => {
    await montar("", { visitas: [{ ...V, semHorario: true, executores: [] }, { ...V, id: "a2", desde: "20/12" }] });
    expect(txt('[data-visita="a1"] [data-quem-e-quando]')).toContain("Sem colaborador");
    expect(txt('[data-visita="a1"] [data-horario]')).toBe("Sem horário");
    expect(txt('[data-visita="a2"] [data-horario]')).toBe("Desde 20/12");
  });
  it("as setas mudam o dia e mantêm o filtro; hoje sai do endereço", async () => {
    await montar("tecnicoId=t1&pagina=2");
    await clicar("[data-dia-seguinte]");
    expect(url()).toBe("/atividades-do-dia?tecnicoId=t1&dia=2026-12-23");
    expect($("[data-hoje]")).toBeNull();
    act(() => root!.unmount());
    await montar("dia=2026-12-23", { dia: "2026-12-23" });
    await clicar("[data-hoje]");
    expect(url()).toBe("/atividades-do-dia");
  });
  it("tocar na contagem filtra pela situação, e de novo tira; as zeradas não aparecem", async () => {
    await montar();
    expect(txt("[data-concluidas]")).toBe("1 de 3 atividades concluídas");
    expect($('[data-situacao-contagem="EM_ANDAMENTO"]')).toBeNull();
    await clicar('[data-situacao-contagem="CONCLUIDA"]');
    expect(url()).toBe("/atividades-do-dia?situacao=CONCLUIDA");
    act(() => root!.unmount());
    await montar("situacao=CONCLUIDA");
    await clicar('[data-situacao-contagem="CONCLUIDA"]');
    expect(url()).toBe("/atividades-do-dia");
  });
  it("vazio por filtro oferece limpar e fica no dia; dia sem visita oferece a Nova OS nele", async () => {
    await montar("dia=2026-12-20&tipoOsId=tp1,tp2", { visitas: [], total: 0, dia: "2026-12-20" });
    expect(txt("[data-pagina-atividades-do-dia]")).toContain("Tipo de OS: Preventiva, Corretiva");
    await clicar("[data-limpar-sem-resultado]");
    expect(url()).toBe("/atividades-do-dia?dia=2026-12-20");
    act(() => root!.unmount());
    await montar("", { visitas: [], total: 0, resumo: { ...RESUMO, noDia: 0 } });
    expect(txt("[data-pagina-atividades-do-dia]")).toContain("Nenhuma atividade neste dia.");
    expect($("[data-resumo-dia]")).toBeNull();
    expect($("[data-acao-vazio]")!.getAttribute("href")).toContain("/ordens/nova?agendarPara=2026-12-22T11");
  });
  it("quem só visualiza não marca visita nem cria OS", async () => {
    await montar("", {}, false);
    expect($("input[data-selecao-linha]")).toBeNull();
    expect($("[data-nova-os-dia]")).toBeNull();
    act(() => root!.unmount());
    await montar();
    expect($("input[data-selecao-linha]")).toBeTruthy();
  });
});
