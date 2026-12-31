import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { exigirPermissao } from "@/lib/permissoes-server";
import { escopoBarra } from "@/lib/escopo/proprios-server";
import { relatoriosAoConcluir } from "@/lib/relatorio-envio/espera-server";
import { assinarComoRt } from "@/lib/relatorio-os/revisao-rt-server";
import { tecnicoDaSessao } from "@/lib/tecnico/sessao";

const corpo = z.object({ marca: z.string().regex(/^[0-9a-f]{64}$/) }).strict();

/**
 * O responsável técnico revisou e assina o relatório da OS (lib/relatorio-os/revisao-rt-server). `marca`: a do relatório
 * que estava na tela. Assinado, o envio automático que esperava sai (a mesma função da conclusão da OS).
 */
export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const guard = await exigirPermissao("ordens", "visualizar");
  if (guard.erro) return guard.resposta;
  const { id } = await params;
  const foraDoEscopo = await escopoBarra("ordem", id);
  if (foraDoEscopo) return foraDoEscopo;
  const p = corpo.safeParse(await req.json().catch(() => null));
  if (!p.success) return NextResponse.json({ erro: "Dados inválidos. Atualize a página e tente de novo." }, { status: 400 });
  const { session } = guard, { empresaId, id: usuarioId } = session.user!;
  const r = await assinarComoRt({ empresaId, usuarioId, tecnicoId: (await tecnicoDaSessao(session))?.id ?? null }, id, p.data.marca);
  if ("erro" in r) return NextResponse.json({ erro: r.erro }, { status: r.status });
  await relatoriosAoConcluir(id, empresaId, usuarioId).catch((e) => console.error("Falha no envio do relatório assinado", e));
  return NextResponse.json(r);
}
