/**
 * Relatórios (docs/financeiro/relatorios.md): a página única dos relatórios, no desenho do Conta Azul. Só entra o que o
 * Frivo tem e abre de verdade; cada relatório só aparece para quem pode abrir a tela dele, com o módulo ligado.
 */
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { catalogoRelatorios, hrefManutencoes, modulosDoCatalogo, relatoriosFavoritos, relatoriosVisiveis, URL_RELATORIOS } from "@/lib/financeiro/relatorios";
import type { Permissoes } from "@/lib/permissoes";

const RAIZ = path.resolve(__dirname, "../..");
const ler = (f: string) => readFileSync(path.join(RAIZ, f), "utf8");
const ligado = () => true;
const ids = (gs: { relatorios: { id: string }[] }[]) => gs.flatMap((g) => g.relatorios.map((r) => r.id));

describe("O catálogo", () => {
  const cat = catalogoRelatorios(2026);

  it("os grupos na ordem do Conta Azul, só os que o Frivo tem (a DRE pela competência, no ano de hoje), e o Serviços do operacional no fim", () => {
    expect(cat.map((g) => g.nome)).toEqual(["DRE", "Fluxo de caixa", "Visão de caixa", "Análise financeira", "Vendas", "Compras", "Estoque", "Pessoal", "Serviços"]);
    expect(cat[0].relatorios.map((r) => [r.id, r.href, r.modo])).toEqual([
      ["dre", "/financeiro/relatorios/dre?ano=2026", "pagina"],
      // 21/12, item 1: a DRE por centro de custo (o resultado por obra), no mesmo grupo
      ["dre-centro-custo", "/financeiro/relatorios/dre-centro-custo", "pagina"],
    ]);
    expect(cat[2].relatorios.map((r) => [r.id, r.href, r.modo])).toEqual([
      ["visao-de-caixa", "/financeiro/relatorios/visao-de-caixa?ano=2026", "pagina"],
      ["visao-caixa-centro", "/financeiro/relatorios/dre-centro-custo?regime=caixa", "pagina"],
    ]);
  });

  it("Manutenções de contratos abre o relatório do Contratos, vindo da página (a seta volta para ela), com a permissão do Contratos", () => {
    const r = cat.find((g) => g.id === "servicos")!.relatorios[0];
    expect(r).toMatchObject({ id: "manutencoes", nome: "Manutenções de contratos", href: "/contratos/relatorio?voltar=relatorios", modo: "pagina" });
    expect(r.exige).toEqual({ modulo: "contratos", permissao: ["contratos", "visualizar"] });
    expect(hrefManutencoes({ mes: 3, ano: 2026, deRelatorios: true })).toBe("/contratos/relatorio?mes=3&ano=2026&voltar=relatorios");
    expect(hrefManutencoes({ mes: 3, ano: 2026 })).toBe("/contratos/relatorio?mes=3&ano=2026");
    expect(modulosDoCatalogo()).toContain("contratos");
  });

  it("Cumprimento de prazos abre a tela das OS vindo da página (a seta volta para ela), com Relatórios › Visualizar e a porta das OS", () => {
    const r = cat.find((g) => g.id === "servicos")!.relatorios.find((x) => x.id === "cumprimento-prazos")!;
    expect(r).toMatchObject({ nome: "Cumprimento de prazos", href: "/ordens/cumprimento?voltar=relatorios", modo: "pagina" });
    expect(r.exige).toEqual({ modulo: "relatorios", permissao: ["relatorios", "visualizar"], entrar: "ordens" });
    const pagina = ler("app/(dashboard)/ordens/cumprimento/page.tsx");
    // Virou a aba Prazos dos Relatórios do Operacional: o endereço antigo leva para lá, com a volta
    expect(pagina).toMatch(/hrefAba\("prazos", comMesPadrao\(sp, new Date\(\)\)\)/);
    expect(pagina).toContain("&voltar=relatorios");
    expect(ler("app/(dashboard)/relatorios/page.tsx")).toMatch(/sp\.voltar === "relatorios" && !soPrazos && \(\s*<Link href=\{URL_RELATORIOS\}/);
    // Nesta aba, a volta vem no topo comum dos relatórios
    expect(ler("components/relatorios-operacional/relatorios-client.tsx")).toContain('<CabecalhoRelatorio id="cumprimento-prazos"');
    expect(modulosDoCatalogo()).toContain("relatorios");
  });

  it("linhas 728 e 729: a etiqueta de cada relatório é o grupo do catálogo, e Inadimplentes tem um nome só", () => {
    const visao = readFileSync("components/financeiro/dre-view.tsx", "utf8").match(/grupo=\{p\.base === "competencia" \? "([^"]+)" : "([^"]+)"\}/)!;
    const grupoDe = (id: string) => catalogoRelatorios(2026).find((g) => g.relatorios.some((r) => r.id === id))!.nome;
    expect([visao[1], visao[2]]).toEqual([grupoDe("dre"), grupoDe("visao-de-caixa")]);
    const tela = readFileSync("components/financeiro/inadimplentes-view.tsx", "utf8").match(/NOME_TELA = "([^"]+)"/)![1];
    expect(catalogoRelatorios(2026).flatMap((g) => g.relatorios).find((r) => r.id === "inadimplentes")!.nome).toBe(tela);
  });

  it("Inadimplentes abre a página dela, primeira da Análise financeira, com a permissão do receber", () => {
    const g = cat.find((x) => x.id === "analise-financeira")!;
    expect(g.relatorios[0]).toMatchObject({ id: "inadimplentes", nome: "Inadimplentes", href: "/financeiro/relatorios/inadimplentes", modo: "pagina" });
    expect(g.relatorios[0].exige).toEqual({ modulo: "financeiro", permissao: ["financeiro", "contasReceber"] });
  });

  it("cada relatório tem nome, uma linha de descrição e um destino que existe no Frivo", () => {
    for (const r of cat.flatMap((g) => g.relatorios)) {
      expect(r.nome.length).toBeGreaterThanOrEqual(3);
      expect(r.descricao).toMatch(/\.$/);
      expect(r.descricao).not.toMatch(/\n/);
      const rota = r.href.split("?")[0];
      const arquivo = rota.startsWith("/api/") ? `app${rota}/route.ts` : `app/(dashboard)${rota}/page.tsx`;
      expect(existsSync(path.join(RAIZ, arquivo)), `${r.id}: ${arquivo}`).toBe(true);
    }
  });

  it("o Fluxo mensal abre no ano de hoje; a Relação de contas é uma tela só; a relação de lançamentos no caixa abre na tela", () => {
    const todos = Object.fromEntries(cat.flatMap((g) => g.relatorios).map((r) => [r.id, r]));
    expect(todos["fluxo-mensal"].href).toBe("/financeiro/fluxo-caixa?visao=mensal&ano=2026");
    // Como o CA: um relatório só para o receber e o pagar (não mais os dois PDFs)
    expect(todos["relacao-contas"]).toMatchObject({ nome: "Relação de contas a receber/pagar", href: "/financeiro/relatorios/relacao-contas", modo: "pagina" });
    expect(todos.retencoes).toMatchObject({ nome: "Retenções na fonte", href: "/financeiro/relatorios/retencoes", modo: "pagina" });
    expect(todos["relacao-receber"]).toBeUndefined();
    expect(todos["relacao-pagar"]).toBeUndefined();
    expect(todos["relacao-lancamentos"]).toMatchObject({ nome: "Relação de lançamentos no caixa", href: "/financeiro/relatorios/consulta?modelo=relacao-lancamentos", modo: "pagina" });
    expect(todos["fluxo-diario"].modo).toBe("pagina");
  });
});

