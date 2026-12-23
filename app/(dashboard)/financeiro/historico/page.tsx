import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { pode } from "@/lib/permissoes";
import { exigirModuloNaPagina } from "@/lib/modulos/pagina";
import { hojeBR, lerPeriodo, periodoTela } from "@/lib/periodo";
import { lerPaginacao, paginaValida, um } from "@/lib/listagem";
import { filtrarHistorico, ordenarHistorico } from "@/lib/financeiro/historico";
import { historicoDaEmpresa } from "@/lib/financeiro/historico-server";
import { HistoricoView } from "@/components/historico/historico-view";
import { NovaNoHistorico } from "@/components/financeiro/nova-no-historico";
import { semFolhaPara } from "@/lib/financeiro/sigilo-folha-server";
import { tiposDoFinanceiro } from "@/lib/auditoria/trilha";

export const metadata: Metadata = { title: "Histórico" };

/**
 * Financeiro › Histórico (docs/financeiro/paridade-demais-telas.md, Parte 5): quem fez o quê no financeiro, no período
 * (o mês corrente ao abrir), como no Conta Azul. Somente leitura; a ação leva ao lançamento. A permissão é a do Extrato
 * (Fluxo de caixa): a página mostra receitas e despesas juntas. Só a empresa de quem chama.
 */
export default async function HistoricoFinanceiroPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const sp = await searchParams;
  const session = await exigirModuloNaPagina("financeiro");
  const u = session.user;
  if (!pode(u.permissoes, "financeiro", "fluxoCaixa", u.role)) redirect("/sem-permissao");

  const periodo = lerPeriodo(sp, new Date(), { padrao: "mes" });
  const dir = sp.dir === "asc" ? "asc" : "desc";
  const q = um(sp.q);
  // Comissão, folha, fatura, nota…: cada assunto só para quem tem a permissão dele
  const tipos = tiposDoFinanceiro((modulo, acao) => pode(u.permissoes, modulo, acao, u.role));
  const todas = ordenarHistorico(filtrarHistorico(await historicoDaEmpresa(u.empresaId, periodo, semFolhaPara(u), tipos), q), dir);
  const { pagina: pedida, porPagina } = lerPaginacao(sp);
  const pagina = paginaValida(pedida, porPagina, todas.length);

  return (
    <HistoricoView
      chave="historico-financeiro" comValor
      acoes={<NovaNoHistorico podeReceber={pode(u.permissoes, "financeiro", "contasReceber", u.role)} hoje={hojeBR()} />}
      linhas={todas.slice((pagina - 1) * porPagina, pagina * porPagina)}
      periodo={periodoTela(periodo)} q={q} dir={dir}
      total={todas.length} pagina={pagina} porPagina={porPagina}
      podeReceber={pode(u.permissoes, "financeiro", "contasReceber", u.role)}
      podeVerPagar={pode(u.permissoes, "financeiro", "visualizar", u.role)}
    />
  );
}
