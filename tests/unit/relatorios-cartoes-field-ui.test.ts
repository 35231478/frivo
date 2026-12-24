// @vitest-environment happy-dom
/** Relatórios do operacional como no Field: ordem, cor e nome dos cartões, a variação do veículo e o pódio. */
import { afterEach, describe, expect, it, vi } from "vitest";
import { createElement as h } from "react";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";

vi.mock("next/navigation", () => ({ useRouter: () => ({ push() {}, replace() {}, refresh() {} }), usePathname: () => "/relatorios/operacional", useSearchParams: () => new URLSearchParams() }));
import { AbaVeiculos } from "@/components/relatorios-operacional/aba-veiculos";
import { AbaPontuacao } from "@/components/relatorios-operacional/aba-pontuacao";
import { AbaDespesas } from "@/components/relatorios-operacional/aba-despesas";
import { COR_CARTAO } from "@/components/relatorios-operacional/cores";
import { PermissoesProvider } from "@/components/providers/permissoes-provider";
import { diasAnteriores, textoVariacao } from "@/lib/relatorios-operacional/variacao";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
let raiz: Root | null = null, tela: HTMLElement;
const abrir = async (no: any, role = "ADMIN") => {
  tela = document.createElement("div"); document.body.append(tela); raiz = createRoot(tela);
  await act(async () => raiz!.render(h(PermissoesProvider, { role, permissoes: {}, children: no } as any)));
};
afterEach(async () => { await act(async () => raiz?.unmount()); raiz = null; tela?.remove(); });
const serie: any = { porMes: false, pontos: [] };
const cartao = (id: string) => tela.querySelector<HTMLElement>(`[data-cartao="${id}"]`)!;

describe("a variação ante o período anterior", () => {
  it("compara com a mesma quantidade de dias logo antes", () => {
    expect(diasAnteriores({ de: "2026-12-18", ate: "2026-12-24" })).toEqual({ de: "2026-12-11", ate: "2026-12-17" });
    expect(diasAnteriores({ de: "2026-03-01", ate: "2026-03-01" })).toEqual({ de: "2026-02-28", ate: "2026-02-28" });
    expect(diasAnteriores({ de: "2026-03-01", ate: null })).toBeNull();
    expect(diasAnteriores(null)).toBeNull();
  });
  it("escreve o sinal e não divide por zero", () => {
    expect(textoVariacao(12, 10)).toBe("+20% ante o anterior");
    expect(textoVariacao(5, 10)).toBe("-50% ante o anterior");
    expect(textoVariacao(10, 10)).toBe("0% ante o anterior");
    expect(textoVariacao(5, 0)).toBeUndefined();
    expect(textoVariacao(5, null)).toBeUndefined();
    expect(textoVariacao(null, 5)).toBeUndefined();
  });
});

describe("Veículos", () => {
  const painel: any = { emUso: 2, parados: 3, manutencao: 1, total: 6, usos: 4, horas: 6, km: 120, anterior: { horas: 4, km: 100 }, serie, veiculos: [] };
  it("os disponíveis têm nome e cor, e o tempo e os quilômetros mostram a variação", async () => {
    await abrir(h(AbaVeiculos, { painel, sp: {} }));
    expect(cartao("vei-parados").textContent).toContain("Disponíveis");
    expect(cartao("vei-parados").querySelector<HTMLElement>("[data-valor]")!.getAttribute("style")).toContain(COR_CARTAO.bom);
    expect(tela.textContent).toContain("+50% ante o anterior");
    expect(tela.textContent).toContain("+20% ante o anterior");
  });
  it("Histórico de viagens abre no período e no veículo da tela, só para quem vê Veículos e OS", async () => {
    await abrir(h(AbaVeiculos, { painel, sp: { veiculoId: "v1", mes: "2026-11", tecnicoId: "t1" } }));
    expect(tela.querySelector("[data-ver-viagens]")!.getAttribute("href")).toBe("/veiculos/viagens?mes=2026-11&veiculo=v1");
    await act(async () => raiz!.unmount()); tela.remove();
    await abrir(h(AbaVeiculos, { painel, sp: {} }));
    expect(tela.querySelector("[data-ver-viagens]")!.getAttribute("href")).toBe("/veiculos/viagens?periodo=7d");
    await act(async () => raiz!.unmount()); tela.remove();
    await abrir(h(AbaVeiculos, { painel, sp: {} }), "OPERADOR");
    expect(tela.querySelector("[data-ver-viagens]")).toBeNull();
  });

  it("no celular, as listas de uso e de custo por veículo têm título", async () => {
    const grupos = { combustivel: 100, pedagio: 0, manutencao: 0, documentos: 0 };
    await abrir(h(AbaVeiculos, { sp: {}, painel: {
      ...painel, veiculos: [{ id: "v1", placa: "ABC1D23", modelo: "Fiat Fiorino", dias: 2, horas: 3, usado: true }],
      custos: { veiculos: [{ id: "v1", placa: "ABC1D23", modelo: "Fiat Fiorino", grupos, total: 100, km: null, porKm: null }], grupos, total: 100, aprovar: { quantas: 0, valor: 0 }, semConta: { quantas: 0, valor: 0 } },
    } as any }));
    expect(tela.querySelector("[data-cartao-veiculo]")!.parentElement!.textContent).toMatch(/^Uso por veículo/);
    expect(tela.querySelector("[data-cartao-custo-veiculo]")!.parentElement!.textContent).toMatch(/^Custo por veículo/);
  });
});

it("Pontuação: 1º, 2º e 3º na leitura, com o primeiro no centro da tela larga", async () => {
  const l = (posicao: number, nome: string) => ({ id: `t${posicao}`, posicao, nome, foto: null, percentual: 100 - posicao, pontos: 9, maximo: 10, formularios: 1 });
  await abrir(h(AbaPontuacao, { painel: { temAvaliado: true, linhas: [l(1, "Ana Fictícia"), l(2, "Beto Fictício"), l(3, "Caio Fictício")] } as any, sp: {} }));
  const podio = [...tela.querySelectorAll("[data-podio]")];
  expect(podio.map((x) => x.getAttribute("data-podio"))).toEqual(["t1", "t2", "t3"]);
  expect(podio.map((x) => x.className.match(/sm:order-(\d)/)![1])).toEqual(["2", "1", "3"]);
});

it("Despesas vazia diz que não há despesa", async () => {
  const z = { quantas: 0, valor: 0 };
  await abrir(h(AbaDespesas, { painel: { total: z, reembolsadas: z, pendentes: z, empresa: z, aguardando: 0, orcamentos: { quantos: 0, valor: 0 }, porTipo: [], porColaborador: [] } as any, sp: {} }));
  expect(tela.textContent).toContain("Nenhuma despesa no período.");
});
