import { idsNoEscopo } from "@/lib/escopo/proprios-server";
import { pode } from "@/lib/permissoes";
import type { Metadata } from "next";
import { exigirModuloNaPagina } from "@/lib/modulos/pagina";
import { prisma } from "@/lib/prisma";
import { RelatorioContratosClient } from "@/components/contratos/relatorio-contratos-client";
import { anoBR, mesBR } from "@/lib/fuso";
import { manutencoesDoMes } from "@/lib/contratos/relatorio-manutencoes-server";
import { anoDoEndereco, mesDoEndereco } from "@/lib/listagem/valor-do-endereco";

export const metadata: Metadata = { title: "Relatório de manutenções" };

/**
 * Contratos › Relatório de manutenções. As contas ficam em lib/contratos/relatorio-manutencoes-server: a manutenção do
 * mês vem do plano de manutenção ligado ao contrato (e, enquanto existir, da recorrência antiga do contrato).
 */
export default async function RelatorioContratosPage({ searchParams }: { searchParams: Promise<{ mes?: string; ano?: string; voltar?: string }> }) {
  const sp = await searchParams;
  const session = await exigirModuloNaPagina("contratos"); // Loja de Módulos: desligado, redireciona e explica
  const empresaId = session.user.empresaId;

  const agora = new Date();
  const mes = mesDoEndereco(sp.mes, mesBR(agora));
  const ano = anoDoEndereco(sp.ano, anoBR(agora));
  const [{ itens, clientes }, tecnicos] = await Promise.all([
    manutencoesDoMes(empresaId, ano, mes, agora),
    prisma.usuario.findMany({ where: { empresaId, ativo: true }, select: { id: true, nome: true }, orderBy: { nome: "asc" } }),
  ]);

  // A situação do mês conta com todas as OS; o número, a situação e o responsável, só de quem vê a OS (como na ficha do contrato)
  const u = session.user;
  const visiveis = new Set(pode(u.permissoes, "ordens", "visualizar", u.role)
    ? await idsNoEscopo(u, "ordens", itens.map((i) => i.os?.id).filter((x): x is string => !!x)) : []);

  return (
    <RelatorioContratosClient
      mes={mes} ano={ano}
      itens={itens.map((i) => (i.os && !visiveis.has(i.os.id) ? { ...i, os: null } : i))}
      tecnicos={tecnicos.map((t) => ({ value: t.id, label: t.nome }))}
      clientes={clientes}
      deRelatorios={sp.voltar === "relatorios"}
    />
  );
}
