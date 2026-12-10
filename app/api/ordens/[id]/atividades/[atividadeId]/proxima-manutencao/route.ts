import { NextResponse } from "next/server";
import { exigirAlgumaPermissao, exigirModuloNaApi } from "@/lib/permissoes-server";
import { pode } from "@/lib/permissoes";
import { escopoBarra } from "@/lib/escopo/proprios-server";
import { ofertaAoConcluir } from "@/lib/retornos/ao-concluir";

type Params = { params: Promise<{ id: string; atividadeId: string }> };

/**
 * RP2: o Concluir desta atividade pergunta a próxima manutenção? `{ oferta: null }` = não pergunta (módulo Retorno
 * programado desligado, sem Retorno programado › gerenciar, outra atividade em aberto, cliente com contrato ativo ou
 * retorno já combinado nesta OS). Mesmo acesso de quem conclui a atividade.
 */
export async function GET(_: Request, { params }: Params) {
  const guard = await exigirAlgumaPermissao([["ordens", "editar"], ["ordens", "concluir"]]);
  if (guard.erro) return guard.resposta;
  const { session } = guard;
  const { id, atividadeId } = await params;
  const foraDoEscopo = await escopoBarra("ordem", id);
  if (foraDoEscopo) return foraDoEscopo;
  const empresaId = session.user!.empresaId;
  if (await exigirModuloNaApi(empresaId, "retornos")) return NextResponse.json({ oferta: null });
  if (!pode(session.user!.permissoes, "retornos", "gerenciar", session.user!.role)) return NextResponse.json({ oferta: null });
  return NextResponse.json({ oferta: await ofertaAoConcluir(empresaId, id, atividadeId) });
}
