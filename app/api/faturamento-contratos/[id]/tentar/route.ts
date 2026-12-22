import { NextResponse } from "next/server";
import { exigirModuloNaApi, exigirPermissao } from "@/lib/permissoes-server";
import { retentarExecucao } from "@/lib/faturamento/rotina-contratos-server";

/** "Tentar de novo": zera as tentativas da execução (da empresa da sessão) e processa agora */
export async function POST(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const guard = await exigirPermissao("financeiro", "medicoes");
  if (guard.erro) return guard.resposta;
  // a cobrança automática é do contrato: com Contratos desligado ela pausa (o Financeiro já barra pela rota)
  const semContratos = await exigirModuloNaApi(guard.session.user!.empresaId, "contratos");
  if (semContratos) return semContratos;
  const { id } = await params;
  const ex = await retentarExecucao(guard.session.user!.empresaId, id);
  if (!ex) return NextResponse.json({ erro: "Na situação atual, esta cobrança não pode ser tentada de novo." }, { status: 404 });
  return NextResponse.json({ ok: true, execucao: ex });
}
