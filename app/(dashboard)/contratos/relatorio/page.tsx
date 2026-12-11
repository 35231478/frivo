import type { Metadata } from "next";
import { exigirModuloNaPagina } from "@/lib/modulos/pagina";
import { prisma } from "@/lib/prisma";
import { RelatorioContratosClient } from "@/components/contratos/relatorio-contratos-client";
import { anoBR, mesBR } from "@/lib/fuso";
import { manutencoesDoMes } from "@/lib/contratos/relatorio-manutencoes-server";

export const metadata: Metadata = { title: "Relatório de contratos" };

/**
 * Contratos › Relatório de manutenções. As contas ficam em lib/contratos/relatorio-manutencoes-server: a manutenção do
 * mês vem do plano de manutenção ligado ao contrato (e, enquanto existir, da recorrência antiga do contrato).
 */
export default async function RelatorioContratosPage({ searchParams }: { searchParams: Promise<{ mes?: string; ano?: string; voltar?: string }> }) {
  const sp = await searchParams;
  const session = await exigirModuloNaPagina("contratos"); // Loja de Módulos: desligado, redireciona e explica
  const empresaId = session!.user!.empresaId;

  const agora = new Date();
  const mes = Number(sp.mes) || mesBR(agora);
  const ano = Number(sp.ano) || anoBR(agora);
  const [{ itens, clientes }, tecnicos] = await Promise.all([
    manutencoesDoMes(empresaId, ano, mes, agora),
    prisma.usuario.findMany({ where: { empresaId, ativo: true }, select: { id: true, nome: true }, orderBy: { nome: "asc" } }),
  ]);

  return (
    <RelatorioContratosClient
      mes={mes} ano={ano}
      itens={itens}
      tecnicos={tecnicos.map((t) => ({ value: t.id, label: t.nome }))}
      clientes={clientes}
      deRelatorios={sp.voltar === "relatorios"}
    />
  );
}
