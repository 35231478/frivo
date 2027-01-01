// @vitest-environment happy-dom
/**
 * Veículo da equipe nas OS (25/12) — a pergunta na ficha da equipe e do colaborador: só aparece quando o veículo mudou e há
 * OS futura; vem marcada; vai junto do salvar; desmarcada, não vai. Sem Ordens de serviço › Editar, nem pergunta.
 * Na atividade sem veículo cuja equipe tem um: "Sem veículo nesta OS." com "Usar o padrão".
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { montarPermissoes, type Permissoes } from "@/lib/permissoes";
import { detalheLevarVeiculo, textoLevarVeiculo, textoVeiculoLevado, type VeiculoNasFuturas } from "@/lib/veiculos/veiculo-futuras";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
vi.setConfig({ testTimeout: 30_000 });
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: () => {}, refresh: () => {}, replace: () => {}, back: () => {} }),
  usePathname: () => "/equipes", useSearchParams: () => new URLSearchParams(),
}));
const avisos = vi.hoisted(() => ({ lista: [] as string[] }));
vi.mock("@/components/ui/avisos", async (original) => ({ ...(await original<object>()), toast: (t: string) => { avisos.lista.push(t); } }));

const VEICULOS = [
  { id: "vN", placa: "NOR1A11", modelo: "Strada", status: "ATIVO", equipe: { id: "eqA", nome: "Alfa" }, equipeId: "eqA" },
  { id: "vN2", placa: "NOR2A22", modelo: "Strada", status: "ATIVO", equipe: null, equipeId: null },
];
let futuras: VeiculoNasFuturas = { n: 0, grupos: [] };
const chamadas: { url: string; metodo: string; corpo: any }[] = [];
let root: Root | null = null;
let caixa: HTMLDivElement | null = null;
beforeEach(() => {
  chamadas.length = 0; avisos.lista = [];
  vi.stubGlobal("fetch", vi.fn(async (url: string, init?: RequestInit) => {
    const metodo = init?.method ?? "GET";
    chamadas.push({ url, metodo, corpo: init?.body ? JSON.parse(String(init.body)) : null });
    const corpo = url.includes("/veiculo-futuras") ? futuras : url.startsWith("/api/veiculos") ? VEICULOS : metodo === "PUT" ? { osVeiculo: " Veículo atualizado em 5 OS futuras." } : [];
    return new Response(JSON.stringify(corpo), { status: 200, headers: { "Content-Type": "application/json" } });
  }));
});
afterEach(() => { act(() => root?.unmount()); caixa?.remove(); root = null; caixa = null; document.body.innerHTML = ""; vi.unstubAllGlobals(); });
const esperar = () => act(async () => { for (let i = 0; i < 12; i++) await new Promise((r) => setTimeout(r, 0)); });
const $ = <T extends Element = HTMLElement>(sel: string) => document.querySelector(sel) as T | null;
const clicar = async (el: Element | null) => { expect(el, "elemento a clicar").toBeTruthy(); await act(async () => { (el as HTMLElement).click(); }); await esperar(); };

async function abrirEquipe(permissoes: Permissoes) {
  const [{ EquipeForm }, { PermissoesProvider }, { ModulosProvider }] = await Promise.all([
    import("@/components/forms/equipe-form"), import("@/components/providers/permissoes-provider"), import("@/components/providers/modulos-provider"),
  ]);
  caixa = document.createElement("div"); document.body.appendChild(caixa); root = createRoot(caixa);
  const form = createElement(EquipeForm, { initialData: { id: "eqA", nome: "Alfa", cor: "#0EA5E9", veiculos: [{ id: "vN" }], observacoes: "" } });
  await act(async () => { root!.render(createElement(PermissoesProvider as any, { role: "OPERADOR", permissoes }, createElement(ModulosProvider as any, { desligados: [] }, form))); });
  await esperar();
}
const TUDO = montarPermissoes({ equipes: ["visualizar", "gerenciar"], ordens: ["visualizar", "editar"] });
const veiculo = (placa: string) => $(`input[aria-label="Veículo ${placa}"]`);
const pergunta = () => $("[data-caixa-futuras=veiculo]");
const consultas = () => chamadas.filter((c) => c.url.includes("/veiculo-futuras")).map((c) => c.url);
/** Salvar e confirmar o desvínculo, quando a tela pergunta */
async function salvar() {
  await clicar($("[data-salvar-equipe]"));
  const sim = [...document.querySelectorAll("button")].find((b) => b.textContent?.includes("Sim, desvincular e salvar"));
  if (sim) await clicar(sim);
  return chamadas.find((c) => c.metodo === "PUT")!.corpo;
}

