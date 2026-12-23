import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { CACHE_ARQUIVO_FIXO_SEGUNDOS, respostaDoArquivo } from "@/lib/arquivos/servidor";
import { registrarTrilha } from "@/lib/auditoria/trilha-server";
import { MAX_DESCRICAO_FOTO } from "@/lib/produtos/fotos";
import { exigirFotosProduto, SELECT_FOTO_PRODUTO } from "@/lib/produtos/fotos-server";

type Params = { params: Promise<{ id: string; fotoId: string }> };

const NAO_ENCONTRADA = () => NextResponse.json({ erro: "Foto não encontrada. Atualize a página." }, { status: 404 });

/** A imagem (?inline=1 mostra; sem ele, baixa). De outra empresa ou de outro produto: 404. */
export async function GET(req: NextRequest, { params }: Params) {
  const g = await exigirFotosProduto("ver");
  if ("resposta" in g) return g.resposta;
  const empresaId = g.sessao.user.empresaId;
  const { id, fotoId } = await params;
  const foto = await prisma.produtoFoto.findFirst({ where: { id: fotoId, produtoId: id, empresaId }, select: { nome: true, tipo: true, tamanho: true, conteudo: true, chaveArquivo: true } });
  if (!foto) return NAO_ENCONTRADA();
  return respostaDoArquivo(empresaId, foto, req.nextUrl.searchParams.get("inline") === "1", { cacheSegundos: CACHE_ARQUIVO_FIXO_SEGUNDOS });
}

/** Muda a descrição da foto */
export async function PATCH(req: NextRequest, { params }: Params) {
  const g = await exigirFotosProduto("gravar");
  if ("resposta" in g) return g.resposta;
  const { id, fotoId } = await params;
  const corpo = await req.json().catch(() => null);
  if (typeof corpo?.descricao !== "string") return NextResponse.json({ erro: "Informar a descrição da foto." }, { status: 400 });
  const where = { id: fotoId, produtoId: id, empresaId: g.sessao.user.empresaId };
  const { count } = await prisma.produtoFoto.updateMany({ where, data: { descricao: corpo.descricao.trim().slice(0, MAX_DESCRICAO_FOTO) || null } });
  return count ? NextResponse.json(await prisma.produtoFoto.findFirst({ where, select: SELECT_FOTO_PRODUTO })) : NAO_ENCONTRADA();
}

/** Tira a foto do produto (a linha sai; o arquivo no armazenamento fica, como nos anexos do fornecedor) */
export async function DELETE(_: NextRequest, { params }: Params) {
  const g = await exigirFotosProduto("gravar");
  if ("resposta" in g) return g.resposta;
  const empresaId = g.sessao.user.empresaId;
  const { id, fotoId } = await params;
  const where = { id: fotoId, produtoId: id, empresaId };
  const era = await prisma.produtoFoto.findFirst({ where, select: { nome: true, produto: { select: { nome: true } } } });
  if (!era || !(await prisma.produtoFoto.deleteMany({ where })).count) return NAO_ENCONTRADA();
  await registrarTrilha({ empresaId, usuarioId: g.sessao.user.id, grupo: "CADASTRO", acao: "Excluiu a foto do produto", nome: era.produto.nome });
  return NextResponse.json({ ok: true });
}
