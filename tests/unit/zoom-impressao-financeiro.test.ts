/**
 * Zoom do navegador (80, 90, 110 e 125% em 1366 e 1920, menu solto e fixo) e impressão do financeiro: nada cortado nem
 * rolagem para o lado (docs/zoom, medida em docs/financeiro/auditoria-padrao-ca.md). As regras são de componente único
 * e de CSS; aqui fica o que garante cada uma.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const raiz = join(__dirname, "..", "..");
const ler = (arq: string) => readFileSync(join(raiz, arq), "utf8");
const css = ler("app/globals.css");

describe("impressão das listas (contas a receber e a pagar com todas as colunas)", () => {
  const print = css.slice(css.indexOf("[data-tabela-planilha] { table-layout: auto"));
  it("no papel a tabela ocupa a largura da folha: sem largura fixa de coluna nem largura mínima da tela", () => {
    expect(print.length).toBeGreaterThan(0);
    expect(print).toMatch(/\[data-tabela-planilha\] \{ table-layout: auto !important; width: 100% !important; min-width: 0 !important; \}/);
    expect(print).toMatch(/\[data-tabela-planilha\] col \{ width: auto !important; \}/);
  });
  it("o texto truncado na tela quebra linha no papel e a coluna presa não fica por cima das outras", () => {
    expect(print).toMatch(/\[data-tabela-planilha\] td \.truncate,\s*\[data-tabela-planilha\] td\.truncate \{ white-space: normal !important; overflow: visible !important; text-overflow: clip !important; \}/);
    expect(print).toMatch(/\[data-tabela-planilha\] th \.line-clamp-2 \{ -webkit-line-clamp: unset !important/);
    expect(print).toMatch(/\[data-presa\] \{ position: static !important/);
  });
});

describe("relatórios do financeiro no espaço apertado", () => {
  it("a página de relatório marca o conteúdo (data-pagina-relatorio) sem mudar o layout", () => {
    const layout = ler("app/(dashboard)/financeiro/relatorios/layout.tsx");
    expect(layout).toMatch(/className="contents" data-pagina-relatorio/);
    // 24/12: os do estoque também (o Giro e as Movimentações rolavam para o lado em 1280 e 1366)
    expect(ler("app/(dashboard)/estoque/relatorios/layout.tsx")).toMatch(/className="contents" data-pagina-relatorio/);
  });
  it("em 1920 a 1ª coluna mantém a largura dela (a quebra deixava as linhas mais altas); no estoque, o texto não quebra em 1280", () => {
    expect(css).toMatch(/@media \(max-width: 1919\.98px\) \{\s*\[data-pagina-relatorio\] table tbody tr > th:first-child \{ min-width: 11rem/);
    expect(css).toMatch(/\[data-pagina-relatorio="estoque"\] table td:not\(\.tabular-nums\) \{ white-space: nowrap; \}/);
  });
  it("em qualquer largura: menos respiro, o título da coluna quebra linha e o nome da 1ª coluna vai até 26rem", () => {
    expect(css).toMatch(/max-width: 26rem/);
    expect(css).toMatch(/\n\[data-pagina-relatorio\] table :is\(th, td\):not\(:first-child\) \{ padding-left: 0\.5rem/);
    expect(css).toMatch(/\[data-pagina-relatorio\] table thead th:not\(:first-child\) \{ white-space: normal; \}/);
    expect(css).toMatch(/\[data-pagina-relatorio\] table thead tr > th:first-child \{ min-width: 0; white-space: normal; \}/);
  });
  it("mais apertado (menu solto até 1300 px, menu fixo até 1560 px): a 1ª coluna desce a 8rem e o texto quebra", () => {
    expect(css).toMatch(/@media \(max-width: 1300px\) \{\s*\[data-pagina-relatorio\]/);
    expect(css).toMatch(/@media \(max-width: 1560px\) \{\s*body:has\(\[data-menu-lateral="aberto"\]\) \[data-pagina-relatorio\]/);
    // Os valores e as datas (tabular-nums) nunca quebram
    expect(css).toMatch(/\[data-pagina-relatorio\] table td:not\(\.tabular-nums\) \{ white-space: normal; \}/);
  });
  it("12 meses na mesma tabela: a 1ª coluna presa à esquerda e o Total preso à direita, como no Conta Azul", () => {
    expect(css).toMatch(/@media screen and \(min-width: 768px\) \{\s*\[data-total-preso\] \{ @apply bg-surface-alt; position: sticky; right: 0;/);
    // Previsto e Realizado: as duas colunas do Total, lado a lado
    expect(css).toMatch(/\[data-total-preso="realizado"\] \{ min-width: 7\.5rem; \}\s*\[data-total-preso="previsto"\] \{ right: 7\.5rem; \}/);
    for (const v of ["dre", "dre-centros", "fluxo-mensal", "categorias-mensal", "centros-analise"]) {
      // A DRE e o Fluxo mensal usam a moldura do relatório: a rolagem da tabela é dela
      const daMoldura = ["dre", "fluxo-mensal"].includes(v);
      const tela = ler(`components/financeiro/${v}-view.tsx`) + (daMoldura ? ler("components/relatorios/moldura-relatorio.tsx") : "");
      // O título e as células do Total
      expect(tela.match(/data-total-preso|\.\.\.\([^\n]*TOTAL_PRESO\)/g)?.length, v).toBeGreaterThanOrEqual(2);
      expect(tela, v).toMatch(/<th [^\n]*sticky left-0/);
      // a tabela rola de lado, direto ou pelo quadro do relatório com a Tela cheia
      expect(tela, v).toMatch(/useQuadroRelatorio\(|<MolduraRelatorio |overflow(-x)?-auto|\{\.\.\.quadro\.rolagem\}/);
    }
    expect(ler("components/relatorios/quadro-relatorio.tsx")).toMatch(/overflow-x-auto/);
  });
  it("o menu lateral expõe o estado que a regra do menu fixo lê", () => {
    expect(ler("components/layout/sidebar.tsx")).toMatch(/data-menu-lateral=\{variant === "desktop" \? \(flutuando \? "hover" : colapsada \? "recolhido" : "aberto"\)/);
  });
});

describe("faixa de resumo e listas no zoom", () => {
  it("a área de toque da ⓘ só cresce no dedo: no mouse ela não alarga a faixa de resumo (5 px para o lado)", () => {
    const dica = ler("components/ui/dica.tsx");
    expect(dica).toMatch(/className="alvo-dica /);
    expect(dica).not.toMatch(/-inset-\[13px\]/);
    expect(css).toMatch(/@media \(pointer: coarse\) \{ \.alvo-dica::before \{ inset: -13px; \} \}/);
  });
  it("o topo de Contas a receber e a pagar desce os botões para a linha de baixo em vez de empurrar a página", () => {
    for (const arq of ["components/financeiro/contas-receber-view.tsx", "components/financeiro/contas-pagar-view.tsx"]) {
      const v = ler(arq);
      expect(v).toMatch(/<div className="flex flex-wrap (?:max-md:flex-nowrap )?items-center justify-between gap-3" data-topo-lista>/);
      expect(v).toMatch(/className="flex flex-wrap (?:max-md:flex-nowrap max-md:shrink-0 )?items-center justify-end gap-2 min-w-0 ml-auto print:hidden" data-topo-botoes/);
      expect(v).toMatch(/className="hidden md:flex flex-wrap items-center justify-end gap-2" data-botoes-topo/);
    }
  });
  it("o rótulo da faixa de resumo quebra linha em vez de sair com reticências", () => {
    const f = ler("components/listagem/quadro-faixa.tsx");
    expect(f).toMatch(/"block text-xs text-ink-muted leading-tight \[overflow-wrap:anywhere\]"/);
    expect(f).not.toMatch(/truncate/);
  });
  it("cada lista diz o que sai primeiro quando nem encolhendo cabe", () => {
    expect(ler("components/financeiro/contas-receber-view.tsx")).toMatch(/id: "forma", titulo: "Forma de recebimento", largura: 184, ordenar: "forma", saiSemEspaco: 1/);
    expect(ler("components/financeiro/contas-pagar-view.tsx")).toMatch(/id: "pagamento",[^\n]*saiSemEspaco: 1/);
    expect(ler("components/financeiro/contas-financeiras-view.tsx")).toMatch(/id: "tipo", titulo: "Tipo de conta", largura: 130, saiSemEspaco: 1/);
    expect(ler("components/financeiro/competencia-view.tsx")).toMatch(/id: "origem",[^\n]*saiSemEspaco: 1/);
    expect(ler("app/(dashboard)/financeiro/custo-pessoal/page.tsx")).toMatch(/id: "hora", titulo: "Custo-hora",[^\n]*saiSemEspaco: 1/);
  });
  it("a coluna de ações dos cadastros cabe os ícones (32 px cada, mais 16 de respiro)", () => {
    expect(ler("components/cadastros/cadastro-padrao.tsx")).toMatch(/const larguraAcoes = Math\.max\(16 \+ nIcones \* 32, def\.excluivel \|\| acoesLinha \? 128 : 96\);/);
  });
});

describe("sem vão vazio acima da lista (24/12)", () => {
  it("Contas a receber e a pagar: o título na altura do das outras listas; no papel, o espaço fica", () => {
    expect(css).toContain("@media screen { [data-topo-lista] { margin-top: 0 !important; } }");
  });
  it("a aba que só filtra a lista não deixa o painel vazio embaixo", async () => {
    const { renderToStaticMarkup } = await import("react-dom/server"); const { createElement } = await import("react");
    const { Tabs } = await import("@/components/ui/tabs");
    const html = (children: () => React.ReactNode) => renderToStaticMarkup(createElement(Tabs, { tabs: [{ id: "a", label: "A" }], children }));
    expect(html(() => null)).not.toContain("pt-5");
    expect(html(() => "conteúdo")).toContain('<div class="pt-5">conteúdo</div>');
  });
});
