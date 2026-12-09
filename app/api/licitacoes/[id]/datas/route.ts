import { NextRequest, NextResponse } from "next/server";
import { exigirPermissao } from "@/lib/permissoes-server";
import { dataSchema } from "@/lib/licitacoes/datas";
import { errosDoZod } from "@/lib/licitacoes/regras";
import { criarData, datasDaLicitacao } from "@/lib/licitacoes/datas-servidor";
import { pessoasDaEmpresa } from "@/lib/licitacoes/servidor";
import { responderLicitacao, veDocumentos } from "@/lib/licitacoes/rotas";

type Params = { params: Promise<{ id: string }> };

/**
 * GET /api/licitacoes/[id]/datas — Licitações, PR C: as datas críticas do cartão, os documentos que vencem antes da
 * sessão (com o módulo Documentos da empresa ligado e a permissão) e as pessoas. Pede Licitações › Visualizar.
 */
export async function GET(_req: NextRequest, { params }: Params) {
  const guard = await exigirPermissao("licitacao", "visualizar");
  if (guard.erro) return guard.resposta;
  const u = guard.session.user!;
  const { id } = await params;
  return responderLicitacao(async () => {
    const [datas, pessoas] = await Promise.all([datasDaLicitacao(u.empresaId, id, { documentos: await veDocumentos(u) }), pessoasDaEmpresa(u.empresaId)]);
    return { ...datas, pessoas };
  });
}

/** POST (JSON) — cadastra uma data no cartão. Pede Licitações › Editar; só cartão desta empresa. */
export async function POST(req: NextRequest, { params }: Params) {
  const guard = await exigirPermissao("licitacao", "editar");
  if (guard.erro) return guard.resposta;
  const u = guard.session.user!;
  const { id } = await params;
  const body = await req.json().catch(() => null);
  const parsed = dataSchema.safeParse(body ?? {});
  if (!parsed.success) return NextResponse.json(errosDoZod(parsed.error.issues), { status: 400 });
  return responderLicitacao(() => criarData(u.empresaId, u.id, id, parsed.data), 201);
}
