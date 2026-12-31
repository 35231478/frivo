import { NextRequest, NextResponse } from "next/server";
import { exigirPermissao } from "@/lib/permissoes-server";
import { prisma } from "@/lib/prisma";
import { erroNoCampo } from "@/lib/forms/erros-server";
import { decodificarDataUrl, validarArquivoUpload, type ArquivoValidado } from "@/lib/anexos-server";
import { camposDoArquivo, criarComArquivo, guardar } from "@/lib/arquivos/servidor";
import { MSG_TIPO_ANEXO_RECEBER, TAMANHO_MAX_ANEXO_RECEBER, TIPOS_ANEXO_RECEBER, erroDoArquivo } from "@/lib/financeiro/anexos-receber";
import { SELECT_ANEXO_PAGAR, anexoPagarParaView, anexosDaContaPagar, contaPagarParaAnexos } from "@/lib/financeiro/anexos-pagar-server";
import { TAMANHO_MAX_XML } from "@/lib/compras/nfe";
import { anexoXmlNfe } from "@/lib/financeiro/documento-despesa-server";
import { registrarEventoCP } from "@/lib/financeiro/conta-pagar-evento-server";
import { recusaFolha } from "@/lib/financeiro/sigilo-folha-server";
import { anexoRepetido } from "@/lib/anexos-excluidos-server";

type Params = { params: Promise<{ id: string }> };

const NAO_ENCONTRADA = () => NextResponse.json({ erro: "Registro não encontrado. Atualize a página." }, { status: 404 });

/** Os anexos da despesa (só os dados; o arquivo sai em /anexos/[anexoId]). Conta de outra empresa: 404. */
export async function GET(_: NextRequest, { params }: Params) {
  const guard = await exigirPermissao("financeiro", "visualizar");
  if (guard.erro) return guard.resposta;
  const empresaId = guard.session.user!.empresaId;
  const { id } = await params;
  const folha = await recusaFolha(guard.session.user!, id);
  if (folha) return folha;
  if (!(await contaPagarParaAnexos(empresaId, id))) return NAO_ENCONTRADA();
  return NextResponse.json(await anexosDaContaPagar(empresaId, id), { headers: { "Cache-Control": "private, no-store" } });
}

/**
 * Envia um ou mais arquivos (campo `arquivo`, repetido) para a despesa: as mesmas regras da receita (PDF e imagem, até
 * 5 MB cada, tipo decidido pelos BYTES) e, só aqui, o XML de uma NF-e válida (o documento do Ler documento, servido
 * sempre como download). Um arquivo recusado recusa o envio inteiro, com o nome dele no campo "anexos";
 * nada é gravado. Cada arquivo vai para o armazenamento fora do banco (sem ele, fica no banco, pendente).
 */
export async function POST(req: NextRequest, { params }: Params) {
  const guard = await exigirPermissao("financeiro", "fluxoCaixa");
  if (guard.erro) return guard.resposta;
  const { session } = guard;
  const empresaId = session.user!.empresaId;
  const { id } = await params;
  const folha = await recusaFolha(guard.session.user!, id);
  if (folha) return folha;
  if (!(await contaPagarParaAnexos(empresaId, id))) return NAO_ENCONTRADA();

  const form = await req.formData().catch(() => null);
  const arquivos = (form?.getAll("arquivo") ?? []).filter((f): f is File => f instanceof File);
  if (!arquivos.length) return erroNoCampo("anexos", "Nenhum arquivo enviado.");

  const validos: ArquivoValidado[] = [];
  for (const file of arquivos) {
    // O XML da NF-e (o documento lido pelo Ler documento): aceito só quando é uma NF-e válida, até 2 MB
    if (file.size <= TAMANHO_MAX_XML) {
      const xml = anexoXmlNfe(new Uint8Array(await file.arrayBuffer()), file.name || "nfe.xml");
      if (xml) { validos.push(xml); continue; }
    }
    const v = await validarArquivoUpload(file, { tipos: TIPOS_ANEXO_RECEBER, tamanhoMax: TAMANHO_MAX_ANEXO_RECEBER, mensagemTipo: MSG_TIPO_ANEXO_RECEBER });
    if (!v.ok) return erroNoCampo("anexos", erroDoArquivo(file.name || "arquivo", v.erro));
    validos.push(v.arquivo);
  }

  // O mesmo arquivo de novo (reenvio depois de uma queda, clique dobrado): a tela envia um por pedido
  const igual = validos.length === 1 && await anexoRepetido("CONTA_PAGAR", empresaId, id, validos[0]);
  if (igual) return NextResponse.json([{ ...anexoPagarParaView(await prisma.contaPagarAnexo.findUniqueOrThrow({ where: { id: igual }, select: SELECT_ANEXO_PAGAR })), repetido: true }]);

  const gs = await Promise.all(validos.map((a) => guardar(empresaId, "conta-pagar-anexo", decodificarDataUrl(a.conteudo) ?? new Uint8Array(), a.tipo)));
  const criados = await criarComArquivo(gs.map((g) => (g.ok ? g : null)), () => prisma.$transaction(async (tx) => {
    const linhas = [];
    for (const [i, a] of validos.entries()) {
      linhas.push(await tx.contaPagarAnexo.create({
        data: {
          empresaId, contaPagarId: id, nome: a.nome, tipo: a.tipo, tamanho: a.tamanho, criadoPorId: session.user!.id,
          ...camposDoArquivo(gs[i], a.conteudo),
        },
        select: SELECT_ANEXO_PAGAR,
      }));
    }
    // A linha do tempo da conta diz o que entrou e quem enviou, como na receita
    await registrarEventoCP({ empresaId, contaPagarId: id, tipo: "ANEXO_ADICIONADO", detalhe: validos.map((a) => a.nome).join(", "), usuarioId: session.user!.id }, tx);
    return linhas;
  }));

  return NextResponse.json(criados.map((a) => anexoPagarParaView(a)), { status: 201 });
}
