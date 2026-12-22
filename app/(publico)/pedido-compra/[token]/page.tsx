import { notFound } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { origemDoPedidoCompleto } from "@/lib/compras/pedido-server";
import { PedidoCompraDocumento } from "@/components/compras/pedido-compra-documento";
import { tituloDeArquivo } from "@/lib/impressao/titulo-arquivo-server";
import { AutoPrint } from "@/components/orcamento/auto-print";
import { BotaoImprimir } from "@/components/compras/botao-imprimir";
import { DocumentoCancelado } from "@/components/public/documento-cancelado";
import { pedidoCompraCancelado } from "@/lib/publico/cancelado";
import { enviosDoPedidoCompra, linkVencidoParaQuemAbre } from "@/lib/publico/validade-server";
import { LinkVencido } from "@/components/public/link-vencido";

export const dynamic = "force-dynamic";
/** O título é o nome do arquivo ao salvar em PDF */
export async function generateMetadata({ params }: { params: Promise<{ token: string }> }) {
  const p = await prisma.pedidoCompraInterno.findUnique({ where: { tokenPublico: (await params).token }, select: { numero: true, status: true, empresa: { select: { nome: true, nomeFantasia: true } } } });
  const partes = p && !pedidoCompraCancelado(p.status) ? [`Pedido de compra ${p.numero}`, p.empresa.nomeFantasia || p.empresa.nome] : [];
  return { ...tituloDeArquivo(partes, "Pedido de compra"), robots: { index: false, follow: false } };
}

/**
 * O Pedido de Compra para o fornecedor, sem login (link com token, sem nenhum preço): ver, imprimir
 * ou salvar em PDF. `?imprimir=1` (o "Baixar PDF" da tela) já abre o diálogo de impressão.
 */
export default async function PedidoCompraPublicoPage({ params, searchParams }: {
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
      itens: { orderBy: { id: "asc" }, include: { produto: { select: { nome: true } } } },
      fornecedor: { select: { nome: true, documento: true, email: true, telefone: true } },
      comprador: { select: { nome: true, email: true, telefone: true } },
      ordemServico: { select: { id: true, numero: true } },
      orcamento: { select: { id: true, codigo: true, ordensServico: { select: { ordemServico: { select: { id: true, numero: true } } }, take: 1 } } },
    },
  });
  if (!p) notFound();
  // SEG-12: cancelado, o fornecedor vê só "cancelado" (antes: o aviso e o pedido inteiro, com itens e quantidades)
  if (pedidoCompraCancelado(p.status)) return <DocumentoCancelado />;
  // SEG-12: 180 dias desde o último envio ao fornecedor (quem está logado no sistema, na empresa do pedido, abre sempre)
  if (await linkVencidoParaQuemAbre({ empresaId: p.empresaId }, enviosDoPedidoCompra(p))) return <LinkVencido />;

  return (
    <>
      <style>{`
        @page { size: A4; margin: 1.5cm; }
        @media print { html, body { background: white !important; } .print-hide { display: none !important; } }
      `}</style>
      <div className="min-h-screen bg-surface-page py-4 sm:py-6 print:min-h-0 print:bg-white print:py-0">
        <div className="max-w-4xl mx-auto bg-white p-4 sm:p-6 md:p-10 sm:rounded-2xl shadow-card print:shadow-none print:rounded-none print:p-0">
          <PedidoCompraDocumento
            empresa={p.empresa}
            pedido={{
              numero: p.numero, emitidoEm: p.criadoEm, prazoNecessario: p.prazoNecessario, observacao: p.observacao, motivo: p.motivo,
              origem: origemDoPedidoCompleto(p), comprador: p.comprador, fornecedor: p.fornecedor,
              itens: p.itens.map((i) => ({ descricao: i.descricao, produtoNome: i.produto?.nome ?? null, quantidade: Number(i.quantidade), unidade: i.unidade })),
            }}
          />
        </div>
        {sp.imprimir === "1" ? <AutoPrint /> : <BotaoImprimir />}
      </div>
    </>
  );
}
