import { describe, expect, it } from "vitest";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

/**
 * Os dois jeitos de filtrar, um por módulo (decisão do Edione, 23/12):
 *  - Operacional, como no Field: o botão "Filtrar" abre a gaveta com busca, estrela e Salvos (BotaoFiltros/GavetaFiltros).
 *  - Financeiro, Vendas, Compras, Estoque e os cadastros, como no Conta Azul: "Mais filtros" abre o MENU com os nomes; o
 *    escolhido abre o campo, vale na hora e vira etiqueta com × (MaisFiltros/BarraFiltros). Sem painel e sem Aplicar.
 * A tela nova escolhe pelo módulo dela; nenhuma usa os dois.
 */
const FIELD = /<(BotaoFiltros|GavetaFiltros|FiltrarAtividades)\b/;
const CONTA_AZUL = /<(MaisFiltros|BarraFiltros)\b/;

const PASTAS_FIELD = [
  "app/(dashboard)/ordens", "app/(dashboard)/equipamentos", "app/(dashboard)/veiculos", "app/(dashboard)/colaboradores",
  "app/(dashboard)/qrcodes", "app/(dashboard)/pmoc", "app/(dashboard)/projetos",
  "components/ordens", "components/atividades", "components/calendario", "components/contratos", "components/equipamentos",
  "components/colaborador", "components/veiculos", "components/ocorrencias", "components/mapa", "components/linha-do-tempo",
  "components/arts", "components/prazos",
];
const PASTAS_CONTA_AZUL = [
  "app/(dashboard)/financeiro", "app/(dashboard)/orcamentos", "app/(dashboard)/estoque", "app/(dashboard)/clientes", "app/(dashboard)/compras",
  "components/financeiro", "components/fiscal", "components/compras", "components/estoque", "components/orcamento", "components/clientes",
];

const arquivos = (pasta: string): string[] =>
  readdirSync(pasta, { recursive: true }).map(String).filter((f) => f.endsWith(".tsx")).map((f) => join(pasta, f));
const comMarca = (pastas: string[], marca: RegExp) => pastas.flatMap(arquivos).filter((f) => marca.test(readFileSync(f, "utf8")));

describe("dois jeitos de filtrar, um por módulo", () => {
  it("o operacional usa Filtrar e a gaveta; nada de Mais filtros", () => {
    expect(comMarca(PASTAS_FIELD, CONTA_AZUL)).toEqual([]);
    expect(comMarca(PASTAS_FIELD, FIELD).length).toBeGreaterThan(8);
  });

  it("Financeiro, Vendas, Compras e Clientes usam Mais filtros; nada de gaveta", () => {
    expect(comMarca(PASTAS_CONTA_AZUL, FIELD)).toEqual([]);
    expect(comMarca(PASTAS_CONTA_AZUL, CONTA_AZUL).length).toBeGreaterThan(8);
  });

  it("nenhuma tela mistura os dois", () => {
    const mistura = ["app", "components"].flatMap(arquivos).filter((f) => {
      const s = readFileSync(f, "utf8");
      return FIELD.test(s) && CONTA_AZUL.test(s);
    });
    expect(mistura).toEqual([]);
  });

  it("cada jeito tem um componente só: o nome do botão é escrito em um lugar", () => {
    const escreve = (texto: RegExp) => ["app", "components"].flatMap(arquivos).filter((f) => texto.test(readFileSync(f, "utf8").replace(/\/\*[\s\S]*?\*\/|\/\/.*$/gm, ""))).sort();
    expect(escreve(/\/>\s*Filtrar\s*[{<]/)).toEqual(["components/listagem/gaveta-filtros.tsx"]);
    // A janela "Buscar lançamento" da conciliação, a DRE e os relatórios no celular não são listas: o botão delas só mostra as opções que já estão na tela
    expect(escreve(/>\s*Mais filtros\s*[{<]/)).toEqual(["components/financeiro/conciliacao/buscar-lancamento.tsx", "components/financeiro/dre-view.tsx", "components/listagem/mais-filtros.tsx", "components/relatorios/mais-filtros-celular.tsx"]);
  });

  it("Mais filtros abre o menu com os nomes: nada de painel, de rascunho nem de Aplicar filtros", () => {
    const todos = ["app", "components"].flatMap(arquivos);
    expect(todos.filter((f) => /painel-filtros["']|Aplicar filtros/.test(readFileSync(f, "utf8")))).toEqual([]);
    const menu = readFileSync("components/listagem/mais-filtros.tsx", "utf8");
    expect(menu).toContain('aria-haspopup="menu"');
    expect(menu).toContain('role="menuitem"');
    // A barra do Financeiro e o botão das outras listas montam o mesmo menu
    expect(readFileSync("components/listagem/barra-filtros.tsx", "utf8")).toContain("<BotaoMaisFiltros");
    expect(menu.match(/<BotaoMaisFiltros/g)).toHaveLength(1);
  });
});
