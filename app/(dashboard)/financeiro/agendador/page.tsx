import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { exigirModuloNaPagina } from "@/lib/modulos/pagina";
import { emailConfigAtiva } from "@/lib/email";
import { hojeBR } from "@/lib/periodo";
import { agendaveisDe, listarAgendamentos, moduloLigadoDe } from "@/lib/relatorios/agendador-server";
import { AgendadorRelatorios } from "@/components/financeiro/agendador-relatorios";

export const metadata: Metadata = { title: "Agendador de relatórios" };

/**
 * Relatórios › Agendador de relatórios (docs/financeiro/relatorios.md): os relatórios que vão sozinhos por e-mail. Abre
 * para quem vê pelo menos um relatório agendável (a mesma permissão da tela dele); só a empresa de quem chama.
 * Fica em /financeiro/agendador, fora da pasta dos relatórios: não é um relatório (a trilha diz "Agendador").
 */
export default async function AgendadorPage() {
  const session = await exigirModuloNaPagina("financeiro");
  const u = session.user;
  const ligado = await moduloLigadoDe(u.empresaId);
  const agendaveis = agendaveisDe(u, ligado);
  if (!agendaveis.length) redirect("/sem-permissao");
  const [lista, emailOk] = await Promise.all([listarAgendamentos(u.empresaId, u, ligado), emailConfigAtiva(u.empresaId)]);
  return (
    <AgendadorRelatorios inicial={lista} agendaveis={agendaveis} somenteLeitura={!!u.somenteLeitura}
      emailConfigurado={emailOk} hoje={hojeBR()} />
  );
}
