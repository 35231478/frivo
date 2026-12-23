import { NextRequest, NextResponse } from "next/server";
import { exigirPermissao } from "@/lib/permissoes-server";
import { erroDeValidacao } from "@/lib/forms/erros-server";
import { enviarAditivoSchema } from "@/lib/projetos/aditivo";
import { enviarAditivo } from "@/lib/projetos/aditivo-server";
import { tratarMedicao } from "@/lib/projetos/rotas-medicao";
import { quemDa } from "@/lib/projetos/rotas";

type Params = { params: Promise<{ id: string; aditivoId: string }> };

/** POST { canal } — envia o aditivo ao cliente (WhatsApp, e-mail ou link): o rascunho vira Enviado. Projetos › Editar. */
export async function POST(req: NextRequest, { params }: Params) {
  const guard = await exigirPermissao("projetos", "editar");
  if (guard.erro) return guard.resposta;
  const parsed = enviarAditivoSchema.safeParse(await req.json().catch(() => ({})));
  if (!parsed.success) return erroDeValidacao(parsed.error, parsed.error.issues[0]?.message ?? "Dados inválidos. Confira os campos e tente de novo.");
  const { id, aditivoId } = await params;
  return tratarMedicao(async () => NextResponse.json(await enviarAditivo(guard.session.user!.empresaId, id, aditivoId, parsed.data.canal, new URL(req.url).origin, quemDa(guard.session))));
}
