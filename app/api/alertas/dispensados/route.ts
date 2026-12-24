import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { auth } from "@/lib/auth";
import { ehDispensavel, type IdDispensavel } from "@/lib/alertas/dispensados";
import { gravarDispensado } from "@/lib/alertas/dispensados-server";

/**
 * Dispensar um alerta, ou mostrar de novo (lib/alertas/dispensados). Só o da própria pessoa da sessão; não tem permissão
 * de módulo, como o lido do sino: muda o que ela vê, não o dado.
 */
const corpoSchema = z.object({ id: z.string().refine(ehDispensavel), dispensar: z.boolean() });

export async function POST(req: NextRequest) {
  const session = await auth();
  if (!session) return NextResponse.json({ erro: "Sessão encerrada. Entre de novo." }, { status: 401 });
  const p = corpoSchema.safeParse(await req.json().catch(() => null));
  if (!p.success) return NextResponse.json({ erro: "Dados inválidos. Confira os campos e tente de novo." }, { status: 400 });
  await gravarDispensado(session.user!.id, p.data.id as IdDispensavel, p.data.dispensar);
  return NextResponse.json({ ok: true });
}
