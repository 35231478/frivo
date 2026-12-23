import { NextResponse } from "next/server";
import { z } from "zod";
import { exigirAtendimento } from "@/lib/whatsapp/rota-atendimento";
import { executarAcao, MOTIVO_MAX } from "@/lib/whatsapp/atendimento-server";

const schema = z.object({
  acao: z.enum(["assumir", "tomar", "soltar", "transferir", "encerrar", "reabrir"]),
  /** O dono que a tela mostrava: a mudança só vale se ele ainda for o dono */
  donoVisto: z.string().min(1).max(40).nullable().optional(),
  paraUsuarioId: z.string().min(1).max(40).nullable().optional(),
  motivo: z.string().max(MOTIVO_MAX).nullable().optional(),
});

/** Assumir, tomar, devolver à fila, transferir, encerrar e reabrir (as regras em lib/whatsapp/atendimento) */
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const g = await exigirAtendimento();
  if (g.erro) return g.resposta;
  const corpo = schema.safeParse(await req.json().catch(() => null));
  if (!corpo.success) return NextResponse.json({ erro: "Pedido inválido. Atualize a página e tente de novo." }, { status: 400 });
  const { id } = await params;
  const r = await executarAcao(g.empresaId, g.papel, id, corpo.data, g.nome);
  return r.ok ? NextResponse.json({ ok: true }) : NextResponse.json({ erro: r.erro }, { status: r.status });
}