describe("Levar o veículo às OS futuras: os textos", () => {
  const g = (nome: string, n: number, placa: string | null) => ({ nome, n, placa });
  it("singular e plural; sem veículo novo, o texto é o de tirar; o detalhe diz a placa de cada um", () => {
    expect(textoLevarVeiculo({ n: 5, grupos: [g("Equipe Norte", 5, "NOR2A22")] })).toBe("Levar o veículo às 5 OS futuras não iniciadas");
    expect(textoLevarVeiculo({ n: 1, grupos: [g("Equipe Norte", 1, "NOR2A22")] })).toBe("Levar o veículo a 1 OS futura não iniciada");
    expect(textoLevarVeiculo({ n: 3, grupos: [g("Equipe Norte", 3, null)] })).toBe("Tirar o veículo das 3 OS futuras não iniciadas");
    expect(detalheLevarVeiculo({ n: 7, grupos: [g("Equipe Sul", 5, "NOR1A11"), g("Equipe Norte", 2, null)] })).toBe("Equipe Sul: 5 OS com NOR1A11. Equipe Norte: 2 OS sem veículo.");
    expect([textoVeiculoLevado(0), textoVeiculoLevado(1), textoVeiculoLevado(4)]).toEqual(["", " Veículo atualizado em 1 OS futura.", " Veículo atualizado em 4 OS futuras."]);
  });
});

describe("Ficha da equipe", () => {
  it("sem mudar o veículo, nada; trocou, a caixa vem marcada, vai no salvar e o aviso diz quantas", async () => {
    futuras = { n: 5, grupos: [{ nome: "Equipe Alfa", n: 5, placa: "NOR2A22" }] };
    await abrirEquipe(TUDO);
    expect(consultas()).toEqual([]); expect(pergunta()).toBeNull();
    await clicar(veiculo("NOR1A11")); await clicar(veiculo("NOR2A22"));
    expect(consultas().at(-1)).toBe("/api/equipes/eqA/veiculo-futuras?veiculos=vN2");
    expect(pergunta()!.textContent).toContain("Levar o veículo às 5 OS futuras não iniciadas");
    expect(pergunta()!.textContent).toContain("Equipe Alfa: 5 OS com NOR2A22.");
    expect(pergunta()!.querySelector("input")!.checked).toBe(true);
    expect(await salvar()).toMatchObject({ veiculoIds: ["vN2"], levarVeiculo: true });
    expect(avisos.lista).toEqual(["Equipe salva. Veículo atualizado em 5 OS futuras."]);
  });
  it("desmarcada, o veículo não vai; voltou ao que era, a pergunta some", async () => {
    futuras = { n: 5, grupos: [{ nome: "Equipe Alfa", n: 5, placa: "NOR2A22" }] };
    await abrirEquipe(TUDO);
    await clicar(veiculo("NOR2A22")); await clicar(veiculo("NOR2A22"));
    expect(pergunta()).toBeNull();
    await clicar(veiculo("NOR2A22")); await clicar(pergunta()!.querySelector("input"));
    expect(await salvar()).not.toHaveProperty("levarVeiculo");
  });
  it("sem OS futura, ou sem Ordens de serviço › Editar, nada aparece", async () => {
    futuras = { n: 0, grupos: [] };
    await abrirEquipe(TUDO);
    await clicar(veiculo("NOR2A22"));
    expect(consultas()).toHaveLength(1); expect(pergunta()).toBeNull();
    act(() => root?.unmount()); caixa?.remove(); chamadas.length = 0;
    futuras = { n: 5, grupos: [{ nome: "Equipe Alfa", n: 5, placa: "NOR2A22" }] };
    await abrirEquipe(montarPermissoes({ equipes: ["visualizar", "gerenciar"] }));
    await clicar(veiculo("NOR2A22"));
    expect(consultas()).toEqual([]); expect(pergunta()).toBeNull();
    expect(await salvar()).not.toHaveProperty("levarVeiculo");
  });
});

