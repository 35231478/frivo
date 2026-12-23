import { NextRequest, NextResponse } from "next/server";
import { exigirPermissao } from "@/lib/permissoes-server";
import { errosDoZod, licitacaoSchema } from "@/lib/licitacoes/regras";
import { criarLicitacao, listarLicitacoes, pessoasDaEmpresa } from "@/lib/licitacoes/servidor";
import { editalDoForm, responderLicitacao, textosDoForm } from "@/lib/licitacoes/rotas";

/**
 * GET /api/licitacoes — Licitações, fase 1: os cartões abertos do quadro e as pessoas que podem ser responsáveis.
 * `?encerradas=1` traz as encerradas e o resumo. Pede Licitações › Visualizar (e o módulo ligado).
 */
export async function GET(req: NextRequest) {
  const guard = await exigirPermissao("licitacao", "visualizar");
  if (guard.erro) return guard.resposta;
  const empresaId = guard.session.user!.empresaId;
  return responderLicitacao(async () => {
    const [lista, pessoas] = await Promise.all([
      listarLicitacoes(empresaId, { encerradas: req.nextUrl.searchParams.get("encerradas") === "1" }),
      pessoasDaEmpresa(empresaId),
    ]);
    return { ...lista, pessoas };
  });
}

/** POST (multipart) — cadastra o cartão (e, opcional, o PDF do edital). Pede Licitações › Criar. */
export async function POST(req: NextRequest) {
  const guard = await exigirPermissao("licitacao", "criar");
  if (guard.erro) return guard.resposta;
  const u = guard.session.user!;
  const form = await req.formData().catch(() => null);
  if (!form) return NextResponse.json({ erro: "Dados inválidos. Confira os campos e tente de novo." }, { status: 400 });
  const parsed = licitacaoSchema.safeParse(textosDoForm(form));
  if (!parsed.success) return NextResponse.json(errosDoZod(parsed.error.issues), { status: 400 });
  return responderLicitacao(async () => criarLicitacao(u.empresaId, u.id, parsed.data, await editalDoForm(form)), 201);
}
