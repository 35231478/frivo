import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { auth } from "@/lib/auth";
import { ehAbaNotificacoes, registroAberto } from "@/lib/notificacoes/regras";
import { lerAvisosDoRegistro, listarNotificacoes, marcarNotificacao } from "@/lib/notificacoes/servidor";

/**
 * As notificações da pessoa da sessão (sino e Central): listar, marcar como lida e favoritar. Sempre só as dela; o
 * endereço não traz usuário nem empresa.
 */
export async function GET(req: NextRequest) {
  const session = await auth();
  if (!session) return NextResponse.json({ erro: "Sessão encerrada. Entre de novo." }, { status: 401 });
  const p = new URL(req.url).searchParams;
  const aba = p.get("aba");
  return NextResponse.json(await listarNotificacoes(
    { empresaId: session.user!.empresaId, usuarioId: session.user!.id },
    { aba: ehAbaNotificacoes(aba) ? aba : "todas", depoisDe: p.get("depoisDe") },
  ));
}

const corpoSchema = z.union([
  z.object({ todas: z.literal(true) }).strict(),
  // O registro aberto na tela ("/ordens/abc"): só endereço de registro, nunca o de uma lista
  z.object({ aberto: z.string().max(200).refine((v) => { const [c, b = ""] = v.split("?"); return registroAberto(c, b) === v; }) }).strict(),
  z.object({ id: z.string().min(1).max(60), lida: z.boolean().optional(), favorita: z.boolean().optional() }).strict()
    .refine((c) => c.lida !== undefined || c.favorita !== undefined),
]);

export async function POST(req: NextRequest) {
  const session = await auth();
  if (!session) return NextResponse.json({ erro: "Sessão encerrada. Entre de novo." }, { status: 401 });
  const corpo = corpoSchema.safeParse(await req.json().catch(() => null));
  if (!corpo.success) return NextResponse.json({ erro: "Dados inválidos. Confira os campos e tente de novo." }, { status: 400 });
  const dono = { empresaId: session.user!.empresaId, usuarioId: session.user!.id };
  const c = corpo.data;
  if ("aberto" in c) return NextResponse.json({ ok: true, marcadas: await lerAvisosDoRegistro(dono, c.aberto) });
  const n = await marcarNotificacao(dono, "todas" in c ? { lida: true } : c);
  if (!("todas" in c) && !n) return NextResponse.json({ erro: "Notificação não encontrada. Atualize a página." }, { status: 404 });
  return NextResponse.json({ ok: true, marcadas: n });
}
