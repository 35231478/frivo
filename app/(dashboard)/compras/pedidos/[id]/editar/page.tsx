import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { ProtegerSaida } from "@/components/ui/proteger-saida";
import { exigirModuloNaPagina } from "@/lib/modulos/pagina";
import { temModulo } from "@/lib/modulos/servidor";
import { podeEditarPedido, podeVincularNf } from "@/lib/compras/pedido";
import { carregarPedido, pedidoNoEscopo, pedidoParaTela } from "@/lib/compras/pedido-server";
import { dadosDaCompraComNota } from "@/lib/compras/compra-com-nota-server";
import { TelaCheia } from "@/components/ui/tela-cheia";
import { FormCompra } from "@/components/compras/form-compra";

export const metadata: Metadata = { title: "Editar compra" };

/** EDITAR COMPRA em tela cheia: a mesma regra da API (quem edita o pedido); a que não abre mais volta para o detalhe */
export default async function EditarCompraPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const session = await exigirModuloNaPagina("compras");
  const u = session.user;
  const pedido = await carregarPedido(id, u.empresaId);
  if (!pedido) notFound();
  const acesso = await pedidoNoEscopo(u, pedido);
  if (!podeEditarPedido(u, acesso)) redirect("/sem-permissao");
  const tela = pedidoParaTela(pedido, u, acesso);
  if (!tela.compra?.podeAlterar) redirect(`/compras/pedidos/${id}`);
  return (
    <TelaCheia titulo="Editar compra" lista={`/compras/pedidos/${id}`} aoLadoDoTitulo={tela.numero}>
      <ProtegerSaida><FormCompra pedido={tela} daNotaLancada={tela.compra.pelaNota ? await dadosDaCompraComNota(u.empresaId, id) : undefined} temFinanceiro={await temModulo(u.empresaId, "financeiro")} podeLancar={podeVincularNf(u)} /></ProtegerSaida>
    </TelaCheia>
  );
}