describe("Ficha do colaborador", () => {
  it("trocou o veículo padrão: a mesma caixa, embaixo do campo", async () => {
    futuras = { n: 2, grupos: [{ nome: "Rita Campos", n: 2, placa: "NOR2A22" }] };
    const [{ ColaboradorForm }, { PermissoesProvider }, { ModulosProvider }] = await Promise.all([
      import("@/components/forms/colaborador-form"), import("@/components/providers/permissoes-provider"), import("@/components/providers/modulos-provider"),
    ]);
    caixa = document.createElement("div"); document.body.appendChild(caixa); root = createRoot(caixa);
    const form = createElement(ColaboradorForm as any, { initialData: { id: "tRita", nome: "Rita Campos", cpf: "52998224725", telefone: "62999990000", tipo: "TECNICO_CAMPO", veiculoId: "vN", competencias: [], especialidades: [] } });
    await act(async () => { root!.render(createElement(PermissoesProvider as any, { role: "OPERADOR", permissoes: TUDO }, createElement(ModulosProvider as any, { desligados: [] }, form))); });
    await esperar();
    const aba = [...document.querySelectorAll("button")].find((b) => b.textContent?.includes("Dados profissionais"));
    await clicar(aba ?? null);
    const campo = $<HTMLSelectElement>('select[aria-label="Veículo padrão"]')!;
    expect(campo).toBeTruthy(); expect(consultas()).toEqual([]);
    await act(async () => { Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, "value")!.set!.call(campo, "vN2"); campo.dispatchEvent(new Event("change", { bubbles: true })); });
    await esperar();
    expect(consultas()).toEqual(["/api/tecnicos/tRita/veiculo-futuras?veiculoId=vN2"]);
    expect(pergunta()!.textContent).toContain("Levar o veículo às 2 OS futuras não iniciadas");
  });
});

describe("Atividade sem veículo", () => {
  const abrir = async (veiculos: unknown[], valor: object = { equipeId: "eqA", equipeIds: ["eqA"], tecnicoIds: ["t1"], responsavelId: "t1", veiculoId: null }) => {
    const [{ SeletorExecucao }, { ModulosProvider }] = await Promise.all([import("@/components/os/seletor-execucao"), import("@/components/providers/modulos-provider")]);
    caixa = document.createElement("div"); document.body.appendChild(caixa); root = createRoot(caixa);
    const mudou = vi.fn();
    const opcoes = { carregando: false, tecnicos: [{ id: "t1", nome: "Rita Campos", competenciaIds: [] }], equipes: [{ id: "eqA", nome: "Alfa", membroIds: ["t1"], liderId: "t1" }], veiculos, adicionarTecnico: () => {}, marcarCompetencia: () => {} };
    const el = createElement(SeletorExecucao as any, { opcoes, tipoOsId: "", valor, onChange: mudou });
    await act(async () => { root!.render(createElement(ModulosProvider as any, { desligados: [] }, el)); });
    await esperar();
    return mudou;
  };
  it("a equipe tem veículo: diz que falta nesta OS e oferece o da equipe", async () => {
    const mudou = await abrir(VEICULOS);
    expect($("[data-origem-veiculo]")!.textContent).toBe("Sem veículo nesta OS.Usar o padrão");
    await clicar($("[data-origem-veiculo] button"));
    expect(mudou.mock.calls.at(-1)![0]).toMatchObject({ equipeId: "eqA", veiculoId: "vN" });
  });
  it("ninguém escolhido ainda: sem frase embaixo; a explicação fica na ⓘ", async () => {
    await abrir(VEICULOS, { equipeId: null, equipeIds: [], tecnicoIds: [], responsavelId: null, veiculoId: null });
    expect($("[data-origem-veiculo]")).toBeNull();
    expect($("[data-seletor-veiculo] [data-dica]")).toBeTruthy();
  });
  it("a equipe não tem: o texto de antes, sem atalho", async () => {
    await abrir([]);
    expect($("[data-origem-veiculo]")!.textContent).toBe("A equipe não tem veículo vinculado (opcional).");
  });
});
