// @vitest-environment happy-dom
/**
 * A9 "Quem estava" nas atividades da OS, num DOM de verdade (API simulada):
 *  - a linha da atividade mostra as duas equipes ("Alfa + Beta"), cada pessoa uma vez, e risca só quem não estava;
 *  - o bloco "Quem estava" mostra quem informou, as horas de cada um e quem não estava;
 *  - Corrigir abre as caixas; Salvar envia PUT para a rota do escritório com os marcados;
 *  - sem a pergunta ligada e sem nada informado, o bloco não aparece; sem OS › Editar, não há Corrigir.
 */
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { permissoesTotais, type Permissoes } from "@/lib/permissoes";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: () => {}, refresh: () => {}, replace: () => {}, back: () => {} }),
  usePathname: () => "/ordens/os1", useSearchParams: () => new URLSearchParams(),
}));

let root: Root;
let caixa: HTMLDivElement;
let respostas: Record<string, { status: number; corpo: unknown }>;
const chamadas: { url: string; metodo: string; corpo: any }[] = [];
const URL_PRESENTES = "/api/ordens/os1/atividades/a1/presentes";

beforeAll(async () => {
  await Promise.all([import("@/components/os/os-atividades"), import("@/components/providers/permissoes-provider")]);
}, 120_000);

beforeEach(() => {
  chamadas.length = 0;
  respostas = {};
  vi.stubGlobal("fetch", vi.fn(async (url: string, init: RequestInit = {}) => {
    const corpo = init.body ? JSON.parse(String(init.body)) : null;
    const metodo = String(init.method ?? "GET");
    chamadas.push({ url, metodo, corpo });
    const chave = Object.keys(respostas).filter((k) => { const [m, u] = k.split(" "); return m === metodo && url.startsWith(u); }).sort((a, b) => b.length - a.length)[0];
    const r = chave ? respostas[chave] : { status: 200, corpo: metodo === "GET" ? [] : {} };
    return new Response(JSON.stringify(r.corpo), { status: r.status, headers: { "Content-Type": "application/json" } });
  }));
});
afterEach(() => { act(() => root?.unmount()); caixa?.remove(); vi.unstubAllGlobals(); });

const esperar = () => act(async () => { for (let i = 0; i < 6; i++) await new Promise((r) => setTimeout(r, 0)); });
const $ = <T extends Element = HTMLElement>(sel: string) => caixa.querySelector(sel) as T | null;
const $$ = (sel: string) => [...caixa.querySelectorAll(sel)] as HTMLElement[];
const texto = (sel: string) => ($(sel)?.textContent ?? "").replace(/\s+/g, " ").trim();
const clicar = async (el: Element | null | undefined) => { expect(el).toBeTruthy(); await act(async () => { (el as HTMLElement).click(); }); await esperar(); };

async function montar(permissoes: Permissoes = permissoesTotais(), atividade = ATIVIDADE) {
  const { PermissoesProvider } = await import("@/components/providers/permissoes-provider");
  const { OsAtividades } = await import("@/components/os/os-atividades");
  caixa = document.createElement("div");
  document.body.appendChild(caixa);
  root = createRoot(caixa);
  const el = createElement(OsAtividades, { osId: "os1", atividades: [atividade], clienteId: "c1", unidadeId: "un1", onMudou: vi.fn() });
  await act(async () => { root.render(createElement(PermissoesProvider, { role: "OPERADOR", permissoes, children: el })); });
  await esperar();
}
const abrirAtividade = () => clicar($("[data-abrir-atividade=a1]"));
const sem = (modulo: string, acao: string) => {
  const p = permissoesTotais() as any;
  p[modulo] = { ...p[modulo], [acao]: false };
  return p as Permissoes;
};

const ana = { id: "tA", nome: "Ana" }, bruno = { id: "tB", nome: "Bruno" }, carla = { id: "tC", nome: "Carla" }, diego = { id: "tD", nome: "Diego" };
const ATIVIDADE = {
  id: "a1", titulo: "Manutenção preventiva", status: "CONCLUIDA", dataAgendada: null, prazo: null, duracaoMin: null, observacao: null, resumo: null,
  tipoOs: null, tipoOsId: null, tecnicoId: "tA", tecnico: ana, veiculo: null, equipamentos: [], respostas: [],
  equipe: { id: "eqAlfa", nome: "Alfa", cor: "#2563eb" },
  equipes: [{ equipe: { id: "eqAlfa", nome: "Alfa", cor: "#2563eb" } }, { equipe: { id: "eqBeta", nome: "Beta", cor: "#16a34a" } }],
  // o responsável também vem na equipe: aparece uma vez só
  tecnicosEquipe: [{ tecnico: ana }, { tecnico: bruno }, { tecnico: carla }, { tecnico: diego }],
  presentesEm: "2026-12-04T11:00:00.000Z", presentes: [{ tecnicoId: "tA" }, { tecnicoId: "tB" }, { tecnicoId: "tC" }],
};
const RETRATO = {
  perguntar: true, informado: true, informadoEm: "2026-12-04T11:00:00.000Z", informadoPor: "Ana",
  pessoas: [
    { id: "tA", nome: "Ana", responsavel: true, presente: true, horas: 3.5 },
    { id: "tB", nome: "Bruno", responsavel: false, presente: true, horas: 3.5 },
    { id: "tC", nome: "Carla", responsavel: false, presente: true, horas: 3.5 },
    { id: "tD", nome: "Diego", responsavel: false, presente: false, horas: null },
  ],
};

