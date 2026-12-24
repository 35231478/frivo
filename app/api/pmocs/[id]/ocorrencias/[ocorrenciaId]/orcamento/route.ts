import { NextRequest, NextResponse } from "next/server";
import { exigirModuloNaApi, exigirPermissao } from "@/lib/permissoes-server";
import { pode, type Permissoes } from "@/lib/permissoes";
import { ErroOcorrencia } from "@/lib/pmoc-ocorrencias-server";
import { gerarOrcamentoDaOcorrencia } from "@/lib/pmoc-ocorrencias-gerar-server";

type Params = { params: Promise<{ id: string; ocorrenciaId: string }> };

/**
 * POST — PMOC, item 3: gera o orçamento (rascunho) da ocorrência, com o cliente, o local e a
 * descrição dela, e grava o vínculo.
 * Exige "PMOC › Editar" e "Orçamentos › Criar". Só desta empresa; a ocorrência gera no máximo um orçamento (409 se já gerou).
 */
export async function POST(req: NextRequest, { params }: Params) {
  const guard = await exigirPermissao("pmoc", "editar");
  if (guard.erro) return guard.resposta;
  // Loja de Módulos: gerar orçamento da ocorrência cria proposta — Orçamentos desligado = 403 com o módulo
  const semModulo = await exigirModuloNaApi(guard.session.user!.empresaId, "orcamentos");
  if (semModulo) return semModulo;
  const user = guard.session.user!;
  if (!pode(user.permissoes as Permissoes, "orcamentos", "criar", user.role)) return NextResponse.json({ erro: "Sem permissão para esta ação. Fale com o administrador." }, { status: 403 });
  const { id, ocorrenciaId } = await params;
  void req;
  try {
    const r = await gerarOrcamentoDaOcorrencia(id, ocorrenciaId, { empresaId: user.empresaId, usuarioId: user.id });
    return NextResponse.json(r, { status: 201 });
  } catch (e) {
    if (e instanceof ErroOcorrencia) {
      const campo = (e as ErroOcorrencia & { campo?: string }).campo;
      return NextResponse.json({ erro: e.message, ...(campo && { campos: { [campo]: e.message } }) }, { status: e.status });
    }
    throw e;
  }
}
