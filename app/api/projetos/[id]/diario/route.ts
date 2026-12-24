import { NextRequest, NextResponse } from "next/server";
import { exigirModuloNaApi, exigirPermissao } from "@/lib/permissoes-server";
import { erroDeValidacao, erroNoCampo } from "@/lib/forms/erros-server";
import { notaDiarioSchema, periodoDoDiario, diaBR } from "@/lib/projetos/diario";
import { anotarDia, carregarDiario } from "@/lib/projetos/diario-server";
import { quemDa, SEM_CACHE, tratar } from "@/lib/projetos/rotas";

type Params = { params: Promise<{ id: string }> };

/**
 * GET ?de=&ate= — o diário da obra no período (padrão: os últimos 30 dias), montado das atividades das OS da obra, com as
 * anotações do escritório. Pede Projetos › Visualizar. Nenhum custo.
 */
export async function GET(req: NextRequest, { params }: Params) {
  const guard = await exigirPermissao("projetos", "visualizar");
  if (guard.erro) return guard.resposta;
  const q = new URL(req.url).searchParams;
  const p = periodoDoDiario(q.get("de"), q.get("ate"), diaBR(new Date()));
  if (p.erro) return erroNoCampo(p.erro.campo, p.erro.mensagem, 400);
  const { id } = await params;
  return tratar(async () => NextResponse.json(await carregarDiario(guard.session.user!.empresaId, id, p.de, p.ate), { headers: SEM_CACHE }));
}

/** PUT { dia, clima, visitaCliente, observacao } — a anotação do escritório no dia, com a trilha. Pede Projetos › Editar. */
export async function PUT(req: NextRequest, { params }: Params) {
  const guard = await exigirPermissao("projetos", "editar");
  if (guard.erro) return guard.resposta;
  const semModulo = await exigirModuloNaApi(guard.session.user!.empresaId, "projetos");
  if (semModulo) return semModulo;
  const parsed = notaDiarioSchema.safeParse(await req.json().catch(() => ({})));
  if (!parsed.success) return erroDeValidacao(parsed.error, parsed.error.issues[0]?.message ?? "Dados inválidos. Confira os campos e tente de novo.");
  const { id } = await params;
  return tratar(async () => NextResponse.json(await anotarDia(guard.session.user!.empresaId, id, parsed.data, quemDa(guard.session))));
}
