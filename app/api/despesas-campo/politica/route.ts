import { NextRequest, NextResponse } from "next/server";
import { exigirPermissao } from "@/lib/permissoes-server";
import { soEscritorio } from "@/lib/execucao/despesas";
import { configDaEmpresa, salvarConfigReembolso } from "@/lib/reembolso/servidor";
import { reembolsoConfigSchema } from "@/lib/reembolso/config";

/** GET — a política das despesas de campo e "Quando reembolsar" (padrão: sem limites, junto com o salário). */
export async function GET() {
  const guard = await exigirPermissao("financeiro", "visualizar");
  if (guard.erro) return guard.resposta;
  const fora = soEscritorio(guard.session);
  if (fora) return fora;
  return NextResponse.json({ config: await configDaEmpresa(guard.session.user.empresaId) }, { headers: { "Cache-Control": "private, no-store" } });
}

/** PUT — grava (quem lança contas a pagar: Financeiro › Fluxo de caixa). Vale para as próximas aprovações. */
export async function PUT(req: NextRequest) {
  const guard = await exigirPermissao("financeiro", "fluxoCaixa");
  if (guard.erro) return guard.resposta;
  const fora = soEscritorio(guard.session);
  if (fora) return fora;
  const parsed = reembolsoConfigSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ erro: parsed.error.issues[0]?.message ?? "Dados inválidos. Confira os campos e tente de novo." }, { status: 400 });
  const r = await salvarConfigReembolso(guard.session.user.empresaId, parsed.data);
  return r.ok ? NextResponse.json(r.dados) : NextResponse.json({ erro: r.erro }, { status: r.status });
}
