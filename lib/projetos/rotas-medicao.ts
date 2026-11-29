/**
 * PROJETOS / OBRAS (O-4, PR B) — o que as rotas da medição fazem igual: a recusa no padrão `{ erro, campos }`, com as
 * várias linhas que passam de 100% cada uma no seu campo (`linha:<id>`).
 */
import { errosNosCampos } from "@/lib/forms/erros-server";
import { ErroLinhas } from "@/lib/projetos/medicao-server";
import { ErroProjeto, respostaErroProjeto } from "@/lib/projetos/servidor";

export async function tratarMedicao(f: () => Promise<Response>): Promise<Response> {
  try {
    return await f();
  } catch (e) {
    if (e instanceof ErroLinhas) return errosNosCampos(e.campos, e.message, e.status);
    if (e instanceof ErroProjeto) return respostaErroProjeto(e);
    throw e;
  }
}
