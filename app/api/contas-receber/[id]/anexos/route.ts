import { NextRequest, NextResponse } from "next/server";
import { exigirPermissao } from "@/lib/permissoes-server";
import { prisma } from "@/lib/prisma";
import { erroNoCampo } from "@/lib/forms/erros-server";
import { decodificarDataUrl, validarArquivoUpload, type ArquivoValidado } from "@/lib/anexos-server";
import { camposDoArquivo, criarComArquivo, guardar } from "@/lib/arquivos/servidor";
import { registrarEventoCR } from "@/lib/financeiro/conta-receber-server";
import { MSG_TIPO_ANEXO_RECEBER, TAMANHO_MAX_ANEXO_RECEBER, TIPOS_ANEXO_RECEBER, erroDoArquivo } from "@/lib/financeiro/anexos-receber";
import { SELECT_ANEXO_RECEBER, anexoParaView, anexosDaConta, contaParaAnexos } from "@/lib/financeiro/anexos-receber-server";
import { anexoRepetido } from "@/lib/anexos-excluidos-server";

type Params = { params: Promise<{ id: string }> };

const NAO_ENCONTRADA = () => NextResponse.json({ erro: "Registro não encontrado. Atualize a página." }, { status: 404 });

/** Os anexos da conta (só os dados; o arquivo sai em /anexos/[anexoId]). Conta de outra empresa (ou excluída): 404. */
export async function GET(_: NextRequest, { params }: Params) {
  const guard = await exigirPermissao("financeiro", "contasReceber");
  if (guard.erro) return guard.resposta;
  const empresaId = guard.session.user!.empresaId;
  const { id } = await params;
  if (!(await contaParaAnexos(empresaId, id))) return NAO_ENCONTRADA();
  return NextResponse.json(await anexosDaConta(empresaId, id), { headers: { "Cache-Control": "private, no-store" } });
}

/**
 * Envia um ou mais arquivos (campo `arquivo`, repetido) para a conta. PDF e imagem, até 5 MB cada, com o tipo decidido
 * pelos BYTES (um HTML/SVG disfarçado não entra). Um arquivo recusado recusa o envio inteiro, com o nome dele no campo
 * "anexos"; nada é gravado. Cada arquivo vai para o armazenamento fora do banco (sem ele, fica no banco, pendente) e as
 * linhas são criadas juntas: se o banco falhar, os arquivos enviados são apagados.
 */
export async function POST(req: NextRequest, { params }: Params) {
  const guard = await exigirPermissao("financeiro", "contasReceber");
  if (guard.erro) return guard.resposta;
  const { session } = guard;
  const empresaId = session.user!.empresaId;
  const { id } = await params;
  if (!(await contaParaAnexos(empresaId, id))) return NAO_ENCONTRADA();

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
  const igual = validos.length === 1 && await anexoRepetido("CONTA_RECEBER", empresaId, id, validos[0]);
  if (igual) return NextResponse.json([{ ...anexoParaView(await prisma.contaReceberAnexo.findUniqueOrThrow({ where: { id: igual }, select: SELECT_ANEXO_RECEBER })), repetido: true }]);

  // ARQUIVOS FORA DO BANCO: envia e confere cada um; sem armazenamento (ou se falhar) fica no banco, marcado para migrar
  const gs = await Promise.all(validos.map((a) => guardar(empresaId, "conta-receber-anexo", decodificarDataUrl(a.conteudo) ?? new Uint8Array(), a.tipo)));
  const criados = await criarComArquivo(gs.map((g) => (g.ok ? g : null)), () => prisma.$transaction(async (tx) => {
    const linhas = [];
    for (const [i, a] of validos.entries()) {
      linhas.push(await tx.contaReceberAnexo.create({
        data: {
          empresaId, contaReceberId: id, nome: a.nome, tipo: a.tipo, tamanho: a.tamanho, criadoPorId: session.user!.id,
          ...camposDoArquivo(gs[i], a.conteudo),
        },
        select: SELECT_ANEXO_RECEBER,
      }));
    }
    // A linha do tempo da conta diz o que entrou e quem enviou
    await registrarEventoCR({ empresaId, contaReceberId: id, tipo: "ANEXO_ADICIONADO", detalhe: validos.map((a) => a.nome).join(", "), usuarioId: session.user!.id }, tx);
    return linhas;
  }));

  return NextResponse.json(criados.map((a) => anexoParaView(a)), { status: 201 });
}
