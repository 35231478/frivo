/** As linhas do Extrato e da Competência como no Conta Azul (auditoria, linhas 688 a 692) */
import { readFileSync } from "node:fs";
import { createElement as h } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { ResumoLancamento } from "@/components/financeiro/resumo-lancamento";

const ler = (p: string) => readFileSync(p, "utf8");
const categorias = [{ id: "c1", nome: "Serviços avulsos", cor: "#16A34A", ativo: true, tipo: "RECEITA" }] as never;
const html = (repete?: boolean) => renderToStaticMarkup(h(ResumoLancamento, { descricao: "Higienização", parcela: "2/3", conta: { categoriaId: "c1" }, categorias, nome: "Cliente", repete }));

describe("linhas do Extrato e da Competência", () => {
  it("a etiqueta da categoria é cinza, sem a cor do cadastro", () => {
    expect(html()).toContain("bg-surface-alt text-ink-muted");
    expect(html()).not.toMatch(/16A34A|style=/i);
  });
  it("o ícone da repetição vem antes da descrição", () => {
    expect(html(true)).toMatch(/<p[^>]*><svg[^>]*data-repeticao[^>]*>.*<\/svg>2\/3 - Higienização<\/p>/);
    expect(html()).not.toContain("data-repeticao");
  });
  it("no Extrato, Pago e Recebido com o ✓; a vencida com a barra e Em aberto", () => {
    const extrato = ler("components/financeiro/extrato-view.tsx");
    expect(extrato).toMatch(/\(l\.situacao === "RECEBIDO" \|\| l\.situacao === "PAGO"\) && <Check [^>]*data-quitada/);
    expect(extrato).toContain('l.situacao === "VENCIDO" ? LINHA_VENCIDA');
    expect(extrato).toContain("situacaoNaTela(vencida(l))");
  });
  it("na Competência, o período se chama Competência", () => {
    expect(ler("components/financeiro/competencia-view.tsx")).toContain('<BarraPeriodo rotulo="Competência"');
  });
});
