import type { Metadata } from "next";
import { exigirModuloNaPagina } from "@/lib/modulos/pagina";
import { temModulo } from "@/lib/modulos/servidor";
import { pode } from "@/lib/permissoes";
import { prisma } from "@/lib/prisma";
import { chaveDiaBR } from "@/lib/fuso";
import { periodoTela } from "@/lib/periodo";
import { carregarCompras } from "@/lib/compras/lista-server";
import { ListaCompras } from "@/components/compras/lista-compras";

export const metadata: Metadata = { title: "Compras" };

/**
 * COMPRAS, a lista como no Conta Azul: cotações, pedidos (os da OS, do orçamento, os avulsos e os recorrentes), compras e
 * canceladas, por período. O acesso à rota já é barrado no middleware (Compras › visualizar); criar exige Compras › Gerenciar.
 */
export default async function ComprasPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const sp = await searchParams;
  // Módulo da empresa (entitlement): desligado, a rota redireciona — acima do RBAC do usuário
  const session = await exigirModuloNaPagina("compras");
  const u = session.user;
  const { empresaId } = u;
  const [dados, compradores, estoque, fiscal] = await Promise.all([
    carregarCompras(u, sp),
    prisma.usuario.findMany({ where: { empresaId, pedidosComprador: { some: {} } }, select: { id: true, nome: true }, orderBy: { nome: "asc" } }),
    temModulo(empresaId, "estoque"), temModulo(empresaId, "fiscal"),
  ]);
  // A nota vira compra em Notas fiscais de compra: pede Estoque › gerenciar, como lá
  const podeImportar = estoque && !u.somenteLeitura && pode(u.permissoes, "estoque", "gerenciar", u.role);
  return (
    <ListaCompras
      {...dados} periodo={periodoTela(dados.periodo)} compradores={compradores} hoje={chaveDiaBR(new Date())} q={sp.q ?? ""}
      podeCriar={pode(u.permissoes, "compras", "gerenciar", u.role)} podeImportar={podeImportar}
      verRecebidas={podeImportar && fiscal && pode(u.permissoes, "financeiro", "visualizar", u.role)}
    />
  );
}
