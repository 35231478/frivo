import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { decodificarDataUrl, validarArquivoUpload } from "@/lib/anexos-server";
import { camposDoArquivo, criarComArquivo, guardar } from "@/lib/arquivos/servidor";
import { MAX_DESCRICAO_FOTO, MAX_FOTOS_PRODUTO, MSG_LIMITE_FOTOS, MSG_TIPO_FOTO, TIPOS_FOTO_PRODUTO } from "@/lib/produtos/fotos";
import { exigirFotosProduto, fotosDoProduto, produtoDaEmpresa, SELECT_FOTO_PRODUTO } from "@/lib/produtos/fotos-server";

type Params = { params: Promise<{ id: string }> };

const NAO_ENCONTRADO = () => NextResponse.json({ erro: "Produto não encontrado. Atualize a página." }, { status: 404 });
class Cheio extends Error {}

/** As fotos do produto, na ordem em que entraram (só os dados; a imagem sai em /fotos/[fotoId]) */
export async function GET(_: NextRequest, { params }: Params) {
  const g = await exigirFotosProduto("ver");
  if ("resposta" in g) return g.resposta;
  const empresaId = g.sessao.user.empresaId;
  const { id } = await params;
  if (!(await produtoDaEmpresa(empresaId, id))) return NAO_ENCONTRADO();
  return NextResponse.json(await fotosDoProduto(empresaId, id), { headers: { "Cache-Control": "private, no-store" } });
}

/** Envia uma foto (campos `arquivo` e `descricao`): só imagem, tipo decidido pelos BYTES, até 5 por produto. */
export async function POST(req: NextRequest, { params }: Params) {
  const g = await exigirFotosProduto("gravar");
  if ("resposta" in g) return g.resposta;
  const empresaId = g.sessao.user.empresaId;
  const { id } = await params;
  if (!(await produtoDaEmpresa(empresaId, id))) return NAO_ENCONTRADO();
  const form = await req.formData().catch(() => null);
  const file = form?.get("arquivo");
  if (!(file instanceof File)) return NextResponse.json({ erro: "Nenhum arquivo enviado." }, { status: 400 });
  const v = await validarArquivoUpload(file);
  if (!v.ok) return NextResponse.json({ erro: v.erro }, { status: 400 });
  const a = v.arquivo;
  if (!TIPOS_FOTO_PRODUTO.includes(a.tipo)) return NextResponse.json({ erro: MSG_TIPO_FOTO }, { status: 400 });
  if (await prisma.produtoFoto.count({ where: { empresaId, produtoId: id } }) >= MAX_FOTOS_PRODUTO) return NextResponse.json({ erro: MSG_LIMITE_FOTOS }, { status: 409 });
  const descricao = String(form?.get("descricao") ?? "").trim().slice(0, MAX_DESCRICAO_FOTO) || null;

  const gs = await guardar(empresaId, "produto-foto", decodificarDataUrl(a.conteudo) ?? new Uint8Array(), a.tipo);
  try {
    // Com o produto travado: dois envios ao mesmo tempo não passam do limite
    const foto = await criarComArquivo([gs.ok ? gs : null], () => prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM produtos WHERE id = ${id} FOR UPDATE`;
      if (await tx.produtoFoto.count({ where: { empresaId, produtoId: id } }) >= MAX_FOTOS_PRODUTO) throw new Cheio();
      return tx.produtoFoto.create({
        data: { empresaId, produtoId: id, nome: a.nome, descricao, tipo: a.tipo, tamanho: a.tamanho, criadoPorId: g.sessao.user.id, ...camposDoArquivo(gs, a.conteudo) },
        select: SELECT_FOTO_PRODUTO,
      });
    }));
    return NextResponse.json(foto, { status: 201 });
  } catch (e) {
    if (e instanceof Cheio) return NextResponse.json({ erro: MSG_LIMITE_FOTOS }, { status: 409 });
    throw e;
  }
}
