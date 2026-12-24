import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { CANAIS_ENVIO } from "@/lib/relatorio-envio/regras";
import { conferencia, enviarRelatorio } from "@/lib/relatorio-envio/server";
import { guardaDoEnvio, responderEnvio } from "@/lib/relatorio-envio/rotas";

type Params = { params: Promise<{ id: string; atividadeId: string }> };

const pedidoSchema = z.union([
  z.object({ canal: z.enum(CANAIS_ENVIO), contatoIds: z.array(z.string().min(1).max(100)).min(1).max(50) }).strict(),
  z.object({ reenviar: z.string().min(1).max(100) }).strict(),
]);

/** "Revisar e enviar": a prévia, os destinatários marcados e a mensagem (OS › Enviar relatório ao cliente). */
export async function GET(req: NextRequest, { params }: Params) {
  const { id, atividadeId } = await params;
  const { ator, resposta } = await guardaDoEnvio(id, "enviarRelatorio");
  if (!ator) return resposta;
  return responderEnvio(() => conferencia(ator.empresaId, id, atividadeId, new URL(req.url).origin));
}

/** Envia (ou reenvia) o relatório da atividade: e-mail pelo envio da empresa; WhatsApp volta com a mensagem pronta. */
export async function POST(req: NextRequest, { params }: Params) {
  const { id, atividadeId } = await params;
  const { ator, resposta } = await guardaDoEnvio(id, "enviarRelatorio");
  if (!ator) return resposta;
  const parsed = pedidoSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ erro: "Dados inválidos. Confira os campos e tente de novo." }, { status: 400 });
  return responderEnvio(async () => ({ envios: await enviarRelatorio(ator, id, atividadeId, parsed.data, new URL(req.url).origin) }), 201);
}