describe("Quem vê o quê", () => {
  it("o administrador vê todos", () => {
    expect(ids(relatoriosVisiveis(2026, { permissoes: {}, role: "ADMIN" }, ligado))).toHaveLength(49);
  });

  it("cada relatório segue a permissão da tela de destino; grupo vazio some", () => {
    const so = (p: Permissoes) => ids(relatoriosVisiveis(2026, { permissoes: p, role: "USUARIO" }, ligado));
    // A Relação de contas abre com o receber OU o pagar (a tela mostra só o lado que a pessoa pode ver)
    expect(so({ financeiro: { contasReceber: true } })).toEqual([
      "inadimplentes", "baixas", "categorias-situacao", "centros-situacao", "relacao-contas", "posicao-contas", "vencimento-grafico", "vendedores-situacao", "retencoes", "vendas-clientes", "vendas-vendedores",
      "vendas-relacao", "vendas-mes", "servicos-prestados", "servicos-detalhe", "cliente-servico", "produtos-vendidos", "produtos-detalhe", "produtos-vendedor", "situacao-contratos",
    ]);
    // O CMV mostra o custo de compra: só para quem vê custo
    expect(ids(relatoriosVisiveis(2026, { permissoes: {}, role: "ADMIN" }, ligado))).toContain("cmv");
    expect(so({ financeiro: { visualizar: true } })).toEqual(["baixas-pagar", "categorias-situacao", "centros-situacao", "relacao-contas", "posicao-contas", "vencimento-grafico", "compras-categorias", "compras-produtos", "compras-notas", "compras-fornecedor", "compras-itens"]);
    // A Situação dos orçamentos: Orçamentos › Visualizar e a porta do Financeiro (a tela fica em /financeiro)
    expect(so({ orcamentos: { visualizar: true }, financeiro: { visualizar: true } })).toEqual(["baixas-pagar", "categorias-situacao", "centros-situacao", "relacao-contas", "posicao-contas", "vencimento-grafico", "situacao-orcamentos", "compras-categorias", "compras-produtos", "compras-notas", "compras-fornecedor", "compras-itens"]);
    expect(so({ orcamentos: { visualizar: true } })).toEqual([]);
    expect(so({ financeiro: { fluxoCaixa: true } })).toEqual(["dre", "dre-centro-custo", "fluxo-diario", "fluxo-mensal", "visao-de-caixa", "visao-caixa-centro", "analise-categorias", "categorias-mensal", "analise-centros", "lancamentos-centros", "relacao-lancamentos", "margem"]);
    expect(so({ financeiro: { medicoes: true } })).toEqual(["faturamento-contratos"]);
    // Frente E, item 8: os Impostos por nota seguem a central de notas (Financeiro › Fiscal, módulo Fiscal)
    expect(so({ financeiro: { fiscal: true } })).toEqual(["impostos-notas"]);
    // 16/12: o Custo de pessoal saiu do menu e abre daqui, com a mesma porta (Financeiro › Folha)
    expect(so({ financeiro: { folha: true } })).toEqual(["custo-pessoal"]);
    expect(so({ estoque: { visualizar: true } })).toEqual(["posicao-estoque", "giro-abc", "curva-abc", "movimentacoes-estoque"]);
    expect(so({ contratos: { visualizar: true } })).toEqual(["manutencoes"]);
    // O Cumprimento de prazos fica em /ordens: precisa também entrar nas OS (a porta do middleware)
    expect(so({ relatorios: { visualizar: true }, ordens: { visualizar: true } })).toEqual(["cumprimento-prazos"]);
    expect(so({ relatorios: { visualizar: true } })).toEqual([]);
    expect(so({ ordens: { visualizar: true } })).toEqual([]);
    expect(relatoriosVisiveis(2026, { permissoes: { financeiro: { contasReceber: true } }, role: "USUARIO" }, ligado).map((g) => g.id)).toEqual(["analise-financeira", "vendas"]);
  });

  it("módulo desligado na empresa tira o relatório dele", () => {
    const semEstoque = relatoriosVisiveis(2026, { permissoes: {}, role: "ADMIN" }, (m) => m !== "estoque");
    expect(ids(relatoriosVisiveis(2026, { permissoes: {}, role: "ADMIN" }, (m) => m !== "fiscal"))).not.toContain("impostos-notas");
    expect(semEstoque.map((g) => g.id)).not.toContain("estoque");
    // Frente E, item 12: o giro e as movimentações saem junto; as compras são do Financeiro e ficam
    expect(ids(semEstoque)).not.toContain("giro-abc");
    expect(ids(semEstoque)).toContain("compras-categorias");
    const semRelatorios = relatoriosVisiveis(2026, { permissoes: {}, role: "ADMIN" }, (m) => m !== "relatorios");
    expect(ids(semRelatorios)).not.toContain("cumprimento-prazos");
    const semContratos = relatoriosVisiveis(2026, { permissoes: {}, role: "ADMIN" }, (m) => m !== "contratos");
    expect(ids(semContratos)).not.toContain("manutencoes");
    // Sem os dois módulos, o grupo Serviços some
    const semServicos = relatoriosVisiveis(2026, { permissoes: {}, role: "ADMIN" }, (m) => m !== "contratos" && m !== "relatorios");
    expect(semServicos.map((g) => g.id)).not.toContain("servicos");
  });

  it("os favoritos na ordem marcada, sem o que a pessoa não vê mais", () => {
    const gs = relatoriosVisiveis(2026, { permissoes: { financeiro: { fluxoCaixa: true } }, role: "USUARIO" }, ligado);
    expect(relatoriosFavoritos(gs, ["analise-categorias", "relacao-pagar", "fluxo-diario", "sumiu"]).map((r) => r.id))
      .toEqual(["analise-categorias", "fluxo-diario"]);
  });
});

