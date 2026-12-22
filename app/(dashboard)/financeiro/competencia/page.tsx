import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { pode } from "@/lib/permissoes";
import { exigirModuloNaPagina } from "@/lib/modulos/pagina";
import { hojeBR, periodoTela } from "@/lib/periodo";
import { lerPaginacao, paginaValida, um } from "@/lib/listagem";
import { competenciaDaEmpresa } from "@/lib/financeiro/competencia-server";
import { cardCompetencia } from "@/lib/financeiro/competencia";
import { saldosDaEmpresa } from "@/lib/financeiro/movimentos-server";
import { CompetenciaView } from "@/components/financeiro/competencia-view";
import { semFolhaPara } from "@/lib/financeiro/sigilo-folha-server";

export const metadata: Metadata = { title: "Competência" };

/**
 * Visão de competência (docs/fluxo-extrato/proposta.md, Parte 5): um lançamento por linha, na data a que a receita ou a
 * despesa pertence. A permissão é a do Fluxo de caixa (pergunta 6).
 */
export default async function CompetenciaPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const sp = await searchParams;
  const session = await exigirModuloNaPagina("financeiro");
  const u = session.user;
  if (!pode(u.permissoes, "financeiro", "fluxoCaixa", u.role)) redirect("/sem-permissao");
  const empresaId = u.empresaId;

  const agora = new Date();
  const [c, saldos, contas, categorias, centros] = await Promise.all([
    competenciaDaEmpresa(empresaId, sp, agora, undefined, { semFolha: semFolhaPara(u) }),
    saldosDaEmpresa(empresaId, agora),
    prisma.contaBancaria.findMany({ where: { empresaId }, select: { id: true, nome: true, ativo: true }, orderBy: [{ ativo: "desc" }, { padrao: "desc" }, { nome: "asc" }] }),
    prisma.categoriaFinanceira.findMany({ where: { empresaId }, select: { id: true, nome: true, cor: true, ativo: true }, orderBy: { nome: "asc" } }),
    prisma.centroCusto.findMany({ where: { empresaId }, select: { id: true, nome: true, ativo: true }, orderBy: { nome: "asc" } }),
  ]);
  const { pagina: pedida, porPagina } = lerPaginacao(sp);
  const total = c.visiveis.length;
  const pagina = paginaValida(pedida, porPagina, total);
  const linhas = c.visiveis.slice((pagina - 1) * porPagina, pagina * porPagina);

  return (
    <CompetenciaView
      linhas={linhas.map(({ contaId: _contaId, ...l }) => l)}
      totais={c.totais}
      periodo={periodoTela(c.periodo)}
      filtros={{ q: um(sp.q), categoria: um(sp.categoria), centro: um(sp.centro), pessoa: um(sp.pessoa), origem: um(sp.origem), card: cardCompetencia(um(sp.card)) ?? "" }}
      categorias={categorias} centros={centros} pessoas={c.pessoas}
      total={total} pagina={pagina} porPagina={porPagina} ordem={c.ordem} dir={c.dir}
      podeReceber={pode(u.permissoes, "financeiro", "contasReceber", u.role)}
      podeVerPagar={pode(u.permissoes, "financeiro", "visualizar", u.role)}
      contasTransferencia={contas.map((x) => ({ id: x.id, nome: x.nome, ativo: x.ativo, saldo: saldos.porConta.get(x.id) ?? 0 }))}
      hoje={hojeBR(agora)}
    />
  );
}
