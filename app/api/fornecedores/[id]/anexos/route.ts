import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { decodificarDataUrl, validarArquivoUpload } from "@/lib/anexos-server";
import { camposDoArquivo, criarComArquivo, guardar } from "@/lib/arquivos/servidor";
import { SELECT_ANEXO_FORNECEDOR, anexosDoFornecedor, exigirAnexosFornecedor, fornecedorDaEmpresa } from "@/lib/cadastros/fornecedor-anexos-server";
import { anexoRepetido } from "@/lib/anexos-excluidos-server";

type Params = { params: Promise<{ id: string }> };

const NAO_ENCONTRADO = () => NextResponse.json({ erro: "Fornecedor não encontrado. Atualize a página." }, { status: 404 });

/** Os anexos do fornecedor (só os dados; o arquivo sai em /anexos/[anexoId]). Fornecedor de outra empresa: 404. */
export async function GET(_: NextRequest, { params }: Params) {
  const g = await exigirAnexosFornecedor("ver");
  if ("resposta" in g) return g.resposta;
  const empresaId = g.sessao.user.empresaId;
  const { id } = await params;
  if (!(await fornecedorDaEmpresa(empresaId, id))) return NAO_ENCONTRADO();
  return NextResponse.json(await anexosDoFornecedor(empresaId, id), { headers: { "Cache-Control": "private, no-store" } });
}

/**
 * Envia um arquivo (campo `arquivo`) para o fornecedor: as mesmas regras do anexo do cliente (PDF, Word, Excel e
 * imagens, até 5 MB, tipo decidido pelos BYTES). O arquivo vai para o armazenamento fora do banco (sem ele, fica no
 * banco, pendente).
 */
export async function POST(req: NextRequest, { params }: Params) {
  const g = await exigirAnexosFornecedor("gravar");
  if ("resposta" in g) return g.resposta;
  const empresaId = g.sessao.user.empresaId;
  const { id } = await params;
  if (!(await fornecedorDaEmpresa(empresaId, id))) return NAO_ENCONTRADO();

  const form = await req.formData().catch(() => null);
  const file = form?.get("arquivo");
  if (!(file instanceof File)) return NextResponse.json({ erro: "Nenhum arquivo enviado." }, { status: 400 });
  const v = await validarArquivoUpload(file);
  if (!v.ok) return NextResponse.json({ erro: v.erro }, { status: 400 });
  const a = v.arquivo;
  const igual = await anexoRepetido("FORNECEDOR", empresaId, id, a);
  if (igual) return NextResponse.json({ ...(await prisma.fornecedorAnexo.findUnique({ where: { id: igual }, select: SELECT_ANEXO_FORNECEDOR })), repetido: true });

  const gs = await guardar(empresaId, "fornecedor-anexo", decodificarDataUrl(a.conteudo) ?? new Uint8Array(), a.tipo);
  const anexo = await criarComArquivo([gs.ok ? gs : null], () => prisma.fornecedorAnexo.create({
    data: { empresaId, fornecedorId: id, nome: a.nome, tipo: a.tipo, tamanho: a.tamanho, criadoPorId: g.sessao.user.id, ...camposDoArquivo(gs, a.conteudo) },
    select: SELECT_ANEXO_FORNECEDOR,
  }));
  return NextResponse.json(anexo, { status: 201 });
}
