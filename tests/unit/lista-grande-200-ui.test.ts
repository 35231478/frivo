// @vitest-environment happy-dom
/**
 * As telas com 200 equipamentos em 12 lojas: o app abre só a loja do próximo, o portal mostra 25 por vez, o relatório diz
 * a loja de cada "Sala 01" e a impressão espera todas as fotos.
 */
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import type { EquipamentoTela } from "@/lib/tecnico/offline/tipos";
import type { EquipamentoPortal } from "@/lib/portal/equipamentos";
import type { PlanoPortal } from "@/lib/pmoc-portal-server";

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn(), push: vi.fn(), replace: vi.fn() }), usePathname: () => "/portal/equipamentos", useSearchParams: () => new URLSearchParams() }));
vi.mock("@/lib/pmoc-portal-server", () => ({ LABEL_SITUACAO_PORTAL: { VIGENTE: "Vigente" } }));

let raiz: Root | null = null;
beforeAll(() => { (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true; });
beforeEach(() => { window.sessionStorage.clear(); window.history.replaceState(null, "", "/"); });
afterEach(async () => { await act(async () => { raiz?.unmount(); }); raiz = null; document.body.innerHTML = ""; vi.useRealTimers(); vi.restoreAllMocks(); });
async function montar(el: React.ReactElement) {
  const div = document.createElement("div"); document.body.appendChild(div);
  await act(async () => { raiz = createRoot(div); raiz.render(el); });
  return div;
}
const todos = (d: Element, s: string) => [...d.querySelectorAll<HTMLElement>(s)];
const clicar = async (el: Element | null | undefined) => { expect(el).toBeTruthy(); await act(async () => { (el as HTMLElement).click(); }); };

const eq = (i: number) => ({
  equipamento: { id: `e${i}`, titulo: `Sala ${Math.floor(i / 12) + 1}`, descricao: "Split", tag: null, local: null, marca: null, setor: null, ambiente: `Sala ${Math.floor(i / 12) + 1}`, unidade: `Loja ${i % 12 + 1}`, capacidade: null, tipo: null },
}) as unknown as EquipamentoTela;
const LOJAS = Array.from({ length: 200 }, (_, i) => eq(i));

describe("app do colaborador", () => {
  const lista = async (props: Record<string, unknown>) => {
    const { ListaPorBloco, CartaoEquipamento } = await import("@/components/tecnico/cartao-equipamento");
    return montar(createElement(ListaPorBloco, { itens: LOJAS, feitos: () => 2, ...props, children: (e: { equipamento: never }) => createElement(CartaoEquipamento, { equipamento: e.equipamento }) } as never));
  };
  it("abre só a loja do próximo equipamento; as outras abrem no toque", async () => {
    const d = await lista({ atual: "e3" });
    const abertos = () => todos(d, '[data-grupo-bloco][data-aberto="true"]').map((g) => g.dataset.grupoLocal);
    expect(todos(d, "[data-grupo-bloco]")).toHaveLength(12);
    expect(abertos()).toEqual(["Loja 4"]);
    expect(todos(d, "[data-item-bloco]")).toHaveLength(17);
    expect(d.querySelector('[data-grupo-local="Loja 1"] [data-rotulo-bloco]')?.textContent).toBe("Loja 1 · 2 de 17");
    await clicar(d.querySelector('[data-grupo-local="Loja 1"] [data-abrir-grupo]'));
    expect(abertos()).toEqual(["Loja 1", "Loja 4"]);
    await clicar(d.querySelector('[data-grupo-local="Loja 4"] [data-abrir-grupo]'));
    expect(abertos()).toEqual(["Loja 1"]);
  });
  it("na pesquisa, todos os grupos ficam abertos", async () => {
    const d = await lista({ aberta: true });
    expect(todos(d, "[data-item-bloco]")).toHaveLength(200);
    expect(todos(d, "[data-abrir-grupo]")).toHaveLength(0);
  });
  it("OS de até 25 equipamentos continua toda aberta", async () => {
    const d = await lista({ itens: LOJAS.slice(0, 25) });
    expect(todos(d, "[data-item-bloco]")).toHaveLength(25);
    expect(todos(d, "[data-abrir-grupo]")).toHaveLength(0);
  });
});

describe("portal", () => {
  const equipamentos = LOJAS.map(({ equipamento: e }, i) => ({
    id: e.id, nome: e.titulo, local: e.unidade, localId: e.unidade, setor: null, tipo: "Split", marca: null, modelo: null, capacidade: null, numeroSerie: null, tag: null, etiqueta: null,
    foto: null, ultima: null, proxima: null, situacao: "SEM_PROGRAMACAO", pmoc: null, aparelho: null, i,
  })) as unknown as EquipamentoPortal[];
  it("equipamentos: 25 por vez, guardado na URL, e a pesquisa volta ao começo", async () => {
    const { EquipamentosPortal } = await import("@/components/portal/equipamentos-portal");
    const d = await montar(createElement(EquipamentosPortal, { equipamentos, empresaNome: "Polar" }));
    const cartoes = () => todos(d, "[data-cartoes-equipamentos] [data-equipamento-portal]").length;
    expect(cartoes()).toBe(25);
    expect(d.textContent).toContain("Mostrando 25 de 200");
    await clicar(d.querySelector("[data-ver-mais]"));
    expect(cartoes()).toBe(50);
    expect(window.location.search).toContain("lotes=2");
    await act(async () => {
      const campo = d.querySelector<HTMLInputElement>('input[aria-label="Pesquisar equipamento"]')!;
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(campo, "Sala"); campo.dispatchEvent(new Event("input", { bubbles: true }));
    });
    expect(cartoes()).toBe(25);
    expect(window.location.search).not.toContain("lotes");
  });
  it("agrupado por local, o cabeçalho diz o total da loja, e não só o que aparece", async () => {
    const { EquipamentosPortal } = await import("@/components/portal/equipamentos-portal");
    const d = await montar(createElement(EquipamentosPortal, { equipamentos, empresaNome: "Polar", inicial: { agrupar: "1" } }));
    expect(todos(d, "[data-grupo-local] h2").map((h) => h.textContent)).toEqual(["Loja 1 17", "Loja 2 17"]);
  });
  it("visitas programadas: a próxima primeiro e 25 por vez", async () => {
    const { ChamadosPortal } = await import("@/components/portal/chamados-portal");
    const visita = (i: number) => ({ id: `o${i}`, numero: `OS-${i}`, natureza: "visita", status: "AGENDADA", servico: "Manutenção preventiva", descricao: "", onde: ["Loja 1"], localId: "l1",
      estado: { tom: "neutro", rotulo: "Agendada" }, visita: new Date(Date.UTC(2027, 0, 144 - i, 11)).toISOString(), visitaPassou: false, aberto: "2026-12-23T00:00:00.000Z" });
    const d = await montar(createElement(ChamadosPortal, { chamados: Array.from({ length: 143 }, (_, i) => visita(i)) as never, podeAbrir: true }));
    const linhas = todos(d, "ul [data-chamado-portal]").map((l) => l.dataset.chamadoPortal);
    expect(linhas).toHaveLength(25);
    expect(linhas.slice(0, 2)).toEqual(["o142", "o141"]);
    expect(d.textContent).toContain("Mostrando 25 de 143");
    // Todas na mesma hora: pelo local, com o número em ordem
    const mesmaHora = [10, 2, 1].map((n) => ({ ...visita(0), id: `l${n}`, onde: [`Loja ${n}`] }));
    const e = await montar(createElement(ChamadosPortal, { chamados: mesmaHora as never, podeAbrir: true }));
    expect(todos(e, "ul [data-chamado-portal]").map((l) => l.dataset.chamadoPortal)).toEqual(["l1", "l2", "l10"]);
  });
  const plano = (n: number) => ({
    id: `p${n}`, nome: `PMOC Loja ${n}`, unidadeNome: `Loja ${n}`, situacao: "VIGENTE", dataInicio: "2026-12-23", dataExpiracao: "2027-12-22", rtNome: null, rtCrea: null, rtRegistroUf: null, rtRnp: null,
    artNumero: "1", temArt: false, meses: [], feitas: [], proximas: [{ data: "2027-01-25", numero: "OS-9" }], laudos: [], soDocumento: false,
  }) as unknown as PlanoPortal;
  it("documentos: com mais de 3 planos, uma linha por plano com o que pede atenção à vista", async () => {
    const { PmocDoPortal } = await import("@/components/portal/pmoc-portal");
    const d = await montar(createElement(PmocDoPortal, { planos: [1, 2, 3, 4].map(plano) }));
    const linhas = todos(d, "[data-plano-recolhido]");
    expect(linhas).toHaveLength(4);
    expect(linhas.every((l) => !(l as HTMLDetailsElement).open)).toBe(true);
    expect(linhas[0].querySelector("[data-avisos-plano]")?.textContent).toContain("Sem arquivo da ART · Sem laudo do ar");
    expect(linhas[0].querySelector("summary")?.textContent).toContain("Próxima manutenção 25/01/2027");
  });
  it("com até 3 planos, nada muda", async () => {
    const { PmocDoPortal } = await import("@/components/portal/pmoc-portal");
    const d = await montar(createElement(PmocDoPortal, { planos: [1, 2, 3].map(plano) }));
    expect([todos(d, "[data-plano-recolhido]").length, todos(d, "[data-plano-portal]").length]).toEqual([0, 3]);
  });
});

describe("contrato com 12 planos", () => {
  const planos = (n: number) => Array.from({ length: n }, (_, i) => ({ id: `p${i}`, nome: `PMOC Loja ${i + 1}`, dataExpiracao: "2027-12-22" }));
  it("nenhum cronograma é buscado até o plano ser aberto", async () => {
    const buscar = vi.fn((..._a: unknown[]) => new Promise<Response>(() => {})); vi.stubGlobal("fetch", buscar);
    const { PainelCronograma } = await import("@/components/contratos/acompanhamento-contrato");
    const d = await montar(createElement(PainelCronograma, { planos: planos(12) }));
    expect(todos(d, "[data-cronograma-plano]")).toHaveLength(12);
    expect(buscar).not.toHaveBeenCalled();
    await clicar(d.querySelector('[data-cronograma-plano="p4"] [data-abrir-cronograma]'));
    expect(buscar.mock.calls.map((c) => String(c[0])).every((u) => u.includes("/p4"))).toBe(true);
    expect(buscar).toHaveBeenCalled();
    expect(d.querySelector('[data-cronograma-plano="p4"] [data-editar-cronograma]')?.getAttribute("href")).toBe("/pmoc/p4?aba=cronograma");
    vi.unstubAllGlobals();
  });
});

describe("impressão do relatório", () => {
  const foto = () => { const i = document.createElement("img"); Object.defineProperty(i, "complete", { value: false }); document.body.appendChild(i); return i; };
  it("espera todas as fotos antes de abrir a impressão, e o limite recomeça a cada foto", async () => {
    vi.useFakeTimers();
    const { AutoPrint } = await import("@/components/orcamento/auto-print");
    const imprimiu = vi.fn(); window.print = imprimiu;
    const fotos = [foto(), foto(), foto()];
    const d = await montar(createElement(AutoPrint));
    await act(async () => { await vi.advanceTimersByTimeAsync(700); });
    expect(d.textContent).toContain("Carregando fotos: 0 de 3");
    for (const f of fotos.slice(0, 2)) await act(async () => { await vi.advanceTimersByTimeAsync(15_000); f.dispatchEvent(new Event("load")); });
    expect(d.textContent).toContain("Carregando fotos: 2 de 3");
    expect(imprimiu).not.toHaveBeenCalled();
    await act(async () => { fotos[2].dispatchEvent(new Event("load")); await vi.advanceTimersByTimeAsync(10); });
    expect(imprimiu).toHaveBeenCalledTimes(1);
  });
  it("a rede parou: depois de 20 s sem foto nova, imprime o que veio", async () => {
    vi.useFakeTimers();
    const { AutoPrint } = await import("@/components/orcamento/auto-print");
    const imprimiu = vi.fn(); window.print = imprimiu;
    foto();
    await montar(createElement(AutoPrint));
    await act(async () => { await vi.advanceTimersByTimeAsync(20_000); });
    expect(imprimiu).not.toHaveBeenCalled();
    await act(async () => { await vi.advanceTimersByTimeAsync(1_000); });
    expect(imprimiu).toHaveBeenCalledTimes(1);
  });
});

describe("relatório ao cliente", () => {
  it("OS em várias lojas: o equipamento diz a loja, e as lojas saem uma depois da outra", async () => {
    const { blocosAtendidos } = await import("@/lib/relatorio-os/dados");
    const equip = (id: string, loja: string, sala: string | null) => ({ feito: true, equipamento: { id, tipo: "SPLIT", marca: "M", modelo: "S", numeroSerie: null, patrimonio: null, nome: null, capacidade: null, setor: null, localizacao: sala, unidade: { nome: loja } } });
    const ativ = (eqs: unknown[]) => [{ id: "a", titulo: "Preventiva", status: "CONCLUIDA", equipamentos: eqs, respostas: [], respostasEquipamento: [], respostasChecklist: [], fotosAtendimento: [], fotos: [], anexos: [], adicionais: [] }] as never;
    const { blocos } = blocosAtendidos(ativ([equip("1", "Loja 10", "Sala 01"), equip("2", "Loja 2", "Sala 01"), equip("3", "Loja 2", null)]), null);
    expect(blocos.map((b) => [b.local.complemento, b.local.principal])).toEqual([["Loja 2", "Sala 01"], ["Loja 2", blocos[1].titulo], ["Loja 10", "Sala 01"]]);
    const uma = blocosAtendidos(ativ([equip("1", "Matriz", "Sala 01"), equip("2", "Matriz", "Sala 02")]), "Matriz").blocos;
    expect(uma.map((b) => b.local.complemento)).toEqual([null, null]);
  });
});
