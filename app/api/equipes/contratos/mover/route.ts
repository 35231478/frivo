import { NextRequest, NextResponse } from "next/server";
import { exigirModuloNaApi, exigirPermissao } from "@/lib/permissoes-server";
import { pode } from "@/lib/permissoes";
import { erroDeValidacao } from "@/lib/forms/erros-server";
import { erroEquipePreventiva } from "@/lib/contratos/equipe-preventiva-server";
import { donoDoContrato, moverContratosSchema } from "@/lib/equipes/contratos-da-equipe";
import { contarFuturasDosContratos, contarVisitasDeQuemSai, moverContratos } from "@/lib/equipes/contratos-da-equipe-server";

export const maxDuration = 60;

/**
 * Passa contratos para uma equipe ou um colaborador (ou deixa sem). { contratoIds, para, levarFuturas, simular }. Pede Equipes › Gerenciar e
 * Contratos › Editar; levar as OS futuras pede também Ordens de serviço › Editar. `simular`: só conta as OS futuras.
 * `levarAtrasadas` (ao inativar quem atende): a conta vem como { atrasadas, futuras }, em visitas, e as duas vão juntas.
 */
export async function POST(req: NextRequest) {
  const guard = await exigirPermissao("equipes", "gerenciar");
  if (guard.erro) return guard.resposta;
  const u = guard.session.user!, empresaId = u.empresaId;
  if (!pode(u.permissoes, "contratos", "editar", u.role)) return NextResponse.json({ erro: "Sem permissão para editar contratos. Fale com o administrador." }, { status: 403 });
  const semModulo = await exigirModuloNaApi(empresaId, "contratos");
  if (semModulo) return semModulo;
  const parsed = moverContratosSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return erroDeValidacao(parsed.error);
  const { contratoIds, para, levarFuturas, levarAtrasadas, simular } = parsed.data;
  // Quem assume: da empresa e ativo; a equipe, com alguém ativo (a mesma regra do formulário do contrato)
  const dono = para ? donoDoContrato(para) : null;
  const invalida = dono ? await erroEquipePreventiva(empresaId, { equipePreventivaId: dono.equipeId, tecnicoPreventivaId: dono.tecnicoId }) : null;
  if (invalida) return NextResponse.json({ erro: invalida }, { status: 400 });
  const editaOs = pode(u.permissoes, "ordens", "editar", u.role);
  if (simular && levarAtrasadas) return NextResponse.json(para && editaOs ? await contarVisitasDeQuemSai(empresaId, contratoIds, para) : { atrasadas: 0, futuras: 0 });
  if (simular) return NextResponse.json({ n: para && editaOs ? await contarFuturasDosContratos(empresaId, contratoIds, para) : 0 });
  return NextResponse.json(await moverContratos({ empresaId, usuarioId: u.id }, contratoIds, para, levarFuturas === true && editaOs, undefined, levarAtrasadas === true));
}
