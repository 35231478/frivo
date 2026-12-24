import { SERVICO_VENDIDO } from "@/lib/servicos/tipo";
import type { Metadata } from "next";
import { ProtegerSaida } from "@/components/ui/proteger-saida";
import { notFound, redirect } from "next/navigation";
import { pode } from "@/lib/permissoes";
import { prisma } from "@/lib/prisma";
import { MedicaoForm } from "@/components/medicao/medicao-form";
import { exigirModuloNaPagina } from "@/lib/modulos/pagina";

export const metadata: Metadata = { title: "Editar fatura" };

export default async function EditarMedicaoPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const u = (await exigirModuloNaPagina("financeiro"))!.user!;
  // Editar medição é faturar: Financeiro › medições
  if (!pode(u.permissoes, "financeiro", "medicoes", u.role)) redirect("/sem-permissao");
  const empresaId = u.empresaId;

  const [medicao, clientes, servicos, produtos] = await Promise.all([
    prisma.medicao.findFirst({
      where: { id, empresaId },
      include: { itens: { orderBy: { ordem: "asc" } } },
    }),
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

  if (!medicao) notFound();
  if (medicao.status !== "RASCUNHO") redirect(`/financeiro/faturas/${id}`);

  const servicosItens = medicao.itens
    .filter((it) => it.tipo === "SERVICO")
    .map((it) => ({ id: it.id, catalogoId: it.servicoId, descricao: it.descricao, quantidade: Number(it.quantidade), valorUnitario: Number(it.valorUnitario), gravada: { quantidade: Number(it.quantidade), valorUnitario: Number(it.valorUnitario), valorTotal: Number(it.valorTotal) }, observacao: it.observacao }));
  const produtosItens = medicao.itens
    .filter((it) => it.tipo === "PRODUTO")
    .map((it) => ({ id: it.id, catalogoId: it.produtoId, descricao: it.descricao, quantidade: Number(it.quantidade), valorUnitario: Number(it.valorUnitario), gravada: { quantidade: Number(it.quantidade), valorUnitario: Number(it.valorUnitario), valorTotal: Number(it.valorTotal) }, observacao: it.observacao }));

  return (
    <ProtegerSaida><MedicaoForm
      mode="editar"
      clientes={clientes}
      catalogoServicos={servicos.map((s) => ({ ...s, valorPadrao: s.valorPadrao ? Number(s.valorPadrao) : null }))}
      catalogoProdutos={produtos.map((p) => ({ ...p, valorPadrao: p.valorPadrao ? Number(p.valorPadrao) : null }))}
      inicial={{
        id: medicao.id,
        numero: medicao.numero,
        versao: medicao.atualizadoEm.toISOString(),
        clienteId: medicao.clienteId,
        contratoId: medicao.contratoId,
        tipo: medicao.tipo,
        mes: medicao.mes,
        ano: medicao.ano,
        descricao: medicao.descricao,
        observacao: medicao.observacao,
        descontoValor: Number(medicao.descontoValor),
        descontoPercent: Number(medicao.descontoPercent),
        servicos: servicosItens,
        produtos: produtosItens,
      }}
    /></ProtegerSaida>
  );
}
