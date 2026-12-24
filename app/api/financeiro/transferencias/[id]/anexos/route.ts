import { NextRequest, NextResponse } from "next/server";
import { exigirPermissao } from "@/lib/permissoes-server";
import { prisma } from "@/lib/prisma";
import { erroNoCampo } from "@/lib/forms/erros-server";
import { decodificarDataUrl, validarArquivoUpload, type ArquivoValidado } from "@/lib/anexos-server";
import { camposDoArquivo, criarComArquivo, guardar } from "@/lib/arquivos/servidor";
import { MSG_TIPO_ANEXO_RECEBER, TAMANHO_MAX_ANEXO_RECEBER, TIPOS_ANEXO_RECEBER, erroDoArquivo } from "@/lib/financeiro/anexos-receber";
import { SELECT_ANEXO_TRANSFERENCIA, anexoTransferenciaParaView, anexosDaTransferencia, transferenciaParaAnexos } from "@/lib/financeiro/anexos-transferencia-server";

type Params = { params: Promise<{ id: string }> };

const NAO_ENCONTRADA = () => NextResponse.json({ erro: "Transferência não encontrada. Atualize a página." }, { status: 404 });

/** Os anexos da transferência (só os dados; o arquivo sai em /anexos/[anexoId]). De outra empresa: 404. */
export async function GET(_: NextRequest, { params }: Params) {
  const guard = await exigirPermissao("financeiro", "fluxoCaixa");
  if (guard.erro) return guard.resposta;
  const empresaId = guard.session.user!.empresaId;
  const { id } = await params;
  if (!(await transferenciaParaAnexos(empresaId, id))) return NAO_ENCONTRADA();
  return NextResponse.json(await anexosDaTransferencia(empresaId, id), { headers: { "Cache-Control": "private, no-store" } });
}

/**
 * Envia um ou mais arquivos (campo `arquivo`, repetido), com as regras dos anexos das contas: PDF e imagem, até 5 MB
 * cada, tipo decidido pelos BYTES. Um arquivo recusado recusa o envio inteiro, com o nome dele no campo "anexos".
 */
export async function POST(req: NextRequest, { params }: Params) {
  const guard = await exigirPermissao("financeiro", "fluxoCaixa");
  if (guard.erro) return guard.resposta;
  const u = guard.session.user!;
  const empresaId = u.empresaId;
  const { id } = await params;
  if (!(await transferenciaParaAnexos(empresaId, id))) return NAO_ENCONTRADA();

  const form = await req.formData().catch(() => null);
  const arquivos = (form?.getAll("arquivo") ?? []).filter((f): f is File => f instanceof File);
  if (!arquivos.length) return erroNoCampo("anexos", "Nenhum arquivo enviado.");

  const validos: ArquivoValidado[] = [];
  for (const file of arquivos) {
    const v = await validarArquivoUpload(file, { tipos: TIPOS_ANEXO_RECEBER, tamanhoMax: TAMANHO_MAX_ANEXO_RECEBER, mensagemTipo: MSG_TIPO_ANEXO_RECEBER });
    if (!v.ok) return erroNoCampo("anexos", erroDoArquivo(file.name || "arquivo", v.erro));
    validos.push(v.arquivo);
  }

  const gs = await Promise.all(validos.map((a) => guardar(empresaId, "transferencia-anexo", decodificarDataUrl(a.conteudo) ?? new Uint8Array(), a.tipo)));
  const criados = await criarComArquivo(gs.map((g) => (g.ok ? g : null)), () => prisma.$transaction(async (tx) => {
    const linhas = [];
    for (const [i, a] of validos.entries()) {
      linhas.push(await tx.transferenciaContaAnexo.create({
        data: {
          empresaId, transferenciaId: id, nome: a.nome, tipo: a.tipo, tamanho: a.tamanho, criadoPorId: u.id,
          ...camposDoArquivo(gs[i], a.conteudo),
        },
        select: SELECT_ANEXO_TRANSFERENCIA,
      }));
    }
    return linhas;
  }));

  return NextResponse.json(criados.map(anexoTransferenciaParaView), { status: 201 });
}
