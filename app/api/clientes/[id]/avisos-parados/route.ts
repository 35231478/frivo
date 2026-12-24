import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { pode } from "@/lib/permissoes";
import { prisma } from "@/lib/prisma";
import { TEXTO_GRUPO } from "@/lib/mensagens/parar";
import { assuntosParados } from "@/lib/mensagens/parar-server";

/** O escritório vê o que cada e-mail do cliente parou de receber. Só leitura: quem volta a receber é o cliente */
export async function GET(_: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const session = await auth();
  if (!session) return NextResponse.json({ erro: "Sessão encerrada. Entre de novo." }, { status: 401 });
  if (!pode(session.user!.permissoes, "clientes", "visualizar", session.user!.role))
    return NextResponse.json({ erro: "Sem permissão para esta ação. Fale com o administrador." }, { status: 403 });
  const { id } = await params;
  const empresaId = session.user!.empresaId;
  const c = await prisma.cliente.findFirst({
    where: { id, empresaId },
    select: { email: true, comprasEmail: true, emailsFaturamento: true, emailsCopia: true, contatosCliente: { select: { email: true } } },
  });
  if (!c) return NextResponse.json({ erro: "Cliente não encontrado. Atualize a página." }, { status: 404 });
  const emails = [c.email, c.comprasEmail, ...c.emailsFaturamento, ...c.emailsCopia, ...c.contatosCliente.map((x) => x.email)].filter((e): e is string => !!e?.trim());
  const porEmail = new Map<string, string[]>();
  for (const p of await assuntosParados(empresaId, emails)) porEmail.set(p.email, [...(porEmail.get(p.email) ?? []), TEXTO_GRUPO[p.grupo].nome]);
  return NextResponse.json([...porEmail].map(([email, avisos]) => ({ email, avisos })));
}
