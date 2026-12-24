import { NextRequest, NextResponse } from "next/server";
import { exigirPermissao } from "@/lib/permissoes-server";
import { erroDeValidacao } from "@/lib/forms/erros-server";
import { enviarMedicaoSchema } from "@/lib/projetos/medicao";
import { normalizarOpcoesDiario } from "@/lib/projetos/diario";
import { enviarMedicao } from "@/lib/projetos/medicao-aprovacao-server";
import { tratarMedicao } from "@/lib/projetos/rotas-medicao";
import { quemDa } from "@/lib/projetos/rotas";

type Params = { params: Promise<{ id: string; medicaoId: string }> };

/**
 * POST { canal, diario?, anotacoes? } — envia a medição ao cliente (WhatsApp, e-mail ou link): o rascunho vira Enviada.
 * Com o diário, o link leva as opções assinadas (as anotações só com o diário). Projetos › Medições.
 */
export async function POST(req: NextRequest, { params }: Params) {
  const guard = await exigirPermissao("projetos", "medicoes");
  if (guard.erro) return guard.resposta;
  const parsed = enviarMedicaoSchema.safeParse(await req.json().catch(() => ({})));
  if (!parsed.success) return erroDeValidacao(parsed.error, parsed.error.issues[0]?.message ?? "Dados inválidos. Confira os campos e tente de novo.");
  const { id, medicaoId } = await params;
  return tratarMedicao(async () => NextResponse.json(await enviarMedicao(guard.session.user!.empresaId, id, medicaoId, parsed.data.canal, new URL(req.url).origin, quemDa(guard.session), new Date(), normalizarOpcoesDiario(parsed.data))));
}
