import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { exigirSessao } from "@/lib/acesso/exigir-sessao";
import { lerPeriodo, periodoTela } from "@/lib/periodo";
import { lerPaginacao, um } from "@/lib/listagem";
import { TIPOS_CONFIGURACOES } from "@/lib/auditoria/trilha";
import { historicoDeConfiguracoes, podeVerHistoricoDeConfiguracoes } from "@/lib/auditoria/historico-server";
import { HistoricoView } from "@/components/historico/historico-view";

export const metadata: Metadata = { title: "Histórico" };

/**
 * Configurações › Histórico: quem mudou usuário, perfil de acesso e cadastros, e o que foi exportado. Só para o
 * administrador da empresa. O financeiro fica em Financeiro › Histórico; o preço, na ficha do produto ou serviço.
 */
export default async function HistoricoConfiguracoesPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const sp = await searchParams;
  const { user: u } = await exigirSessao();
  if (!(await podeVerHistoricoDeConfiguracoes(u))) redirect("/sem-permissao");

  const periodo = lerPeriodo(sp, new Date(), { padrao: "mes" });
  const dir = sp.dir === "asc" ? "asc" : "desc";
  const q = um(sp.q), pessoa = um(sp.pessoa), tipo = um(sp.tipo);
  const { pagina, porPagina } = lerPaginacao(sp);
  const r = await historicoDeConfiguracoes(u.empresaId, { ...periodo, q, pessoa, tipo, dir, pagina, porPagina });

  return (
    <HistoricoView
      chave="historico-configuracoes" voltar="/configuracoes?aba=pessoas"
      linhas={r.linhas} periodo={periodoTela(periodo)} q={q} dir={dir}
      total={r.total} pagina={r.pagina} porPagina={porPagina}
      filtros={{ pessoa, pessoas: r.pessoas, tipo, tipos: TIPOS_CONFIGURACOES }}
    />
  );
}
