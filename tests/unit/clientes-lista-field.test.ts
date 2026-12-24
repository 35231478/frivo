import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { ehOrdemDeVisita, ordenarPorAvaliacao, ordenarPorVisita, SEM_VISITAS, visitasPorCliente } from "@/lib/clientes/visitas";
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

  it("ordena pela média de avaliação; quem não tem nota fica no fim nas duas direções (linha 111)", () => {
    const m = new Map([["a", { media: 4.5 }], ["b", { media: 5 }], ["semNota", { media: null }]]);
    expect(ordenarPorAvaliacao(["semNota", "a", "sem", "b"], m, "desc")).toEqual(["b", "a", "semNota", "sem"]);
    expect(ordenarPorAvaliacao(["semNota", "a", "sem", "b"], m, "asc")).toEqual(["a", "b", "semNota", "sem"]);
    expect(lerOrdem({ ordem: "satisfacao", dir: "desc" }, ORDEM_CLIENTES)).toEqual({ campo: "satisfacao", dir: "desc" });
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
  it("cabeçalho como no Conta Azul (23/12): Importar, Imprimir, Exportar, Mais opções e Novo cadastro; Mais filtros e a faixa; sem Atualizar", () => {
    const ordem = ['rotulo: "Importar planilha"', 'rotulo: "Importar"', 'rotulo: "Imprimir"', "data-exportar-cadastros", "data-mapa-clientes", "<CabecalhoLista", "<BotoesTopo", "<MaisAcoes", 'rotulo="Novo cadastro"', "<MaisFiltros", "<FaixaQuantidade"];
    const pos = ordem.map((t) => topo.indexOf(t));
    expect(pos.every((p) => p >= 0)).toBe(true);
    expect([...pos].sort((a, b) => a - b)).toEqual(pos);
    expect(topo).not.toContain("data-atualizar-lista");
    expect(topo).toContain("<FiltrosAplicados");
  });
  it("os filtros vão para o menu Mais filtros; a situação é a faixa Ativo, Inativo e Todos (IN-20: os inativos voltam por ela)", () => {
    expect([...topo.matchAll(/id: "(ativo|inativo|todos)", rotulo: "(\w+)"/g)].map((m) => m[2])).toEqual(["Ativo", "Inativo", "Todos"]);
    expect(topo).not.toContain("Mostrar só os inativos");
    expect(topo).not.toMatch(/rquivad/);
    expect(pagina).not.toMatch(/FiltroCheckUrl|FiltroSelectUrl/);
  });
  it("no padrão, as colunas do Conta Azul com o Tipo; as visitas e a avaliação ficam no menu Colunas", () => {
    const ordem = ['titulo: "Nome"', 'titulo: "Tipo"', 'titulo: "CPF/CNPJ"', 'titulo: "E-mail"', 'titulo: "Telefone"', 'titulo: "Situação"', 'titulo: "Primeira visita"', 'titulo: "Última visita"', 'titulo: "Total de visitas"', 'titulo: "Média de avaliação"'];
    const pos = ordem.map((t) => pagina.indexOf(t));
    expect(pos.every((p) => p >= 0)).toBe(true);
    expect([...pos].sort((a, b) => a - b)).toEqual(pos);
    expect(pagina).toMatch(/titulo: "Média de avaliação", largura: 150, ordenar: "satisfacao", oculta: true \}/);
    for (const id of ["primeiraVisita", "ultimaVisita", "visitas"]) expect(pagina).toMatch(new RegExp(`id: "${id}"[^\\n]*oculta: true`));
    for (const id of ["email", "telefone", "situacao"]) expect(pagina).not.toMatch(new RegExp(`id: "${id}"[^\\n]*oculta: true`));
    // Colunas fica na barra da própria tabela (não no alto da tela)
    expect(pagina).not.toContain("slotColunas");
  });
  it("25 por página, com o rodapé das listas do operacional (linha 108)", () => {
    expect(pagina).toContain("lerPaginacao(sp, TAMANHO_OPERACIONAL)");
    expect(pagina).toMatch(/<PaginacaoUrl [^>]*estilo="field" padrao=\{TAMANHO_OPERACIONAL\}/);
  });
  it("a logo ou as iniciais ao lado do nome, sem ler a imagem na lista; o aviso de inadimplente não corta o nome (linha 110)", () => {
    expect(pagina.match(/<AvatarCliente /g)).toHaveLength(4);
    expect(pagina).toContain("omit: SEM_LOGO");
    expect(pagina).toContain("/api/clientes/${c.id}/logo?v=");
    expect(pagina).toContain("<SeloInadimplente curto />");
  });
});
