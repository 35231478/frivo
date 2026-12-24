import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { decodificarDataUrl, validarArquivoUpload } from "@/lib/anexos-server";
import { camposDoArquivo, criarComArquivo, guardar } from "@/lib/arquivos/servidor";
import { anexoRepetido } from "@/lib/anexos-excluidos-server";
import { SELECT_ANEXO_LOCAL, anexosDoLocal, exigirLocal, localDaEmpresa } from "@/lib/localizacoes/anexos-server";

type Params = { params: Promise<{ id: string }> };
const NAO_ENCONTRADO = () => NextResponse.json({ erro: "Local não encontrado. Atualize a página." }, { status: 404 });

/** Os anexos do local (só os dados; o arquivo sai em /anexos/[anexoId]). Local de outra empresa: 404. */
export async function GET(_: NextRequest, { params }: Params) {
  const g = await exigirLocal("visualizar");
  if ("resposta" in g) return g.resposta;
  const { id } = await params;
  if (!(await localDaEmpresa(g.usuario.empresaId, id))) return NAO_ENCONTRADO();
  return NextResponse.json((await anexosDoLocal(g.usuario.empresaId, id)) ?? [], { headers: { "Cache-Control": "private, no-store" } });
}

/** Envia um arquivo (campo `arquivo`): as mesmas regras do anexo do cliente, com o tipo decidido pelos BYTES. */
export async function POST(req: NextRequest, { params }: Params) {
  const g = await exigirLocal("editar");
  if ("resposta" in g) return g.resposta;
  const { empresaId, id: criadoPorId } = g.usuario;
  const { id } = await params;
  if (!(await localDaEmpresa(empresaId, id))) return NAO_ENCONTRADO();

  const form = await req.formData().catch(() => null);
  const file = form?.get("arquivo");
  if (!(file instanceof File)) return NextResponse.json({ erro: "Nenhum arquivo enviado." }, { status: 400 });
  const v = await validarArquivoUpload(file);
  if (!v.ok) return NextResponse.json({ erro: v.erro }, { status: 400 });
  const a = v.arquivo;
  const igual = await anexoRepetido("UNIDADE", empresaId, id, a);
  if (igual) return NextResponse.json({ ...(await prisma.unidadeAnexo.findUnique({ where: { id: igual }, select: SELECT_ANEXO_LOCAL })), repetido: true });

  const gs = await guardar(empresaId, "unidade-anexo", decodificarDataUrl(a.conteudo) ?? new Uint8Array(), a.tipo);
  const anexo = await criarComArquivo([gs.ok ? gs : null], () => prisma.unidadeAnexo.create({
    data: { empresaId, unidadeId: id, nome: a.nome, tipo: a.tipo, tamanho: a.tamanho, criadoPorId, ...camposDoArquivo(gs, a.conteudo) },
    select: SELECT_ANEXO_LOCAL,
  }));
  return NextResponse.json(anexo, { status: 201 });
}
