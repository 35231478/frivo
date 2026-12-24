/**
 * App do gestor no celular, segunda rodada (docs/varredura/app-gestor-mapa.md). Achados do robô
 * (tests/robo/app-gestor.mjs) conferidos no aparelho e corrigidos no ponto comum, sem mudar o computador.
 */
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";

const ler = (f: string) => readFileSync(path.join(process.cwd(), f), "utf8");

describe("barra de ações fixa dos cadastros no celular", () => {
  it("abaixo do lg encosta no fim da área rolável (o pb-24 do main já separa da barra de baixo)", () => {
    const css = ler("app/globals.css");
    expect(css).toMatch(/@media \(max-width: 1023\.98px\) \{\s*\.sticky\[data-barra-acoes\] \{ bottom: 0; \}\s*\}/);
    // o main do celular reserva o espaço da barra de baixo: é ele que o sticky desconta
    expect(ler("app/(dashboard)/layout.tsx")).toMatch(/<main[^>]*overflow-y-auto[^>]* pb-24 /);
  });

  it("as barras que a regra alcança: veículo e equipamento (lg:bottom-4 continua no computador)", () => {
    for (const f of ["components/forms/veiculo-form.tsx", "components/forms/equipamento-form.tsx"]) {
      expect(ler(f)).toMatch(/className="sticky bottom-20 lg:bottom-4 z-20" data-barra-acoes/);
    }
  });
});

