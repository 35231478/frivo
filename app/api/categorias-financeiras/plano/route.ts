import { NextRequest } from "next/server";
import { prisma } from "@/lib/prisma";
import { CAMPOS_CATEGORIA, criarCategoria, usoDasCategorias } from "@/lib/financeiro/plano-categorias-server";
import { criarSchema, json, respostaErro, sessaoPlano } from "@/lib/financeiro/plano-categorias-rotas";
import type { UsoCategoria } from "@/lib/financeiro/plano-categorias";

/**
 * O plano inteiro da empresa (grupos e categorias, ativas e inativas), o uso das que estão "A classificar" e
 * `usadas`: as categorias com uso, que o DELETE inativa em vez de excluir (a tela mostra "Inativar" nelas)
 */
export async function GET() {
  const s = await sessaoPlano("listar");
  if ("resposta" in s) return s.resposta;
  const itens = await prisma.categoriaFinanceira.findMany({ where: { empresaId: s.empresaId }, select: CAMPOS_CATEGORIA, orderBy: { nome: "asc" } });
  const categorias = itens.filter((c) => !c.grupo).map((c) => c.id);
  const uso = categorias.length ? await usoDasCategorias(s.empresaId, categorias) : new Map<string, UsoCategoria>();
  const semTipo = new Set(itens.filter((c) => !c.tipo && !c.grupo).map((c) => c.id));
  return json({
    itens,
    uso: Object.fromEntries([...uso].filter(([id]) => semTipo.has(id))),
    usadas: [...uso].filter(([, u]) => Object.values(u).some((n) => n > 0)).map(([id]) => id),
  });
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
