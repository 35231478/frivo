import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { pode } from "@/lib/permissoes";
import { exigirModuloNaPagina } from "@/lib/modulos/pagina";
import { periodoTela } from "@/lib/periodo";
import { analiseCategoriasDaEmpresa } from "@/lib/financeiro/fluxo-caixa-server";
import { hrefFluxoDiario } from "@/lib/financeiro/fluxo-diario";
import { AnaliseCategoriasView } from "@/components/financeiro/analise-categorias-view";

export const metadata: Metadata = { title: "Análise por categorias" };

/**
 * Análise por categorias (docs/fluxo-extrato/proposta.md, Parte 4.3): o relatório avançado do Fluxo de caixa
 * (Acessar relatório avançado ▾). A mesma permissão do fluxo.
 */
export default async function AnaliseCategoriasPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const sp = await searchParams;
  const session = await exigirModuloNaPagina("financeiro");
  const u = session!.user!;
  if (!pode(u.permissoes, "financeiro", "fluxoCaixa", u.role)) redirect("/sem-permissao");
  const a = await analiseCategoriasDaEmpresa(u.empresaId, sp, new Date());
  return (
    <AnaliseCategoriasView
      periodo={periodoTela(a.periodo)} dias={a.dias} lado={a.lado}
      receitas={a.receitas} despesas={a.despesas} totalReceitas={a.totalReceitas} totalDespesas={a.totalDespesas} resultado={a.resultado}
      contas={a.contas.filter((c) => c.ativo).map((c) => ({ id: c.id, nome: c.nome }))} escolhidas={[...a.escolhidas]} contasParam={a.contasParam}
      hrefVoltar={hrefFluxoDiario(a.dias.de.slice(0, 7), a.contasParam || null)}
    />
  );
}
