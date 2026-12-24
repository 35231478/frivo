import type { Metadata } from "next";
import { ProtegerSaida } from "@/components/ui/proteger-saida";
import { redirect } from "next/navigation";
import { exigirModuloNaPagina } from "@/lib/modulos/pagina";
import { temModulo } from "@/lib/modulos/servidor";
import { pode } from "@/lib/permissoes";
import { prisma } from "@/lib/prisma";
import { chaveHojeBR } from "@/lib/fuso";
import { diaValido } from "@/lib/financeiro/parcelas";
import { MOVIMENTOS, type Movimento } from "@/lib/compras/movimento";
import { carregarPedido, pedidoParaTela } from "@/lib/compras/pedido-server";
import { itensParaComprar } from "@/lib/compras/sugestao-compra-server";
import { TelaCheia } from "@/components/ui/tela-cheia";
import { FormCompra } from "@/components/compras/form-compra";

export const metadata: Metadata = { title: "Nova compra" };

/** NOVA COMPRA, em tela cheia como no Conta Azul: cotação, pedido ou compra. Compras › Gerenciar, na tela e na API */
export default async function NovaCompraPage({ searchParams }: { searchParams: Promise<{ duplicar?: string; movimento?: string; fornecedorId?: string; referencia?: string; data?: string; produtos?: string }> }) {
  // Módulo da empresa (entitlement): desligado, a rota redireciona — acima do RBAC do usuário
  const session = await exigirModuloNaPagina("compras");
  const u = session.user;
  if (!pode(u.permissoes, "compras", "gerenciar", u.role)) redirect("/sem-permissao");
  // CE-03: Duplicar abre a compra nova com os dados da outra (as datas não vêm: são de cada compra)
  const { duplicar, movimento, fornecedorId, referencia, data, produtos } = await searchParams;
  const [origem, temFinanceiro, itensIniciais] = await Promise.all([duplicar ? carregarPedido(duplicar, u.empresaId) : null, temModulo(u.empresaId, "financeiro"),
    !duplicar && produtos ? itensParaComprar(u.empresaId, produtos.split(",")) : undefined]);
  // A nota importada em PDF (lib/compras/nota-pdf): o fornecedor é conferido na empresa; a data futura não vale
  const fornecedor = fornecedorId ? await prisma.fornecedor.findFirst({ where: { id: fornecedorId, empresaId: u.empresaId, ativo: true }, select: { id: true } }) : null;
  const inicial = fornecedorId || referencia || data
    ? { fornecedorId: fornecedor?.id ?? "", codigoReferencia: (referencia ?? "").slice(0, 60), dataCompra: data && diaValido(data) && data <= chaveHojeBR() ? data : "" } : undefined;
  const modelo = origem ? pedidoParaTela(origem, u) : undefined;
  return (
    <TelaCheia titulo="Nova compra" lista="/compras/pedidos" aoLadoDoTitulo={modelo ? `Cópia de ${modelo.numero}` : undefined}>
      <ProtegerSaida>
        <FormCompra modelo={modelo} itensIniciais={itensIniciais} inicial={modelo ? undefined : inicial} temFinanceiro={temFinanceiro} podeLancar
          movimentoInicial={(MOVIMENTOS as readonly string[]).includes(movimento ?? "") ? (movimento as Movimento) : "PEDIDO"} />
      </ProtegerSaida>
    </TelaCheia>
  );
}
