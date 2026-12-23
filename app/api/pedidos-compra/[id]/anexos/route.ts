import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { erroNoCampo } from "@/lib/forms/erros-server";
import { decodificarDataUrl, validarArquivoUpload, type ArquivoValidado } from "@/lib/anexos-server";
import { camposDoArquivo, criarComArquivo, guardar } from "@/lib/arquivos/servidor";
import { MSG_TIPO_ANEXO_RECEBER, TAMANHO_MAX_ANEXO_RECEBER, TIPOS_ANEXO_RECEBER, erroDoArquivo } from "@/lib/financeiro/anexos-receber";
import { SELECT_ANEXO_PEDIDO, anexoPedidoParaView, anexosDoPedido, exigirAnexosPedido } from "@/lib/compras/anexos-server";
import { anexoRepetido } from "@/lib/anexos-excluidos-server";

type Params = { params: Promise<{ id: string }> };

/** Os anexos da compra (só os dados; o arquivo sai em /anexos/[anexoId]). Pedido de outra empresa: 404. */
export async function GET(_: NextRequest, { params }: Params) {
  const { id } = await params;
  const g = await exigirAnexosPedido(id, "ver");
  if ("resposta" in g) return g.resposta;
  return NextResponse.json(await anexosDoPedido(g.empresaId, id), { headers: { "Cache-Control": "private, no-store" } });
}

/** Envia um ou mais arquivos (campo `arquivo`, repetido): PDF e imagem, até 5 MB cada, tipo decidido pelos bytes. */
export async function POST(req: NextRequest, { params }: Params) {
  const { id } = await params;
  const g = await exigirAnexosPedido(id, "gravar");
  if ("resposta" in g) return g.resposta;
  const { empresaId, usuarioId } = g;
  const form = await req.formData().catch(() => null);
  const arquivos = (form?.getAll("arquivo") ?? []).filter((f): f is File => f instanceof File);
  if (!arquivos.length) return erroNoCampo("anexos", "Nenhum arquivo enviado.");

  const validos: ArquivoValidado[] = [];
  for (const file of arquivos) {
    const v = await validarArquivoUpload(file, { tipos: TIPOS_ANEXO_RECEBER, tamanhoMax: TAMANHO_MAX_ANEXO_RECEBER, mensagemTipo: MSG_TIPO_ANEXO_RECEBER });
    if (!v.ok) return erroNoCampo("anexos", erroDoArquivo(file.name || "arquivo", v.erro));
    validos.push(v.arquivo);
  }
  // O mesmo arquivo de novo (reenvio depois de uma queda, clique dobrado): a tela envia um por pedido
  const igual = validos.length === 1 && await anexoRepetido("PEDIDO_COMPRA", empresaId, id, validos[0]);
  if (igual) return NextResponse.json([{ ...anexoPedidoParaView(await prisma.pedidoCompraAnexo.findUniqueOrThrow({ where: { id: igual }, select: SELECT_ANEXO_PEDIDO })), repetido: true }]);

  const gs = await Promise.all(validos.map((a) => guardar(empresaId, "pedido-compra-anexo", decodificarDataUrl(a.conteudo) ?? new Uint8Array(), a.tipo)));
  const criados = await criarComArquivo(gs.map((x) => (x.ok ? x : null)), () => prisma.$transaction(async (tx) => {
    const linhas = [];
    for (const [i, a] of validos.entries()) {
      linhas.push(await tx.pedidoCompraAnexo.create({
        data: { empresaId, pedidoId: id, nome: a.nome, tipo: a.tipo, tamanho: a.tamanho, criadoPorId: usuarioId, ...camposDoArquivo(gs[i], a.conteudo) }, select: SELECT_ANEXO_PEDIDO,
      }));
    }
    return linhas;
  }));
  return NextResponse.json(criados.map(anexoPedidoParaView), { status: 201 });
}
