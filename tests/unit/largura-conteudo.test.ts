/**
 * Largura máxima do conteúdo (16/12): Financeiro 1606px como o CA; no Operacional, como o Field, listas na largura
 * toda e formulários, detalhes, Painel e configurações com os mesmos 1606px do financeiro. Uma regra só, pelo caminho da rota.
 */
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import {
  FORMULARIO, LARGURA_MAXIMA, SUBROTAS_LIMITADAS, SUBROTAS_LISTA, larguraDoConteudo, segmentosDoEndereco,
} from "@/lib/layout/largura-conteudo";

const de = (endereco: string) => larguraDoConteudo(segmentosDoEndereco(endereco));

describe("largura do conteúdo por módulo", () => {
  it("os limites medidos: 1606px no Financeiro (ds-container do CA) e os mesmos 1606px no Operacional (uma largura só, 22/12)", () => {
    expect(LARGURA_MAXIMA).toEqual({ financeiro: 1606, limitada: 1606 });
  });

  it("todo o Financeiro fica com o limite do CA: listas, formulários, relatórios e o painel", () => {
    for (const e of ["/financeiro", "/financeiro/contas-receber", "/financeiro/contas-receber/nova?tipo=x",
      "/financeiro/relatorios/relacao-contas", "/financeiro/extrato"]) expect(de(e), e).toBe("financeiro");
  });

  it("Operacional: as listas e telas de tabela usam a largura toda", () => {
    for (const e of ["/ordens", "/orcamentos?status=APROVADO", "/clientes", "/equipamentos", "/calendario", "/mapa",
      "/ordens/etapas", "/estoque/contagens", "/compras/pedidos", "/atividades", "/conversas"]) expect(de(e), e).toBe("total");
  });

  it("Operacional: formulários, detalhes, o Painel e as configurações ficam com 1606px", () => {
    for (const e of ["/dashboard", "/orcamentos/novo", "/orcamentos/cmabc123/editar", "/ordens/nova", "/contratos/cmabc123",
      "/compras/pedidos/cmabc123", "/estoque/cmabc123", "/configuracoes", "/configuracoes/usuarios",
      "/configuracoes/financeiro/categorias", "/desempenho/configuracao", "/perfil", "/veiculos/novo"]) expect(de(e), e).toBe("limitada");
  });

  it("os segmentos de grupo e de página do Next não contam", () => {
    expect(larguraDoConteudo(["(dashboard)", "ordens", "__PAGE__"])).toBe("total");
    expect(larguraDoConteudo([])).toBe("limitada");
  });

  it("toda sub-rota fixa do app está decidida (lista ou limitada): uma tela nova não cai no lado errado sozinha", () => {
    const raiz = join(process.cwd(), "app/(dashboard)");
    const fixas: string[] = [];
    const andar = (dir: string, caminho: string[]) => {
      for (const nome of readdirSync(dir)) {
        const cheio = join(dir, nome);
        if (!statSync(cheio).isDirectory()) continue;
        // Slots paralelos (@camada) e rotas interceptadas são camadas por cima da lista, não telas do conteúdo
        if (nome.startsWith("@") || nome.startsWith("(")) continue;
        const prox = [...caminho, nome];
        let temPagina = false;
        try { temPagina = statSync(join(cheio, "page.tsx")).isFile(); } catch { /* sem página */ }
        if (temPagina && prox.length > 1 && prox[0] !== "financeiro" && prox[0] !== "configuracoes"
          && !prox.some((s) => s.startsWith("[")) && !FORMULARIO.has(prox[prox.length - 1])) fixas.push(prox.join("/"));
        andar(cheio, prox);
      }
    };
    andar(raiz, []);
    const semDecisao = fixas.filter((r) => !SUBROTAS_LISTA.has(r) && !SUBROTAS_LIMITADAS.has(r));
    expect(semDecisao).toEqual([]);
    // E nada sobra nas listas sem tela de verdade
    for (const r of [...SUBROTAS_LISTA, ...SUBROTAS_LIMITADAS]) expect(fixas, r).toContain(r);
  });

  it("o layout comum embrulha o conteúdo e o CSS tem os dois limites, fora do menu e do cabeçalho", () => {
    const layout = readFileSync(join(process.cwd(), "app/(dashboard)/layout.tsx"), "utf8");
    expect(layout).toContain("<LarguraConteudo>{children}</LarguraConteudo>");
    expect(layout.indexOf("<Header")).toBeLessThan(layout.indexOf("<LarguraConteudo>"));
    const css = readFileSync(join(process.cwd(), "app/globals.css"), "utf8");
    expect(css).toContain('[data-largura-conteudo="financeiro"] { max-width: 1606px; }');
    expect(css).toContain('[data-largura-conteudo="limitada"] { max-width: 1606px; }');
    // A ficha da OS (painel fixo da tela toda) é detalhe: 1606px no desktop
    expect(css).toContain("@media (min-width: 1024px) { [data-painel-os-conteudo] { max-width: 1606px; margin-inline: auto; } }");
  });
});