describe("ficha sobre a lista (OS, orçamento) no iPhone instalado", () => {
  it("o painel soma a área segura no topo e embaixo; na impressão, sem espaço", () => {
    const c = ler("components/listagem/painel-sobre-lista.tsx");
    expect(c).toMatch(/data-painel-lista-conteudo/);
    expect(c).toMatch(/className="[^"]*p-4 sm:p-6 pt-\[calc\(1rem\+var\(--area-segura-topo\)\)\] sm:pt-\[calc\(1\.5rem\+var\(--area-segura-topo\)\)\] pb-\[calc\(1rem\+var\(--area-segura-baixo\)\)\] sm:pb-\[calc\(1\.5rem\+var\(--area-segura-baixo\)\)\][^"]*print:!p-0/);
  });
});

describe("chips de quem executa (nova OS, gerar OS, editar atividade) no celular", () => {
  const c = ler("components/os/seletor-tecnicos.tsx");
  it("o X de remover tem 44 px de toque abaixo do lg (no computador, o mesmo ícone de antes)", () => {
    expect(c).toMatch(/aria-label=\{`Remover \$\{t\?\.nome\}`\} className="p-0\.5 rounded text-ink-subtle hover:text-atrasado max-lg:min-w-11 max-lg:min-h-11 max-lg:-my-2 max-lg:-mr-1 max-lg:inline-flex max-lg:items-center max-lg:justify-center"/);
  });
  it("o Tornar responsável tem 44 px de altura de toque abaixo do lg", () => {
    expect(c).toMatch(/data-tornar-responsavel\s+className="text-\[11px\] font-medium px-1\.5 py-0\.5 rounded text-ink-muted hover:text-ink hover:bg-surface-alt max-lg:min-h-11 max-lg:-my-2 max-lg:inline-flex max-lg:items-center"/);
  });
  it("as linhas de chips ganham folga vertical abaixo do lg, para os toques não se cobrirem", () => {
    expect(c).toMatch(/<ul className="flex flex-wrap gap-1\.5 max-lg:gap-y-3" data-tecnicos-escolhidos>/);
  });
});

describe("ficha da OS e do orçamento no iPhone instalado", () => {
  it("OS: o painel soma a área segura no topo (o cabeçalho preso desconta só a margem) e no fim", () => {
    const c = ler("components/os/ficha/painel-os.tsx");
    expect(c).toMatch(/className="[^"]*p-4 sm:p-6 pt-\[calc\(1rem\+var\(--area-segura-topo\)\)\] sm:pt-\[calc\(1\.5rem\+var\(--area-segura-topo\)\)\] pb-\[calc\(1rem\+var\(--area-segura-baixo\)\)\] sm:pb-\[calc\(1\.5rem\+var\(--area-segura-baixo\)\)\][^"]*print:!p-0[^"]*"\s+data-painel-os-conteudo/);
  });
  it("orçamento: o topo branco desce abaixo do relógio e o conteúdo termina acima da barra de início", () => {
    const c = ler("components/orcamento/painel-orcamento.tsx");
    expect(c).toMatch(/<header className="shrink-0 flex max-sm:flex-wrap items-center gap-3 max-sm:gap-y-2 px-4 sm:px-6 py-3 pt-\[calc\(0\.75rem\+var\(--area-segura-topo\)\)\] bg-white border-b border-surface-border" data-topo-orcamento>/);
    expect(c).toMatch(/className="flex-1 overflow-y-auto overscroll-contain p-6 pb-\[calc\(1\.5rem\+var\(--area-segura-baixo\)\)\]" data-conteudo-orcamento/);
  });
});

describe("camadas de tela cheia e folhas que sobem, no iPhone instalado", () => {
  it("foto ampliada: Baixar e Fechar abaixo do relógio; a legenda acima da barra de início", () => {
    const c = ler("components/ui/lightbox.tsx");
    expect(c).toMatch(/"fixed inset-0 flex flex-col bg-ink\/95 pt-\[var\(--area-segura-topo\)\] pb-\[var\(--area-segura-baixo\)\]"/);
  });
  it("ações em massa: a folha que sobe no celular termina acima da barra de início (no sm+, janela no meio)", () => {
    const c = ler("components/acoes-massa/barra.tsx");
    // No padrão das janelas (lib/ui/janela.ts) só o corpo rola; o painel guarda o espaço da barra de início
    expect(c).toMatch(/"relative bg-white w-full rounded-t-card sm:rounded-card border border-surface-border shadow-elevated max-h-\[92vh\] flex flex-col overflow-hidden pb-\[var\(--area-segura-baixo\)\] sm:pb-0"/);
    expect(c).toMatch(/className="flex-1 min-h-0 overflow-y-auto overscroll-contain p-5 space-y-4" data-corpo-janela/);
  });
  it("solicitações da agenda: fim acima da barra de início; tela cheia (aceitando) abaixo do relógio; X com 44 px", () => {
    const c = ler("components/calendario/solicitacoes-gaveta.tsx");
    expect(c).toMatch(/"fixed z-50 bg-white flex flex-col shadow-2xl pb-\[var\(--area-segura-baixo\)\]"/);
    expect(c).toMatch(/aceitando \? "inset-0 h-\[100dvh\] rounded-none pt-\[var\(--area-segura-topo\)\]"/);
    expect(c).toMatch(/title="Fechar solicitações" className="p-1\.5 rounded-lg text-ink-muted hover:bg-surface-alt max-md:min-w-11 max-md:min-h-11 max-md:inline-flex max-md:items-center max-md:justify-center"/);
  });
});

describe("funil da lista de orçamentos no celular", () => {
  it("o Aguardando pedido desce para a linha de baixo e os quatro quadros do período ficam em duas linhas, à vista", () => {
    const c = ler("components/orcamento/orcamentos-periodo.tsx");
    // antes: o período ocupava a faixa e os contadores ficavam com 19 px (cortados, sem como tocar)
    expect(ler("components/listagem/linha-pesquisa.tsx")).toMatch(/\{depois && <div className="[^"]*max-sm:basis-full/);
    expect(ler("components/orcamento/topo-lista-orcamentos.tsx")).toContain("depois={atalhos}");
    expect(c).toContain("max-md:[&_[data-cards]]:grid-cols-2");
  });
});

describe("topo de Contas a pagar e Contas a receber no celular deitado", () => {
  for (const [f, titulo] of [["components/financeiro/contas-pagar-view.tsx", "Contas a pagar"], ["components/financeiro/contas-receber-view.tsx", "Contas a receber"]]) {
    it(`${titulo}: o título não corta; no celular em pé, tudo numa linha; entre md e lg os botões descem`, () => {
      const c = ler(f);
      // antes: sm:truncate cortava em "Contas a…" com o aparelho deitado (844 px, botões do computador ao lado)
      expect(c).toContain(`<h1 className="page-title min-w-0 lg:truncate">${titulo}</h1>`);
      expect(c).toMatch(/<div className="flex flex-wrap max-md:flex-nowrap items-center justify-between gap-3" data-topo-lista>/);
      // os botões do computador (que aparecem a partir de 768 px) também quebram linha em vez de passar da tela
      expect(c).toContain('<div className="flex flex-wrap max-md:flex-nowrap max-md:shrink-0 items-center justify-end gap-2 min-w-0 ml-auto print:hidden" data-topo-botoes>');
      expect(c).toContain('<div className="hidden md:flex flex-wrap items-center justify-end gap-2" data-botoes-topo>');
    });
  }

  it("Contas a receber: o Faturar o mês entra no Mais opções do celular, com a mesma permissão", () => {
    const c = ler("components/financeiro/contas-receber-view.tsx");
    const menu = c.slice(c.indexOf("data-menu-topo-celular"));
    expect(menu).toMatch(/\{podeFaturarMes && <ItemMenu id="faturar-mes" icone=\{Receipt\} href="\/financeiro\/faturar">Faturar o mês<\/ItemMenu>\}/);
  });
});

describe("DRE e Visão de caixa no celular", () => {
  it("a coluna Descrição fica estreita e quebra linha abaixo do sm, como no DRE por centro de custo (os meses aparecem)", () => {
    // antes: min-w-[260px] e whitespace-nowrap em toda largura; em 390 px a descrição tomava a tela e os meses ficavam fora
    for (const tela of ["dre-view", "fluxo-mensal-view"]) {
      const c = ler(`components/financeiro/${tela}.tsx`);
      expect(c, tela).toMatch(/<th [^\n]*className="sticky left-0 z-10 bg-surface-alt text-left px-3 py-2 max-sm:!min-w-40 sm:min-w-\[2\d0px\]">/);
      expect(c, tela).toContain("max-sm:max-w-40 max-sm:text-xs sm:whitespace-nowrap");
      expect([...c.matchAll(/<th scope="row" className=\{nome\(/g)].length, tela).toBeGreaterThanOrEqual(3);
    }
    // Recuo pequeno no celular (23/12): o texto fica à esquerda, não no meio da coluna
    const dre = ler("components/financeiro/dre-view.tsx");
    expect(dre).toContain("pl-4 sm:pl-8");
    expect(dre).toContain("pl-8 sm:pl-[4.25rem]");
  });
});

describe("ícone de ajuda da faixa de totais no celular", () => {
  it("abaixo do lg a área de toque (44 px) desce para dentro do card: a faixa que rola não corta a parte de cima nem a direita", () => {
    // antes: a área de 44 px em volta do ícone (top-1.5 right-2) passava 7 px acima do card e 5 px à direita do último,
    // e a faixa (overflow-x-auto) cortava: 9 de 16 pontos de toque caíam no botão
    const css = ler("app/globals.css");
    expect(css).toMatch(/@media \(max-width: 1023\.98px\) \{\s*\[data-faixa-resumo\] \[data-dica\]::before \{ inset: -6px -8px -20px -18px; \}\s*\}/);
    // o desenho fica igual: o ícone continua no canto do card
    expect(ler("components/listagem/faixa-resumo.tsx")).toContain('<span className="absolute top-1.5 right-2 print:hidden"><Dica');
  });
});

describe("Faturar o mês no celular", () => {
  const c = () => ler("components/financeiro/faturar-mes-view.tsx");
  it("a tabela cabe: abaixo do md o tipo vai para baixo do título e os valores não têm largura fixa (antes o card cortava o Valor)", () => {
    const s = c();
    expect(s).toContain('<td className="py-2.5 pr-3 w-28 text-xs text-ink-muted max-md:hidden">');
    expect(s).toMatch(/<span className="md:hidden block text-\[11px\] text-ink-muted" data-tipo-celular>/);
    expect(s).toContain('<td className="py-2.5 pr-3 md:w-36 2xl:w-48 text-right tabular-nums whitespace-nowrap max-md:hidden">');
    // 28ª volta: com o aviso do bloqueio o Valor ainda saía do card. A retenção vai para baixo do valor
    expect(s).toContain("<RetencaoNoCelular valor={linha.retencoes} />");
    expect(s).toContain("<RetencaoNoCelular valor={t.retencoes} />");
    expect(s).toContain('<td className="py-2.5 pr-4 md:w-36 2xl:w-[26rem] text-right tabular-nums font-medium whitespace-nowrap">');
    // sem a coluna do tipo, o nome do cliente e o resumo ocupam 1 coluna no celular e 2 no computador
    expect(s).toMatch(/<th className="py-3 pr-3 text-left font-semibold text-ink max-md:hidden" colSpan=\{2\}>\{nome\}<\/th>\s*<th className="py-3 pr-3 text-left font-semibold text-ink md:hidden">\{nome\}<\/th>/);
    expect(s).toMatch(/<td colSpan=\{2\} className="py-2\.5 pr-3 text-xs text-ink-muted max-md:hidden" data-resumo-cliente>\{resumoTexto\}<\/td>\s*<td className="py-2\.5 pr-3 text-xs text-ink-muted md:hidden">\{resumoTexto\}<\/td>/);
  });

  it("o rodapé quebra linha e o Gerar faturas fica à vista, na largura toda (antes ficava fora da tela)", () => {
    const s = c();
    expect(s).toContain('<div className="card flex items-center justify-between gap-6 px-5 py-3 shadow-lg max-md:flex-wrap max-md:gap-3 max-md:px-4">');
    expect(s).toContain('<div className="flex items-center gap-8 max-md:w-full max-md:flex-wrap max-md:gap-x-4 max-md:gap-y-2 max-md:justify-between">');
    expect(s).toMatch(/className="btn-primary inline-flex items-center gap-2 max-md:w-full max-md:justify-center" onClick=\{gerar\}/);
  });
});
