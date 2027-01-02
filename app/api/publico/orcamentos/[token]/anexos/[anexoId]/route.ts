import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { CACHE_ARQUIVO_FIXO_SEGUNDOS, respostaDoArquivo } from "@/lib/arquivos/servidor";
import { ONDE_DESCONTO_LIVRE } from "@/lib/orcamentos/aprovacao-desconto";
import { rascunhoParaQuemAbre } from "@/lib/publico/rascunho-server";
import { linhaDoAnexo, SELECT_ARQUIVO_ANEXO_ORCAMENTO } from "@/lib/orcamentos/anexos-server";
import { orcamentoVencidoNoLink, respostaLinkVencido, SELECT_VALIDADE_ORCAMENTO } from "@/lib/publico/validade-server";
import { rotaDoLink } from "@/lib/publico/limite-do-link-server";

type Params = { params: Promise<{ token: string; anexoId: string }> };

/**
 * Anexo da proposta no link público (quem tem o link do orçamento vê os anexos dele). O token é o
 * do orçamento; o anexo precisa ser DELE. Tipo servido pelos bytes, com nosniff/CSP (respostaDoArquivo).
 * Fotos fora do banco (b): do banco ou do armazenamento (só chave da empresa do orçamento); o navegador guarda o
 * arquivo já visto (o de um anexo não muda).
 */
async function responder(req: NextRequest, { params }: Params) {
  const { token, anexoId } = await params;
  const anexo = await prisma.orcamentoAnexo.findFirst({
    where: { id: anexoId, orcamento: { tokenPublico: token, status: { not: "CANCELADO" }, ...ONDE_DESCONTO_LIVRE } },
    select: { ...SELECT_ARQUIVO_ANEXO_ORCAMENTO, empresaId: true, orcamento: { select: { ...SELECT_VALIDADE_ORCAMENTO, status: true } } },
  });
  if (!anexo || (await rascunhoParaQuemAbre(anexo.orcamento))) return NextResponse.json({ erro: "Anexo não encontrado. Confira o link com a empresa." }, { status: 404 });
  if (await orcamentoVencidoNoLink(anexo.orcamento)) return respostaLinkVencido();
  return respostaDoArquivo(anexo.empresaId, linhaDoAnexo(anexo), req.nextUrl.searchParams.get("inline") === "1", { cacheSegundos: CACHE_ARQUIVO_FIXO_SEGUNDOS });
}

export const GET = rotaDoLink(responder, { soConfere: true });
