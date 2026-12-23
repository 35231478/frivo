import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { configSchema } from "@/lib/ia/resumo-manha";
import { canaisDaEmpresa, lerConfig, previaDoResumo, salvarConfig, tabelaPronta } from "@/lib/ia/resumo-manha-server";

/**
 * Meu perfil › Preferências › Resumo da manhã (Frivo IA, Fase 9). Só a escolha da própria pessoa (a sessão diz quem
 * é). GET: a escolha, a prévia de hoje (as mesmas regras da rotina, sem enviar) e o que a empresa tem para entregar.
 * Técnico ou módulo Frivo IA desligado: `disponivel: false`. Sem o SQL aplicado: `pronto: false`.
 */
export const maxDuration = 30;

export async function GET() {
  const session = await auth();
  if (!session?.user) return NextResponse.json({ erro: "Sessão encerrada. Entre de novo." }, { status: 401 });
  const u = session.user;
  if (!(await tabelaPronta())) return NextResponse.json({ pronto: false, disponivel: false });
  const [config, previa, canais] = await Promise.all([lerConfig(u.id), previaDoResumo(u.id, u.empresaId), canaisDaEmpresa(u.empresaId)]);
  return NextResponse.json({ pronto: true, disponivel: !!previa, config, previa: previa?.linhas ?? null, canais }, { headers: { "Cache-Control": "no-store" } });
}

/** PUT { ativo, canal, hora, telefone }: grava a escolha (desligar também grava, e para de sair no dia seguinte) */
export async function PUT(req: NextRequest) {
  const session = await auth();
  if (!session?.user) return NextResponse.json({ erro: "Sessão encerrada. Entre de novo." }, { status: 401 });
  const u = session.user;
  if (!(await tabelaPronta())) return NextResponse.json({ erro: "O resumo da manhã ainda não está disponível." }, { status: 409 });
  const p = configSchema.safeParse(await req.json().catch(() => null));
  if (!p.success) return NextResponse.json({ erro: p.error.issues[0]?.message ?? "Dados inválidos. Confira os campos e tente de novo." }, { status: 400 });
  if (p.data.ativo && !(await previaDoResumo(u.id, u.empresaId))) return NextResponse.json({ erro: "O resumo da manhã é para gestores, com a Frivo IA ligada." }, { status: 403 });
  await salvarConfig(u.id, u.empresaId, p.data);
  return NextResponse.json({ ok: true, config: await lerConfig(u.id) });
}
