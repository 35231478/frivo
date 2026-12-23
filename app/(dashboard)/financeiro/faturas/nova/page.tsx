import { SERVICO_VENDIDO } from "@/lib/servicos/tipo";
import type { Metadata } from "next";
import { ProtegerSaida } from "@/components/ui/proteger-saida";
import { redirect } from "next/navigation";
import { pode } from "@/lib/permissoes";
import { prisma } from "@/lib/prisma";
import { MedicaoForm } from "@/components/medicao/medicao-form";
import { obrasQueMedemPorCliente } from "@/lib/projetos/medicao-antiga-server";
import { exigirModuloNaPagina } from "@/lib/modulos/pagina";

export const metadata: Metadata = { title: "Nova fatura" };

export default async function NovaMedicaoPage({
  searchParams,
}: {
  searchParams: Promise<{ clienteId?: string }>;
}) {
  const { clienteId } = await searchParams;
  const u = (await exigirModuloNaPagina("financeiro"))!.user!;
  // Criar medição é faturar: Financeiro › medições (a mesma permissão da lista e da rota)
  if (!pode(u.permissoes, "financeiro", "medicoes", u.role)) redirect("/sem-permissao");
  const empresaId = u.empresaId;

  const [clientes, servicos, produtos] = await Promise.all([
    prisma.cliente.findMany({
      where: { empresaId, ativo: true },
      select: { id: true, nome: true, nomeFantasia: true },
      orderBy: { nome: "asc" },
    }),
    prisma.servico.findMany({
      where: { empresaId, ativo: true, ...SERVICO_VENDIDO },
      select: { id: true, codigo: true, nome: true, descricao: true, unidade: true, valorPadrao: true, tabelaExclusivaId: true },
      orderBy: { nome: "asc" },
    }),
    prisma.produto.findMany({
      where: { empresaId, ativo: true },
      select: { id: true, codigo: true, nome: true, descricao: true, unidade: true, valorPadrao: true, codigoOrigem: true, tabelaExclusivaId: true },
      orderBy: { nome: "asc" },
    }),
  ]);

  // O-6 (PR B): o cliente com obra que mede vê o atalho para as medições da obra (só com Projetos › Visualizar)
  const obrasPorCliente = pode(u.permissoes, "projetos", "visualizar", u.role) ? await obrasQueMedemPorCliente(empresaId) : {};

  return (
    <ProtegerSaida><MedicaoForm
      mode="novo"
      obrasPorCliente={obrasPorCliente}
      clientes={clientes}
      catalogoServicos={servicos.map((s) => ({ ...s, valorPadrao: s.valorPadrao ? Number(s.valorPadrao) : null }))}
      catalogoProdutos={produtos.map((p) => ({ ...p, valorPadrao: p.valorPadrao ? Number(p.valorPadrao) : null }))}
      clienteIdInicial={clienteId}
    /></ProtegerSaida>
  );
}
