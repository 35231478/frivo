import { NextRequest } from "next/server";
import { exigirPermissao } from "@/lib/permissoes-server";
import { responderLicitacao, veContratos } from "@/lib/licitacoes/rotas";
import { ErroLicitacao } from "@/lib/licitacoes/servidor";
import { contratosDoCliente } from "@/lib/licitacoes/ficha-servidor";

type Params = { params: Promise<{ id: string }> };

/** GET — os contratos do cliente (o órgão) da licitação, para vincular. Pede Licitações › Editar e Contratos › Visualizar (com o módulo ligado); só desta empresa. */
export async function GET(_req: NextRequest, { params }: Params) {
  const guard = await exigirPermissao("licitacao", "editar");
  if (guard.erro) return guard.resposta;
  const { id } = await params;
  const u = guard.session.user!;
  return responderLicitacao(async () => {
    if (!(await veContratos(u))) throw new ErroLicitacao("Sem permissão para ver contratos. Fale com o administrador.", 403);
    return { contratos: await contratosDoCliente(u.empresaId, id) };
  });
}