describe("Os módulos consultados", () => {
  // Um módulo fora da consulta vira undefined, e `!== false` o trataria como ligado: o relatório apareceria com ele
  // desligado e o clique iria para "sem permissão". A página e os personalizados consultam a lista do catálogo.
  it("a lista traz todo módulo que o catálogo exige", () => {
    expect(modulosDoCatalogo().sort()).toEqual(["contratos", "estoque", "financeiro", "fiscal", "folha", "orcamentos", "relatorios"]);
  });

  it("módulo desligado na consulta tira o relatório dele", () => {
    const desligado = (m: string) => Object.fromEntries(modulosDoCatalogo().map((x) => [x, x !== m]));
    const visiveis = (m: string) => { const mapa = desligado(m); return ids(relatoriosVisiveis(2026, { permissoes: {}, role: "ADMIN" }, (x) => mapa[x] !== false)); };
    expect(visiveis("fiscal")).not.toContain("impostos-notas");
    expect(visiveis("orcamentos")).not.toContain("situacao-orcamentos");
    expect(visiveis("folha")).not.toContain("custo-pessoal");
  });

  it("a página e os personalizados consultam a lista do catálogo, sem lista própria", () => {
    for (const f of ["app/(dashboard)/financeiro/relatorios/page.tsx", "lib/financeiro/relatorios-personalizados-server.ts"]) {
      expect(ler(f)).toMatch(/mapaDeModulos\(u\.empresaId, modulosDoCatalogo\(\)\)/);
    }
  });
});

