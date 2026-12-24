import { NextRequest, NextResponse } from "next/server";
import { clienteAusenteSchema } from "@/lib/os/aceite";
import { aceiteDaOs, registrarClienteAusente } from "@/lib/os/aceite-server";
import { guardaDoAceite, responderAceite } from "@/lib/os/aceite-rotas";
import { escopoBarra } from "@/lib/escopo/proprios-server";

/**
 * Cliente ausente: não havia ninguém do cliente para assinar. Quem registra responde pelo próprio nome (o do login);
 * ninguém assina como se fosse o cliente. A confirmação segue pendente e o link continua valendo. Exige "OS › Editar"
 * e a OS concluída.
 */
export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const foraDoEscopo = await escopoBarra("ordem", id); // COM-1: "Ver só os próprios" → 404
  if (foraDoEscopo) return foraDoEscopo;
  const { ator, resposta } = await guardaDoAceite(id, "editar");
  if (!ator) return resposta;
  const lido = clienteAusenteSchema.safeParse(await req.json().catch(() => ({})));
  if (!lido.success) return NextResponse.json({ erro: lido.error.issues[0]?.message ?? "Dados inválidos. Confira os campos e tente de novo." }, { status: 400 });
  return responderAceite(async () => {
    await registrarClienteAusente({ empresaId: ator.empresaId, usuarioId: ator.usuarioId, osId: id }, lido.data);
    return { ok: true, aceite: await aceiteDaOs(id, ator.empresaId) };
  });
}
