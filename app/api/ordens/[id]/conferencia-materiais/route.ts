import { NextRequest, NextResponse } from "next/server";
import { exigirPermissao } from "@/lib/permissoes-server";
import { escopoBarra } from "@/lib/escopo/proprios-server";
import { pode } from "@/lib/permissoes";
import { conferenciaDaOs, osPendentesConferencia } from "@/lib/materiais/conferencia-server";

type Params = { params: Promise<{ id: string }> };

/**
 * GET /api/ordens/[id]/conferencia-materiais — a conferência dos materiais desta OS (o aviso "A conferir" na
 * aba Materiais), pela mesma regra da fila: { conferencia: { situacao, item } | null, podeAprovar }.
 * `conferencia` null: a conferência está desligada na empresa ou a OS não entra nela (sem material e nada esperado).
 * Aprovar: POST /api/materiais/conferencia { osIds: [id] } (OS › Conferir materiais), o mesmo da aprovação em lote.
 *
 * Parte 5c (o painel Conferir): para quem aprova a OS pendente, `proxima` é a OS seguinte da fila (a mais antiga, sem
 * esta) e quantas faltam depois desta — o "Aprovar e abrir a próxima (n)". Sem próxima: null.
 */
export async function GET(_: NextRequest, { params }: Params) {
  const guard = await exigirPermissao("ordens", "visualizar");
  if (guard.erro) return guard.resposta;
  const { id } = await params;
  const foraDoEscopo = await escopoBarra("ordem", id); // COM-1: "Ver só os próprios" → 404
  if (foraDoEscopo) return foraDoEscopo;
  const u = guard.session.user;
  const conferencia = await conferenciaDaOs(u.empresaId, u, id);
  const podeAprovar = pode(u.permissoes, "ordens", "conferirMateriais", u.role);
  const outras = podeAprovar && conferencia?.situacao === "pendente"
    ? ((await osPendentesConferencia(u.empresaId, u)) ?? []).filter((x) => x !== id) : [];
  return NextResponse.json(
    { conferencia, podeAprovar, proxima: outras.length ? { id: outras[0], restantes: outras.length } : null },
    { headers: { "Cache-Control": "private, no-store" } },
  );
}
