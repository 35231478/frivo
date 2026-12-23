import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { ehOrdemDeVisita, ordenarPorVisita, SEM_VISITAS, visitasPorCliente } from "@/lib/clientes/visitas";
import { pontosDoMapaDeClientes } from "@/lib/clientes/mapa";
import { lerOrdem } from "@/lib/listagem";
import { ORDEM_CLIENTES } from "@/lib/listas/ordenacao";

const d = (s: string) => new Date(`${s}T15:00:00Z`);

describe("visitas do cliente (Primeira visita, Última visita, Total de visitas)", () => {
  it("junta as atividades concluídas por cliente, pela conclusão ou, sem ela, pelo dia agendado", () => {
    const m = visitasPorCliente([
      { clienteId: "a", concluidaEm: d("2026-11-04"), dataAgendada: d("2026-11-03") },
      { clienteId: "a", concluidaEm: null, dataAgendada: d("2026-12-04") },
      { clienteId: "a", concluidaEm: d("2026-11-20"), dataAgendada: null },
      { clienteId: "b", concluidaEm: null, dataAgendada: null },
    ]);
    expect(m.get("a")).toEqual({ primeira: d("2026-11-04"), ultima: d("2026-12-04"), total: 3 });
    // sem data nenhuma: conta, mas as datas ficam vazias
    expect(m.get("b")).toEqual({ primeira: null, ultima: null, total: 1 });
    expect(m.get("c")).toBeUndefined();
    expect(SEM_VISITAS).toEqual({ primeira: null, ultima: null, total: 0 });
  });

  it("ordena por total, primeira e última visita; quem não tem visita fica no fim nas duas direções", () => {
    const m = visitasPorCliente([
      { clienteId: "a", concluidaEm: d("2026-11-01"), dataAgendada: null },
      { clienteId: "b", concluidaEm: d("2026-10-01"), dataAgendada: null },
      { clienteId: "b", concluidaEm: d("2026-12-01"), dataAgendada: null },
    ]);
    const ids = ["sem", "a", "b"];
    expect(ordenarPorVisita(ids, m, "visitas", "desc")).toEqual(["b", "a", "sem"]);
    // total 0 é um número: no crescente vem primeiro
    expect(ordenarPorVisita(ids, m, "visitas", "asc")).toEqual(["sem", "a", "b"]);
    expect(ordenarPorVisita(ids, m, "primeiraVisita", "asc")).toEqual(["b", "a", "sem"]);
    expect(ordenarPorVisita(ids, m, "primeiraVisita", "desc")).toEqual(["a", "b", "sem"]);
    expect(ordenarPorVisita(ids, m, "ultimaVisita", "desc")).toEqual(["b", "a", "sem"]);
    // empate: a ordem que veio (a do nome)
    expect(ordenarPorVisita(["x", "y"], new Map(), "ultimaVisita", "asc")).toEqual(["x", "y"]);
  });

  it("o endereço aceita as colunas de visita para ordenar", () => {
    expect(lerOrdem({ ordem: "visitas", dir: "desc" }, ORDEM_CLIENTES)).toEqual({ campo: "visitas", dir: "desc" });
    expect(ehOrdemDeVisita("primeiraVisita")).toBe(true);
    expect(ehOrdemDeVisita("ultimaVisita")).toBe(true);
    expect(ehOrdemDeVisita("nome")).toBe(false);
    expect(ehOrdemDeVisita(null)).toBe(false);
  });
});

describe("Mapa dos clientes", () => {
  const u = (o: Partial<Parameters<typeof pontosDoMapaDeClientes>[0][number]["unidades"][number]>) => ({
    id: "u", nome: "Sede", principal: true, logradouro: "Rua A", numero: "10", bairro: "Centro", cidade: "Goiânia", estado: "GO", latitude: -16.7, longitude: -49.2, ...o,
  });
  it("um ponto por local com coordenada; o cliente sem nenhum conta como fora do mapa", () => {
    const r = pontosDoMapaDeClientes([
      { id: "a", nome: "Alfa Ltda", nomeFantasia: "Alfa", unidades: [u({}), u({ id: "u2", nome: "Filial", principal: false, latitude: null })] },
      { id: "b", nome: "Beta", nomeFantasia: null, unidades: [u({ latitude: 0, longitude: 0 })] },
      { id: "c", nome: "Gama", nomeFantasia: null, unidades: [] },
    ]);
    expect(r.semCoordenada).toBe(2);
    expect(r.pontos).toEqual([{ clienteId: "a", cliente: "Alfa", local: "Sede", principal: true, endereco: "Rua A, 10 · Centro · Goiânia/GO", lat: -16.7, lng: -49.2 }]);
  });
});

describe("alto e colunas da lista de clientes como no Field", () => {
  const topo = readFileSync("components/clientes/topo-lista-clientes.tsx", "utf8");
  const pagina = readFileSync("app/(dashboard)/clientes/page.tsx", "utf8");
  it("cabeçalho padrão: Mais filtros, Mais ações (Importar, Exportar, Mapa) e Novo cadastro (tela única); sem Atualizar", () => {
    const ordem = ['rotulo: "Importar planilha"', "data-exportar-clientes", "data-mapa-clientes", "<CabecalhoLista", "<MaisFiltros", "<MaisAcoes", 'rotulo="Novo cadastro"'];
    const pos = ordem.map((t) => topo.indexOf(t));
    expect(pos.every((p) => p >= 0)).toBe(true);
    expect([...pos].sort((a, b) => a - b)).toEqual(pos);
    expect(topo).not.toContain("data-atualizar-lista");
    expect(topo).toContain("<FiltrosAplicados");
  });
  it("os filtros vão para a gaveta, com Inativos (IN-20: os inativos voltam por ele)", () => {
    expect(topo).toMatch(/label: "Inativos", params: \["inativos"\]/);
    expect(topo).toContain("Mostrar só os inativos");
    expect(topo).not.toMatch(/rquivad/);
    expect(pagina).not.toMatch(/FiltroCheckUrl|FiltroSelectUrl/);
  });
  it("colunas Primeira visita, Última visita, Total de visitas e Média de avaliação no padrão", () => {
    const ordem = ['titulo: "Nome"', 'titulo: "CPF/CNPJ"', 'titulo: "Primeira visita"', 'titulo: "Última visita"', 'titulo: "Total de visitas"', 'titulo: "Média de avaliação"'];
    const pos = ordem.map((t) => pagina.indexOf(t));
    expect(pos.every((p) => p >= 0)).toBe(true);
    expect([...pos].sort((a, b) => a - b)).toEqual(pos);
    expect(pagina).toMatch(/titulo: "Média de avaliação", largura: 150 \}/);
    // Colunas fica na barra da própria tabela (não no alto da tela)
    expect(pagina).not.toContain("slotColunas");
  });
});
