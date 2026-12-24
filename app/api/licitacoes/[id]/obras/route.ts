import { NextRequest } from "next/server";
import { exigirPermissao } from "@/lib/permissoes-server";
import { responderLicitacao, veObras } from "@/lib/licitacoes/rotas";
import { ErroLicitacao } from "@/lib/licitacoes/servidor";
import { obrasDoCliente } from "@/lib/licitacoes/ficha-servidor";

type Params = { params: Promise<{ id: string }> };

/** GET — as obras do cliente (o órgão) da licitação, para vincular. Pede Licitações › Editar e Obras › Visualizar (com o módulo ligado); só desta empresa. */
export async function GET(_req: NextRequest, { params }: Params) {
  const guard = await exigirPermissao("licitacao", "editar");
  if (guard.erro) return guard.resposta;
  const { id } = await params;
  const u = guard.session.user!;
  return responderLicitacao(async () => {
    if (!(await veObras(u))) throw new ErroLicitacao("Sem permissão para ver obras. Fale com o administrador.", 403);
    return { obras: await obrasDoCliente(u.empresaId, id) };
  });
}
