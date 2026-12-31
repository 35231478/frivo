import { NextRequest, after } from "next/server";
import { ErroAdmissao, abrirAdmissao, admissaoDaFila, avisarRh } from "@/lib/admissao/admissao-server";
import { corpo, ipDaRequisicao, responderPublico } from "@/lib/admissao/admissao-rotas";
import { lerAssinatura, lerVisto } from "@/lib/documentos/documentos-rotas";
import { assinarNaAdmissao, leituraNaAdmissao, recusarNaAdmissao, viaNaAdmissao, vistoNaAdmissao } from "@/lib/documentos/documentos-server";
import { obrigatoriosPendentes } from "@/lib/admissao/fila";
import { respostaPdfArquivo } from "@/lib/pdf/resposta";

type Ctx = { params: Promise<{ token: string; id: string }> };

/** Um documento da admissão, para ler e assinar; `?via=1` baixa a via assinada */
export async function GET(req: NextRequest, { params }: Ctx): Promise<Response> {
  const { token, id } = await params;
  let via: Response | null = null;
  const resposta = await responderPublico(req, async () => {
    const a = await admissaoDaFila(token, { assinar: false });
    if (new URL(req.url).searchParams.get("via") !== "1") return leituraNaAdmissao(id, a.id);
    via = respostaPdfArquivo(await viaNaAdmissao(id, a.id), false);
    return {};
  });
  return via ?? resposta;
}

/** `acao`: "visto" numa parte, "assinar" ou "recusar" (só o voluntário). IP, navegador e hora são do servidor. */
export async function POST(req: NextRequest, { params }: Ctx) {
  const { token, id } = await params;
  const b = await corpo(req), origem = { ip: ipDaRequisicao(req.headers), userAgent: req.headers.get("user-agent") };
  return responderPublico(req, async () => {
    const a = await admissaoDaFila(token, { assinar: true });
    if (b.acao === "visto") return vistoNaAdmissao(id, a.id, lerVisto(b));
    if (b.acao === "assinar") await assinarNaAdmissao(id, a.id, { ...lerAssinatura(b), sequencia: b.sequencia }, origem);
    else if (b.acao === "recusar") await recusarNaAdmissao(id, a.id, typeof b.motivo === "string" ? b.motivo : "", origem);
    else throw new ErroAdmissao("Ação desconhecida. Atualize a página.", 400);
    const depois = await abrirAdmissao(token);
    // O último obrigatório: o RH recebe o e-mail de que tudo foi assinado, depois da resposta
    if (b.acao === "assinar" && depois.fila.find((i) => i.id === id)?.obrigatorio && !obrigatoriosPendentes(depois.fila).length) {
      const site = new URL(req.url).origin;
      after(() => avisarRh(a.id, site).catch((e) => console.error("[admissão] aviso ao RH", e)));
    }
    return depois;
  });
}
