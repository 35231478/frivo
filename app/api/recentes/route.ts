import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { auth } from "@/lib/auth";
import { erroDeValidacao } from "@/lib/forms/erros-server";
import { TIPOS_RECENTES } from "@/lib/recentes/regras";
import { registrarAcesso } from "@/lib/recentes/servidor";

const corpoSchema = z.object({ tipo: z.enum(TIPOS_RECENTES), id: z.string().regex(/^[a-z0-9_-]{8,40}$/i) }).strict();

/** Anota a ficha que a própria pessoa abriu (só dela; o nome e a permissão são lidos ao mostrar) */
export async function POST(req: NextRequest) {
  const session = await auth();
  if (!session?.user?.id) return NextResponse.json({ erro: "Sessão encerrada. Entre de novo." }, { status: 401 });
  const d = corpoSchema.safeParse(await req.json().catch(() => null));
  if (!d.success) return erroDeValidacao(d.error);
  await registrarAcesso(session.user.id, d.data);
  return NextResponse.json({ ok: true });
}
