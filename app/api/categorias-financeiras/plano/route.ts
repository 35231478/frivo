import { NextRequest } from "next/server";
import { prisma } from "@/lib/prisma";
import { CAMPOS_CATEGORIA, criarCategoria, usoDasCategorias } from "@/lib/financeiro/plano-categorias-server";
import { criarSchema, json, respostaErro, sessaoPlano } from "@/lib/financeiro/plano-categorias-rotas";

/** O plano inteiro da empresa (grupos e categorias, ativas e inativas) e o uso das que estão "A classificar" */
export async function GET() {
  const s = await sessaoPlano("listar");
  if ("resposta" in s) return s.resposta;
  const itens = await prisma.categoriaFinanceira.findMany({ where: { empresaId: s.empresaId }, select: CAMPOS_CATEGORIA, orderBy: { nome: "asc" } });
  const semTipo = itens.filter((c) => !c.tipo && !c.grupo).map((c) => c.id);
  const uso = semTipo.length ? await usoDasCategorias(s.empresaId, semTipo) : new Map();
  return json({ itens, uso: Object.fromEntries(uso) });
}

/** Cadastrar: categoria (no grupo escolhido, ou sem grupo) ou grupo (com o código) */
export async function POST(req: NextRequest) {
  const s = await sessaoPlano("criar");
  if ("resposta" in s) return s.resposta;
  try {
    const d = criarSchema.parse(await req.json().catch(() => null));
    return json(await criarCategoria(s.empresaId, d), 201);
  } catch (e) { return respostaErro(e); }
}
