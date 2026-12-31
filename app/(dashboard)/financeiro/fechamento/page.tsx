import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { exigirModuloNaPagina } from "@/lib/modulos/pagina";
import { PRESETS, permissoesExcedentes, pode, type Permissoes } from "@/lib/permissoes";
import { PageHeader } from "@/components/ui/page-header";
import { FechamentoMes } from "@/components/contador/fechamento-mes";
import { conferenciaDoMes, lancadosDepoisDeFechar } from "@/lib/contador/fechamento-server";
import { avisosDoFechamento } from "@/lib/contador/fechamento";
import { conferirMes, mesAnterior, mesesDoPacote } from "@/lib/contador/pacote";
import { semFolhaPara } from "@/lib/financeiro/sigilo-folha-server";
import { situacaoDoMesDaEmpresa } from "@/lib/financeiro/mes-fechado-server";
import { chaveHojeBR } from "@/lib/fuso";

export const metadata: Metadata = { title: "Fechamento do mês" };

/**
 * Financeiro › Fechamento do mês: o arquivo do mês para o contador (notas com XML e PDF, contas pagas e recebidas,
 * extrato de cada conta, comprovantes e DRE) e o que falta conferir. Para quem vê o que o contador vê; o próprio
 * contador (somente leitura) baixa daqui. Só a empresa da sessão.
 */
export default async function FechamentoPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const sp = await searchParams;
  const session = await exigirModuloNaPagina("financeiro");
  const u = session.user;
  if (permissoesExcedentes(u.permissoes as Permissoes, PRESETS.CONTADOR, u.role).length) redirect("/sem-permissao");
  const hoje = chaveHojeBR();
  const mes = sp.mes && !conferirMes(sp.mes, hoje) ? sp.mes : mesAnterior(hoje);
  const [conferencia, situacao] = await Promise.all([conferenciaDoMes(u.empresaId, mes), situacaoDoMesDaEmpresa(u.empresaId, mes)]);
  const depois = await lancadosDepoisDeFechar(u.empresaId, situacao, { semFolha: semFolhaPara(u) });
  const avisos = avisosDoFechamento(conferencia, mes);
  const podeFechar = pode(u.permissoes as Permissoes, "financeiro", "fecharMes", u.role);
  return (
    <div>
      <PageHeader title="Fechamento do mês" description="Um arquivo com o mês inteiro para o contador" backHref="/financeiro" />
      <FechamentoMes meses={mesesDoPacote(hoje)} padrao={mes} inicial={{ mes, avisos, situacao, depois }} podeFechar={podeFechar} mesDeHoje={hoje.slice(0, 7)} />
    </div>
  );
}
