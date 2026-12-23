import { readFileSync } from "node:fs";
import { createElement as h } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { larguraEmEm, tamanhoQueCabe } from "@/lib/ui/valor-que-cabe";
import { ValorQueCabe } from "@/components/ui/valor-que-cabe";
import { useQuadroRelatorio } from "@/components/relatorios/quadro-relatorio";

/** App do gestor no celular: relatórios e painel do financeiro, topo do Extrato e telas de impressão */
const ler = (c: string) => readFileSync(c, "utf8");
const FIN = "components/financeiro/";

function Quadro({ aberto }: { aberto?: boolean }) {
  const q = useQuadroRelatorio({ titulo: "DRE 2026", ...(aberto !== undefined && { niveis: { algumAberto: aberto, expandir: () => {}, recolher: () => {} } }) });
  return h("div", q.cartao, q.barra, h("div", q.rolagem, h("table")));
}

describe("relatório largo no celular: uma tabela só, com Recolher e Tela cheia", () => {
  it.each(["dre-centros-view", "categorias-mensal-view", "posicao-contas-view", "vendas-clientes-view"])("%s usa o quadro comum", (tela) => {
    const s = ler(`${FIN}${tela}.tsx`);
    expect(s).toContain("useQuadroRelatorio({");
    const n = s.split("{...quadro.cartao}").length - 1;
    expect(n).toBeGreaterThan(0);
    expect(s.split("{quadro.barra}").length - 1).toBe(n);
    expect(s.split("{...quadro.rolagem}").length - 1).toBe(n);
  });

  it.each(["dre-centros-view"])("%s: os níveis recolhem pela barra do quadro", (tela) => {
    expect(ler(`${FIN}${tela}.tsx`)).toMatch(/useQuadroRelatorio\(\{[^\n]*niveis: \{ algumAberto/);
  });

  it.each(["dre-view", "fluxo-mensal-view"])("%s usa a moldura do relatório, com os níveis e a tela cheia em qualquer largura", (tela) => {
    expect(ler(`${FIN}${tela}.tsx`)).toMatch(/<MolduraRelatorio [\s\S]*niveis=\{\{ tudoAberto/);
    const moldura = ler("components/relatorios/moldura-relatorio.tsx");
    for (const parte of ["data-expandir-tudo", "data-tela-cheia", "fixed inset-0 !m-0", 'max-h-[72dvh]', "useTelaCheia("]) expect(moldura).toContain(parte);
    // A camada (Esc e voltar do aparelho saem) é a mesma de todos os relatórios
    expect(ler("components/relatorios/usar-tela-cheia.ts")).toContain("abrirCamada({ fechar: sair })");
    expect(moldura).toMatch(/CABECALHO_PRESO = "sticky top-0/);
  });

  it("a barra só existe abaixo do computador e a rolagem fica dentro da tabela, com o cabeçalho preso", () => {
    const html = renderToStaticMarkup(h(Quadro, { aberto: true }));
    expect(html).toMatch(/class="[^"]*lg:hidden[^"]*" data-barra-quadro/);
    expect(html).toContain("overflow-x-auto");
    expect(html).toContain("max-lg:max-h-[70dvh]");
    expect(html).toContain("thead]:sticky");
    expect(html).toContain('data-recolher="recolher"');
    expect(html).toContain("Tela cheia");
    expect(renderToStaticMarkup(h(Quadro, { aberto: false }))).toContain('data-recolher="expandir"');
    expect(renderToStaticMarkup(h(Quadro))).not.toContain("data-recolher");
  });

  it("a primeira coluna é estreita e quebra linha no celular (eram 323 de 346 px na DRE)", () => {
    expect(ler(`${FIN}dre-view.tsx`)).toContain("max-sm:!min-w-40 sm:min-w-[260px]");
    expect(ler(`${FIN}fluxo-mensal-view.tsx`)).toContain("max-sm:!min-w-40 sm:min-w-[220px]");
    for (const v of ["dre-centros-view"]) {
      const dre = ler(`${FIN}${v}.tsx`);
      expect(dre).toContain("max-sm:!min-w-40 sm:min-w-[260px]");
      // O recuo é do bloco (vale para todas as linhas do texto), e o botão não centraliza o texto que quebra
      expect(dre).toContain("max-sm:block max-sm:pl-4 sm:pl-[1.375rem]");
      expect(dre.match(/gap-1\.5 max-sm:gap-0\.5 text-left/g)).toHaveLength(2);
    }
    expect(ler(`${FIN}categorias-mensal-view.tsx`)).toMatch(/w-36 sm:w-auto sm:min-w-\[11rem\]/);
  });
});

describe("Exportar dentro do menu do celular", () => {
  it.each(["contas-receber", "contas-pagar", "extrato", "competencia"])("%s baixa por link: trocar o endereço era cancelado ao fechar o menu", (v) => {
    const s = ler(`${FIN}${v}-view.tsx`);
    expect(s).toMatch(/baixarPeloLink\(`\/api\/[^`]*exportar/);
    expect(s).not.toMatch(/location\.href = `\/api\/[^`]*exportar/);
  });
  it("despesas-campo: o link do Exportar é de baixar", () => {
    expect(ler(`${FIN}despesas-campo-view.tsx`)).toMatch(/(exportar[^>]*`\} download>|href=\{exportar\} download )/);
  });
  it.each(["dre", "fluxo-diario", "fluxo-mensal", "analise-categorias", "inadimplentes"])("%s: o Exportar é o menu dos relatórios, com planilha e CSV de baixar", (v) => {
    expect(ler(`${FIN}${v}-view.tsx`)).toMatch(/<ExportarRelatorio |<MolduraRelatorio [\s\S]*exportar=\{/);
    expect(ler("components/relatorios/exportar-relatorio.tsx").match(/href=\{href\("(xlsx|csv)"\)\} download/g)).toHaveLength(2);
  });
});

describe("tela cheia no celular", () => {
  it("encosta no alto da tela: a margem da lista (space-y) não sobra por cima", () => {
    expect(ler("components/relatorios/quadro-relatorio.tsx")).toMatch(/max-lg:fixed max-lg:inset-0[^"]*max-lg:!m-0/);
  });
});

describe("Relação de contas no celular", () => {
  const s = ler(`${FIN}relacao-contas-view.tsx`);
  it("a tela cheia não depende da API do navegador, que o iPhone não tem", () => {
    expect(s).toContain("useTelaCheiaCelular");
    expect(s).toMatch(/ehCelular\(\)\) alternarCelular\(\)/);
    expect(s).toContain("QUADRO_NA_TELA_TODA");
  });
  it("a primeira coluna fica presa no cabeçalho, nas linhas e no total", () => {
    expect(s).toMatch(/PRESA = "max-lg:sticky max-lg:left-0/);
    expect(s.split("PRESA").length - 1).toBeGreaterThanOrEqual(5);
  });
  it("a descrição tem largura para ler e no máximo duas linhas no celular", () => {
    expect(s).toContain('i === 1 && "min-w-[17rem] sm:min-w-[18rem]"');
    expect(s.match(/max-sm:line-clamp-2 sm:truncate/g)).toHaveLength(2);
  });
  it("a lista de cada nível cabe na largura da tela (tinha 384 px fixos)", () => {
    expect(s).toContain("max-sm:w-[calc(100vw-1rem)]");
    expect(s).toContain("max-sm:max-h-[calc(100dvh-1rem)]");
  });
});

describe("valor grande no cartão estreito", () => {
  it("encolhe até caber e nunca cresce", () => {
    expect(larguraEmEm("R$ 189.453.074,91")).toBeGreaterThan(larguraEmEm("R$ 1.234,56"));
    expect(tamanhoQueCabe("R$ 1.234,56")).toMatch(/^min\(1em, calc\(100cqi \/ [\d.]+\)\)$/);
    expect(larguraEmEm("")).toBe(1);
  });
  it("o cartão é a medida e o valor fica inteiro numa linha", () => {
    const html = renderToStaticMarkup(h(ValorQueCabe, { texto: "R$ 189.453.074,91" }));
    expect(html).toContain("container-type:inline-size");
    expect(html).toContain("whitespace-nowrap");
    expect(html).toContain("R$ 189.453.074,91");
  });
  it.each(["components/dashboard/valores.tsx", "components/relatorios/cabecalho-relatorio.tsx", `${FIN}inadimplentes-view.tsx`])("%s usa a peça", (f) => {
    expect(ler(f)).toContain("<ValorQueCabe");
  });
});

describe("Extrato, Fluxo de caixa diário e impressão no celular", () => {
  it("topo do Extrato: o Nova à vista e o resto no Mais opções", () => {
    const s = ler(`${FIN}extrato-view.tsx`);
    const menu = s.slice(s.indexOf("data-menu-topo-celular"), s.indexOf("data-botoes-topo"));
    expect(s).toMatch(/className="md:hidden" data-menu-topo-celular/);
    expect(s).toMatch(/className="hidden md:contents" data-botoes-topo/);
    for (const id of ["fluxo-mensal", "relatorios-financeiros", "exportar", "imprimir", "importar-planilha"]) expect(menu).toContain(`id="${id}"`);
  });
  it("cartão do Extrato e da Competência: a descrição e o nome quebram a linha em vez de cortar", () => {
    const s = ler(`${FIN}resumo-lancamento.tsx`);
    expect(s).toContain("md:truncate text-ink max-md:break-words");
    expect(s).not.toMatch(/className="(min-w-0 )?truncate/);
  });
  it("cartões de inadimplentes: o nome do cliente não é cortado", () => {
    const s = ler(`${FIN}inadimplentes-view.tsx`);
    for (const lista of ["data-cartoes-inadimplentes", "data-cartoes-resolvidas"]) {
      const i = s.indexOf(lista);
      expect(s.slice(i, s.indexOf("</ul>", i))).not.toContain("truncate");
    }
  });
  it("cartão do dia: rótulo inteiro, sem reticências", () => {
    const s = ler(`${FIN}fluxo-diario-view.tsx`);
    expect(s).not.toMatch(/<dt className="[^"]*truncate/);
    expect(s).toContain("COLUNAS.filter((c) => b.d[c.id])");
  });
  it("relatório da OS, recibo e proposta começam abaixo do relógio do iPhone", () => {
    expect(ler("app/(impressao)/layout.tsx")).toContain("<AreaSeguraDoCliente>");
    expect(ler("components/public/area-segura.tsx")).toContain("--area-segura-topo");
  });
});
