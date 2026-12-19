/**
 * Contraste das contagens nas listas (ROBO-19, robô de acessibilidade).
 *
 * As contagens das abas Ativos/Inativos ("(12)") e da quebra do painel de totais ("4 orçamentos")
 * vinham no cinza "suave" (#8A94A6), que dá cerca de 3:1 sobre o branco. O token diz que esse cinza é
 * só para ícone, placeholder e decoração. Contagem é texto de leitura e vai no cinza de apoio
 * ("secundario"), que passa de 4,5:1 no branco e no fundo cinza das abas.
 */
import { describe, expect, it } from "vitest";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { AbasSituacao } from "@/components/listagem/abas-situacao";
import { PainelTotais } from "@/components/listagem/painel-totais";
import { contraste, neutro } from "@/lib/ui/tokens";

function classeDe(html: string, atributo: string): string {
  const m = html.match(new RegExp(`<span[^>]*class="([^"]*)"[^>]*${atributo}`));
  if (!m) throw new Error(`span com ${atributo} não encontrado`);
  return m[1];
}

describe("contagens das listas com contraste de texto", () => {
  it("o cinza de apoio passa de 4,5:1 onde as contagens aparecem; o suave não", () => {
    for (const fundo of [neutro.superficie, neutro.fundo]) {
      expect(contraste(neutro.secundario, fundo)).toBeGreaterThanOrEqual(4.5);
      expect(contraste(neutro.suave, fundo)).toBeLessThan(4.5);
    }
  });

  it("abas Ativos/Inativos: a contagem usa o cinza de apoio", () => {
    const html = renderToStaticMarkup(createElement(AbasSituacao, {
      abas: [{ id: "ativos", label: "Ativos" }, { id: "inativos", label: "Inativos" }],
      valor: "ativos", onChange: () => {}, contagem: { ativos: 12, inativos: 3 },
    }));
    const classe = classeDe(html, "data-aba-contagem");
    expect(classe).toContain("text-ink-muted");
    expect(classe).not.toContain("text-ink-subtle");
  });

  it("painel de totais: a quantidade de cada linha usa o cinza de apoio", () => {
    const html = renderToStaticMarkup(createElement(PainelTotais, {
      periodo: {
        rotulo: "Total do período",
        total: { chave: "total", rotulo: "Total", v: 1500, q: 5 },
        linhas: [{ chave: "aprovados", rotulo: "Aprovados", v: 1200, q: 4 }],
      },
      unidade: ["orçamento", "orçamentos"],
    }));
    expect(html).toContain("4 orçamentos");
    const classe = classeDe(html, "data-painel-qtd");
    expect(classe).toContain("text-ink-muted");
    expect(classe).not.toContain("text-ink-subtle");
  });
});