describe("Onde a página aparece", () => {
  it("a página confere o módulo, filtra pelo usuário e manda para sem permissão quem não vê nenhum", () => {
    const src = ler("app/(dashboard)/financeiro/relatorios/page.tsx");
    expect(src).toMatch(/exigirModuloNaPagina\("financeiro"\)/);
    expect(src).toMatch(/relatoriosVisiveis\(anoBR\(\), u,/);
    expect(src).toMatch(/if \(grupos\.length === 0\) redirect\("\/sem-permissao"\)/);
  });

  it("menu lateral, lista de páginas e o item Relatórios financeiros nos Relatórios ▾", () => {
    expect(URL_RELATORIOS).toBe("/financeiro/relatorios");
    expect(ler("components/layout/sidebar.tsx")).toMatch(/href: "\/financeiro\/relatorios", icone: BarChart3, label: "Relatórios"/);
    expect(ler("lib/navegacao/paginas-painel.ts")).toContain('"/financeiro/relatorios"');
    for (const f of ["extrato-view", "competencia-view", "contas-receber-view", "contas-pagar-view"]) {
      expect(ler(`components/financeiro/${f}.tsx`), f).toMatch(/<ItemMenu id="relatorios-financeiros" icone=\{\w+\} href=\{URL_RELATORIOS\}>Relatórios financeiros<\/ItemMenu>/);
    }
  });

  it("a estrela guarda o favorito (a mesma rota das preferências) e o grupo abre e fecha", () => {
    const src = ler("components/financeiro/relatorios-view.tsx");
    expect(src).toMatch(/useFiltrosFavoritos\(TELA_FAVORITOS\)/);
    expect(src).toMatch(/aria-expanded=\{aberto\}/);
    expect(src).toMatch(/<EstrelaDaLista id=\{r\.id\}/);
    expect(ler("components/financeiro/estrela-da-lista.tsx")).toMatch(/data-favoritar-relatorio=\{id\}/);
  });
});
