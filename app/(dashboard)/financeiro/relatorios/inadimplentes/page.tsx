import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { emailConfigAtiva } from "@/lib/email";
import { pode } from "@/lib/permissoes";
import { nomeExibido } from "@/lib/clientes/nome-exibido";
import { exigirModuloNaPagina } from "@/lib/modulos/pagina";
import { chaveDiaCivil, hojeDiaCivil } from "@/lib/fuso";
import { inadimplentesDaEmpresa, resolvidasDaEmpresa } from "@/lib/financeiro/inadimplentes-server";
import { ehAbaInadimplentes, ehFaixaAtraso } from "@/lib/financeiro/inadimplentes";
import { InadimplentesView } from "@/components/financeiro/inadimplentes-view";

export const metadata: Metadata = { title: "Inadimplentes" };

/**
 * Análise de inadimplentes (docs/financeiro/relatorios.md): as contas a receber vencidas em aberto por cliente, com os
 * dias de atraso. C4: também a tela de trabalho da cobrança (abas Atrasadas, Em andamento e Resolvidas, com as ações).
 * A mesma permissão do Contas a receber; só a empresa de quem chama.
 */
export default async function InadimplentesPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const sp = await searchParams;
  const session = await exigirModuloNaPagina("financeiro");
  const u = session.user;
  if (!pode(u.permissoes, "financeiro", "contasReceber", u.role)) redirect("/sem-permissao");
  const agora = new Date();
  const [a, resolvidas, empresa, emailAtivo] = await Promise.all([
    inadimplentesDaEmpresa(u.empresaId, agora),
    resolvidasDaEmpresa(u.empresaId, agora),
    prisma.empresa.findUnique({ where: { id: u.empresaId }, select: { nome: true, nomeFantasia: true, pixChave: true } }),
    emailConfigAtiva(u.empresaId),
  ]);
  return (
    <InadimplentesView analise={a} resolvidas={resolvidas} hoje={chaveDiaCivil(hojeDiaCivil(agora))}
      remetente={empresa ? { empresa: nomeExibido(empresa), pix: empresa.pixChave, emailAtivo } : null}
      abaInicial={ehAbaInadimplentes(sp.aba) ? sp.aba : "atrasadas"}
      faixaInicial={ehFaixaAtraso(sp.faixa) ? sp.faixa : null} buscaInicial={sp.busca ?? ""} />
  );
}
