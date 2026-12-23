import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { auth } from "@/lib/auth";
import { portaIaOrcamento, respostaDeErro } from "@/lib/ia/orcamento/rota";
import { ErroAjuste, aplicarAjusteSalvo, descartarAjuste, desfazerAjuste } from "@/lib/ia/orcamento/ajuste-server";

/**
 * FRIVO IA, FASE 3 (item 6) — decidir um ajuste: aplicar a prévia no orçamento (guarda antes a versão de agora),
 * descartar, ou desfazer o último aplicado. Só a pessoa, com permissão de editar orçamento, aplica: a IA nunca grava.
 */

type Params = { params: Promise<{ id: string; ajusteId: string }> };

const corpoSchema = z.object({
  acao: z.enum(["aplicar", "descartar", "desfazer"]),
  motivoPrecoTabela: z.string().trim().max(300).optional().nullable(),
}).strict();

export async function POST(req: NextRequest, { params }: Params) {
  const { id, ajusteId } = await params;
  const p = await portaIaOrcamento(id, "editar");
  if (p.erro) return p.erro;
  const parsed = corpoSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ erro: "Dados inválidos. Confira os campos e tente de novo." }, { status: 400 });
  const u = (await auth())?.user;
  const quem = { id: p.usuarioId, permissoes: u?.permissoes, role: u?.role };
  try {
    const { acao, motivoPrecoTabela } = parsed.data;
    if (acao === "descartar") { await descartarAjuste(p.empresaId, id, ajusteId); return NextResponse.json({ ok: true }); }
    const r = acao === "aplicar"
      ? await aplicarAjusteSalvo(p.empresaId, id, ajusteId, quem, motivoPrecoTabela)
      : await desfazerAjuste(p.empresaId, id, ajusteId, quem, motivoPrecoTabela);
    return NextResponse.json({ ok: true, totalGeral: r.totalGeral });
  } catch (e) {
    if (e instanceof ErroAjuste) return NextResponse.json({ erro: e.message, ...(e.precoTabela ? { precoTabela: true } : {}) }, { status: e.status });
    return respostaDeErro(e, "decidir ajuste");
  }
}
