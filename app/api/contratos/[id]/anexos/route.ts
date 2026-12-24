import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { exigirPermissao } from "@/lib/permissoes-server";
import { validarArquivoUpload } from "@/lib/anexos-server";
import { anexoRepetido } from "@/lib/anexos-excluidos-server";

type Params = { params: Promise<{ id: string }> };

export async function GET(_: NextRequest, { params }: Params) {
  const guard = await exigirPermissao("contratos", "visualizar");
  if (guard.erro) return guard.resposta;
  const { session } = guard;
  const { id } = await params;
  const empresaId = session.user!.empresaId;

  const contrato = await prisma.contrato.findFirst({ where: { id, empresaId } });
  if (!contrato) return NextResponse.json({ erro: "Contrato não encontrado. Atualize a página." }, { status: 404 });

  const anexos = await prisma.anexoContrato.findMany({
    where: { contratoId: id, empresaId },
    select: { id: true, nome: true, tipo: true, tamanho: true, categoria: true, criadoEm: true },
    orderBy: { criadoEm: "desc" },
  });

  return NextResponse.json(anexos);
}

export async function POST(req: NextRequest, { params }: Params) {
  const guard = await exigirPermissao("contratos", "editar");
  if (guard.erro) return guard.resposta;
  const { session } = guard;
  const { id } = await params;
  const empresaId = session.user!.empresaId;

  const contrato = await prisma.contrato.findFirst({ where: { id, empresaId } });
  if (!contrato) return NextResponse.json({ erro: "Contrato não encontrado. Atualize a página." }, { status: 404 });

  const formData = await req.formData().catch(() => new FormData());
  const file = formData.get("arquivo") as File | null;
  const categoria = (formData.get("categoria") as string | null) || "ANEXO";

  if (!file) return NextResponse.json({ erro: "Nenhum arquivo enviado." }, { status: 400 });
  // Tipo decidido pelo conteúdo (não pelo que o navegador declara)
  const v = await validarArquivoUpload(file);
  if (!v.ok) return NextResponse.json({ erro: v.erro }, { status: 400 });
  const { nome, tipo, tamanho, conteudo } = v.arquivo;
  // O mesmo arquivo de novo, na mesma categoria (reenvio depois de uma queda, clique dobrado): devolve o que já está
  const igual = await anexoRepetido("CONTRATO", empresaId, id, v.arquivo, { categoria });
  if (igual) return NextResponse.json({ ...(await prisma.anexoContrato.findUnique({ where: { id: igual }, select: { id: true, nome: true, tipo: true, tamanho: true, categoria: true, criadoEm: true } })), repetido: true });

  const anexo = await prisma.anexoContrato.create({
    data: { empresaId, contratoId: id, nome, tipo, tamanho, conteudo, categoria },
    select: { id: true, nome: true, tipo: true, tamanho: true, categoria: true, criadoEm: true },
  });

  return NextResponse.json(anexo, { status: 201 });
}