describe("A9: atividade com duas equipes e quem estava", () => {
  it("a linha mostra 'Alfa + Beta', cada pessoa uma vez e risca só quem não estava", async () => {
    respostas[`GET ${URL_PRESENTES}`] = { status: 200, corpo: RETRATO };
    await montar();
    expect($$("[data-equipe-atividade]").map((e) => e.dataset.equipeAtividade)).toEqual(["eqAlfa", "eqBeta"]);
    // o espaço em volta do "+" vem do gap do CSS
    expect(texto("[data-tecnicos-atividade]")).toMatch(/^Alfa\s*\+\s*Beta/);
    expect(texto("[data-tecnicos-atividade]")).toContain("Ana (resp.), Bruno, Carla, Diego");
    expect($$("[data-ausente]").map((e) => e.textContent)).toEqual(["Diego"]);
  });

  it("o bloco 'Quem estava' mostra quem informou, as horas e quem não estava", async () => {
    respostas[`GET ${URL_PRESENTES}`] = { status: 200, corpo: RETRATO };
    await montar();
    await abrirAtividade();
    expect($("[data-presentes-atividade]")?.dataset.presentesInformado).toBe("sim");
    expect(texto("[data-presentes-origem]")).toMatch(/^Informado por Ana em /);
    expect($$("[data-pessoa-presente]").map((e) => `${e.dataset.pessoaPresente}:${e.dataset.presente}`)).toEqual(["tA:sim", "tB:sim", "tC:sim", "tD:nao"]);
    expect($$("[data-horas-presente]")).toHaveLength(3);
    expect(texto("[data-pessoa-presente=tD]")).toContain("não estava");
    expect(texto("[data-pessoa-presente=tA]")).toContain("(resp.)");
  });

  it("Corrigir abre as caixas com quem estava; Salvar envia PUT com os marcados e mostra o novo retrato", async () => {
    respostas[`GET ${URL_PRESENTES}`] = { status: 200, corpo: RETRATO };
    respostas[`PUT ${URL_PRESENTES}`] = {
      status: 200,
      corpo: { ...RETRATO, informadoPor: "Dono", pessoas: RETRATO.pessoas.map((p) => (p.id === "tB" ? { ...p, presente: false, horas: null } : p.id === "tD" ? { ...p, presente: true, horas: 3.5 } : p)) },
    };
    await montar();
    await abrirAtividade();
    await clicar($("[data-corrigir-presentes]"));
    const caixas = () => $$("[data-pessoa-presente] input[type=checkbox]") as HTMLInputElement[];
    expect(caixas().map((c) => c.checked)).toEqual([true, true, true, false]);
    await clicar(caixas()[1]);
    await clicar(caixas()[3]);
    await clicar($("[data-salvar-presentes]"));
    const put = chamadas.find((c) => c.metodo === "PUT");
    expect(put?.url).toBe(URL_PRESENTES);
    expect([...put!.corpo.tecnicoIds].sort()).toEqual(["tA", "tC", "tD"]);
    expect($("[data-salvar-presentes]")).toBeNull();
    expect($("[data-pessoa-presente=tB]")?.dataset.presente).toBe("nao");
    expect(texto("[data-presentes-origem]")).toMatch(/^Informado por Dono/);
  });

  it("recusa do servidor fica na tela, sem fechar a correção", async () => {
    respostas[`GET ${URL_PRESENTES}`] = { status: 200, corpo: RETRATO };
    respostas[`PUT ${URL_PRESENTES}`] = { status: 422, corpo: { erro: "Marque ao menos uma pessoa da atividade." } };
    await montar();
    await abrirAtividade();
    await clicar($("[data-corrigir-presentes]"));
    await clicar($("[data-salvar-presentes]"));
    expect(texto("[data-erro-presentes]")).toBe("Marque ao menos uma pessoa da atividade.");
    expect($("[data-salvar-presentes]")).toBeTruthy();
  });

  it("ainda não informado: avisa que contam todos", async () => {
    respostas[`GET ${URL_PRESENTES}`] = { status: 200, corpo: { ...RETRATO, informado: false, informadoEm: null, informadoPor: null, pessoas: RETRATO.pessoas.map((p) => ({ ...p, presente: true })) } };
    await montar(permissoesTotais(), { ...ATIVIDADE, presentesEm: null, presentes: [] } as any);
    expect($$("[data-ausente]")).toHaveLength(0);
    await abrirAtividade();
    expect(texto("[data-presentes-origem]")).toBe("Ainda não informado no app: contam todos os da atividade.");
  });

  it("empresa que não pergunta e nada informado: o bloco não aparece", async () => {
    respostas[`GET ${URL_PRESENTES}`] = { status: 200, corpo: { ...RETRATO, perguntar: false, informado: false, informadoEm: null, informadoPor: null } };
    await montar(permissoesTotais(), { ...ATIVIDADE, presentesEm: null, presentes: [] } as any);
    await abrirAtividade();
    expect(chamadas.some((c) => c.url === URL_PRESENTES)).toBe(true);
    expect($("[data-presentes-atividade]")).toBeNull();
  });

  it("sem OS › Editar: mostra quem estava, sem Corrigir", async () => {
    respostas[`GET ${URL_PRESENTES}`] = { status: 200, corpo: RETRATO };
    await montar(sem("ordens", "editar"));
    await abrirAtividade();
    expect($("[data-presentes-atividade]")).toBeTruthy();
    expect($("[data-corrigir-presentes]")).toBeNull();
  });
});
