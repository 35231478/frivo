import { notFound } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { aplicarMedidas, type ComMedida } from "@/lib/compras/item-medida-server";
import { comoComprou } from "@/lib/compras/item-medida";
import { origemDoPedidoCompleto } from "@/lib/compras/pedido-server";
import { PedidoCompraDocumento } from "@/components/compras/pedido-compra-documento";
import { tituloDeArquivo } from "@/lib/impressao/titulo-arquivo-server";
import { EstiloFolha } from "@/components/documento/estilo-documento";
import { AutoPrint } from "@/components/orcamento/auto-print";
import { BotaoImprimir } from "@/components/compras/botao-imprimir";
import { DocumentoCancelado } from "@/components/public/documento-cancelado";
import { pedidoCompraCancelado } from "@/lib/publico/cancelado";
import { textoLinkVencido } from "@/lib/publico/textos-do-link";
import { enviosDoPedidoCompra, linkVencidoParaQuemAbre } from "@/lib/publico/validade-server";
import { empresaDoLink } from "@/lib/publico/empresa-do-link";
import { LinkVencido } from "@/components/public/link-vencido";
import { paginaDoLink, tituloDoLimite } from "@/lib/publico/limite-do-link-server";

export const dynamic = "force-dynamic";
/** O título é o nome do arquivo ao salvar em PDF */
export async function generateMetadata({ params }: { params: Promise<{ token: string }> }) {
  const p = await prisma.pedidoCompraInterno.findUnique({ where: { tokenPublico: (await params).token }, select: { id: true, empresaId: true, criadoEm: true, numero: true, status: true, empresa: { select: { nome: true, nomeFantasia: true } } } });
  if (p && !pedidoCompraCancelado(p.status) && await linkVencidoParaQuemAbre({ empresaId: p.empresaId }, enviosDoPedidoCompra(p))) return tituloDeArquivo([], textoLinkVencido().titulo);
  const partes = p && !pedidoCompraCancelado(p.status) ? [`Pedido de compra ${p.numero}`, p.empresa.nomeFantasia || p.empresa.nome] : [];
  const limite = await tituloDoLimite();
  if (limite) return limite;
  return { ...tituloDeArquivo(partes, "Pedido de compra"), robots: { index: false, follow: false } };
}

/**
 * O Pedido de Compra para o fornecedor, sem login (link com token, sem nenhum preço): ver, imprimir
 * ou salvar em PDF. `?imprimir=1` (o "Baixar PDF" da tela) já abre o diálogo de impressão.
 */
async function PedidoCompraPublicoPage({ params, searchParams }: {
  params: Promise<{ token: string }>; searchParams: Promise<{ imprimir?: string }>;
}) {
  const [{ token }, sp] = await Promise.all([params, searchParams]);
  const p = await prisma.pedidoCompraInterno.findUnique({
    where: { tokenPublico: token },
    include: {
      // Só o timbre: a linha inteira traria logo e imagens em base64 e os dados bancários da empresa
      empresa: { select: {
        nome: true, nomeFantasia: true, cnpj: true, inscricaoEstadual: true, inscricaoMunicipal: true, telefone: true, celular: true,
        email: true, site: true, logo: true, endereco: true, numero: true, complemento: true, bairro: true, cidade: true, estado: true, cep: true,
      } },
      itens: { orderBy: { id: "asc" } },
      fornecedor: { select: { nome: true, documento: true, email: true, telefone: true } },
      comprador: { select: { nome: true, email: true, telefone: true } },
      ordemServico: { select: { id: true, numero: true } },
      orcamento: { select: { id: true, codigo: true, ordensServico: { select: { ordemServico: { select: { id: true, numero: true } } }, take: 1 } } },
    },
  });
  if (!p) notFound();
  // SEG-12: cancelado, o fornecedor vê só "cancelado" (antes: o aviso e o pedido inteiro, com itens e quantidades)
  if (pedidoCompraCancelado(p.status)) return <DocumentoCancelado empresa={await empresaDoLink(p.empresaId)} />;
  // SEG-12: 180 dias desde o último envio ao fornecedor (quem está logado no sistema, na empresa do pedido, abre sempre)
  if (await linkVencidoParaQuemAbre({ empresaId: p.empresaId }, enviosDoPedidoCompra(p))) return <LinkVencido empresa={await empresaDoLink(p.empresaId)} />;

  await aplicarMedidas(prisma, p.itens);
  return (
    <>
      <EstiloFolha />
      <div className="min-h-screen bg-surface-page py-4 sm:py-6 print:min-h-0 print:bg-white print:py-0">
        <div className="max-w-4xl mx-auto bg-white p-4 sm:p-6 md:p-10 sm:rounded-2xl shadow-card print:shadow-none print:rounded-none print:p-0" data-folhas>
          <PedidoCompraDocumento
            empresa={p.empresa}
            pedido={{
              numero: p.numero, emitidoEm: p.criadoEm, prazoNecessario: p.prazoNecessario, observacao: p.observacao, motivo: p.motivo,
              origem: origemDoPedidoCompleto(p), comprador: p.comprador, fornecedor: p.fornecedor,
              // O fornecedor lê como foi comprado: 2 rolos, não 30 m
              itens: p.itens.map((i) => ({ descricao: i.descricao, ...comoComprou({ quantidade: Number(i.quantidade), unidade: i.unidade, medida: (i as ComMedida).medida }) })),
            }}
          />
        </div>
        {sp.imprimir === "1" ? <AutoPrint /> : <BotaoImprimir />}
      </div>
    </>
  );
}

export default paginaDoLink(PedidoCompraPublicoPage);
