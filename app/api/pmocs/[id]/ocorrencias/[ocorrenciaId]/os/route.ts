import { NextRequest, NextResponse } from "next/server";
import { exigirPermissao } from "@/lib/permissoes-server";
import { pode, type Permissoes } from "@/lib/permissoes";
import { ErroOcorrencia } from "@/lib/pmoc-ocorrencias-server";
import { gerarOsDaOcorrencia } from "@/lib/pmoc-ocorrencias-gerar-server";

type Params = { params: Promise<{ id: string; ocorrenciaId: string }> };

/**
 * POST — PMOC, item 3: gera a OS corretiva da ocorrência (corpo: `{ execucao }`, quem executa,
 * como toda OS nova), com o cliente, o local, o equipamento e a descrição dela, e grava o vínculo.
 * Exige "PMOC › Editar" e "OS › Criar". Só desta empresa; a ocorrência gera no máximo uma OS corretiva (409 se já gerou).
 */
export async function POST(req: NextRequest, { params }: Params) {
  const guard = await exigirPermissao("pmoc", "editar");
  if (guard.erro) return guard.resposta;
  const user = guard.session.user!;
  if (!pode(user.permissoes as Permissoes, "ordens", "criar", user.role)) return NextResponse.json({ erro: "Sem permissão para esta ação. Fale com o administrador." }, { status: 403 });
  const { id, ocorrenciaId } = await params;
  const corpo = await req.json().catch(() => ({}));
  try {
    const r = await gerarOsDaOcorrencia(id, ocorrenciaId, { empresaId: user.empresaId, usuarioId: user.id }, corpo?.execucao);
    return NextResponse.json(r, { status: 201 });
  } catch (e) {
    if (e instanceof ErroOcorrencia) {
      const campo = (e as ErroOcorrencia & { campo?: string }).campo;
      return NextResponse.json({ erro: e.message, ...(campo && { campos: { [campo]: e.message } }) }, { status: e.status });
    }
    throw e;
  }
}
