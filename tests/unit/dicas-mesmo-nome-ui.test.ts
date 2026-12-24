/** Números parecidos com contas diferentes: a dica de cada um diz qual é a conta (giro × posição; aprovados pela criação × pelo dia) */
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { CartaoResumo } from "@/components/relatorios/cabecalho-relatorio";
import { AJUDA_COBERTURA, AJUDA_VALOR_ESTOQUE } from "@/lib/estoque/relatorios-estoque";
import { AJUDA_ORCAMENTOS_APROVADOS } from "@/lib/financeiro/situacao-orcamentos";

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }), useSearchParams: () => new URLSearchParams(), usePathname: () => "/" }));

describe("a dica diz a conta de cada número", () => {
  it("a cobertura e o valor em estoque usam o saldo final do período; o reservado fica de fora", () => {
    expect(AJUDA_COBERTURA).toContain("saldo final do período");
    expect(AJUDA_VALOR_ESTOQUE).toMatch(/saldo final.*sem o reservado.*Posição de estoque inclui/);
  });
  it("o cartão de aprovados mostra a dica; o cartão que é botão não leva outro botão dentro", () => {
    const html = (p: object) => renderToStaticMarkup(createElement(CartaoResumo, { rotulo: "Aprovados", valor: "3", dica: AJUDA_ORCAMENTOS_APROVADOS, ...p }));
    expect(html({}).match(/<button/g)).toHaveLength(1);
    expect(html({ onClick: () => {} }).match(/<button/g)).toHaveLength(1);
    expect(AJUDA_ORCAMENTOS_APROVADOS).toContain("criados no período");
  });
});
