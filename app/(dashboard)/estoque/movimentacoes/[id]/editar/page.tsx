import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { exigirModuloNaPagina } from "@/lib/modulos/pagina";
import { pode } from "@/lib/permissoes";
import { chaveDiaBR, horaBR } from "@/lib/fuso";
import { usuarioVeCustoDeCompra } from "@/lib/estoque/custo-acesso";
import { locaisDaEmpresa } from "@/lib/estoque/locais-server";
import { manualParaEditar } from "@/lib/estoque/movimentacoes-lista-server";
import { FormMovimentacao } from "@/components/estoque/form-movimentacao";
import { ProtegerSaida } from "@/components/ui/proteger-saida";
import { TelaCheia } from "@/components/ui/tela-cheia";

export const metadata: Metadata = { title: "Editar movimentação" };

/** Só a movimentação manual se edita (a de compra, venda, OS e inventário é desfeita na origem); o ajuste de saldo, não */
export default async function EditarMovimentacaoPage({ params }: { params: Promise<{ id: string }> }) {
  const u = (await exigirModuloNaPagina("estoque")).user;
  if (!pode(u.permissoes, "estoque", "gerenciar", u.role)) redirect("/sem-permissao");
  const { id } = await params;
  const [m, locais] = await Promise.all([manualParaEditar(u.empresaId, id), locaisDaEmpresa(u.empresaId, undefined, { inativos: true })]);
  const veCusto = usuarioVeCustoDeCompra(u);
  if (!m || m.tipo === "AJUSTE" || (m.tipo === "CUSTO_MEDIO" && !veCusto)) notFound();
  return (
    <TelaCheia titulo="Editar movimentação" lista="/estoque/movimentacoes">
      <ProtegerSaida>
        <FormMovimentacao locais={locais} veCusto={veCusto} edicao={{ ...m, dia: chaveDiaBR(m.data), hora: horaBR(m.data), custo: veCusto ? m.custo : null }} />
      </ProtegerSaida>
    </TelaCheia>
  );
}
