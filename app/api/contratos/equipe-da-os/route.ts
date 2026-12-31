import { NextRequest, NextResponse } from "next/server";
import { exigirAlgumaPermissao, exigirModuloNaApi } from "@/lib/permissoes-server";
import { equipeDaOs } from "@/lib/contratos/equipe-preventiva-server";

/**
 * GET ?contratoId=&tipoOsId=: a Equipe da preventiva que já vem na Nova OS e no aceite da solicitação ({ equipe: null }
 * quando o tipo de OS não usa a equipe do contrato ou o contrato não tem). Só leitura, sempre pela empresa da sessão; a
 * mesma permissão de /api/contratos/atendimento.
 */
export async function GET(req: NextRequest) {
  const guard = await exigirAlgumaPermissao([["ordens", "criar"], ["ordens", "editar"]]);
  if (guard.erro) return guard.resposta;
  const empresaId = guard.session.user!.empresaId;
  const semModulo = await exigirModuloNaApi(empresaId, "contratos");
  if (semModulo) return semModulo;
  const q = req.nextUrl.searchParams, contratoId = q.get("contratoId"), tipoOsId = q.get("tipoOsId");
  return NextResponse.json({ equipe: contratoId && tipoOsId ? await equipeDaOs(empresaId, contratoId, tipoOsId) : null });
}
