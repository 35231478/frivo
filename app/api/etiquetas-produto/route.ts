import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { CADASTROS } from "@/lib/cadastros/registro";
import { exigirCadastro } from "@/lib/cadastros/rotas";
import { impressaoSchema } from "@/lib/produtos/etiqueta-server";

/** Guarda a impressão de etiquetas com nome, para repetir depois. Quem vê a lista de produtos imprime e guarda. */
export async function POST(req: NextRequest) {
  const g = await exigirCadastro(CADASTROS.produtos, "listar");
  if ("resposta" in g) return g.resposta;
  const { empresaId, id: criadoPorId } = g.sessao.user;
  const r = impressaoSchema.safeParse(await req.json().catch(() => null));
  if (!r.success) return NextResponse.json({ erro: r.error.issues[0]?.message ?? "Dados inválidos. Confira os campos e tente de novo." }, { status: 400 });
  const { nome, config } = r.data;
  const ids = [...new Set(config.ids)];
  // Só produtos da empresa entram na impressão
  const daEmpresa = new Set((await prisma.produto.findMany({ where: { empresaId, id: { in: ids } }, select: { id: true } })).map((p) => p.id));
  const validos = ids.filter((id) => daEmpresa.has(id));
  if (!validos.length) return NextResponse.json({ erro: "Produto não encontrado. Atualize a página." }, { status: 404 });
  const quantidades = Object.fromEntries(Object.entries(config.quantidades).filter(([id]) => daEmpresa.has(id)));
  const item = await prisma.etiquetaImpressao.create({ data: { empresaId, nome, criadoPorId, config: { ...config, ids: validos, quantidades } }, select: { id: true, nome: true } });
  return NextResponse.json(item, { status: 201 });
}
