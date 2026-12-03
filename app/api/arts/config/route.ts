import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { exigirPermissao } from "@/lib/permissoes-server";
import { configArt, salvarConfigArt } from "@/lib/arts/art-server";
import { errosDoZod } from "@/lib/arts/art";

const schema = z.object({
  renovacaoAuto: z.boolean(),
  avisoDias: z.coerce.number().int("Dias inteiros.").min(1, "De 1 a 120 dias.").max(120, "De 1 a 120 dias."),
  lembreteDias: z.coerce.number().int("Dias inteiros.").min(0, "De 0 a 60 dias.").max(60, "De 0 a 60 dias."),
  emailEscritorio: z.string().trim().max(200).optional().nullable().transform((v) => v || null)
    .refine((v) => !v || /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v), "E-mail inválido."),
}).refine((d) => d.lembreteDias < d.avisoDias, { path: ["lembreteDias"], message: "O lembrete vem depois do aviso: use menos dias que o aviso." });

/** GET/PUT — a renovação da ART na empresa (ligada, dias do aviso e do lembrete, e-mail do escritório). Clientes › Visualizar / Editar. */
export async function GET() {
  const guard = await exigirPermissao("clientes", "visualizar");
  if (guard.erro) return guard.resposta;
  return NextResponse.json(await configArt(guard.session.user!.empresaId));
}

export async function PUT(req: NextRequest) {
  const guard = await exigirPermissao("clientes", "editar");
  if (guard.erro) return guard.resposta;
  const parsed = schema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json(errosDoZod(parsed.error.issues), { status: 400 });
  await salvarConfigArt(guard.session.user!.empresaId, parsed.data);
  return NextResponse.json({ ok: true });
}
