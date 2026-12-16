import { NextRequest } from "next/server";
import { exigirPermissao } from "@/lib/permissoes-server";
import { inicioHojeBR } from "@/lib/fuso";
import { prisma } from "@/lib/prisma";
import { JANELA_PROXIMAS_DIAS } from "@/lib/licitacoes/datas";
import { proximasDatas } from "@/lib/licitacoes/datas-servidor";
import { pessoasDaEmpresa } from "@/lib/licitacoes/servidor";
import { responderLicitacao, veDocumentos } from "@/lib/licitacoes/rotas";

/**
 * GET /api/licitacoes/datas — Licitações, PR C: as próximas datas da empresa (as que passaram sem concluir, a sessão
 * dos cartões abertos e os documentos que vencem antes dela). Padrão: até daqui a 7 dias (o quadro). `?todas=1`: sem
 * limite, com as pessoas e os cartões que podem receber uma data (a aba Datas). Pede Licitações › Visualizar.
 */
export async function GET(req: NextRequest) {
  const guard = await exigirPermissao("licitacao", "visualizar");
  if (guard.erro) return guard.resposta;
  const u = guard.session.user!;
  const todas = req.nextUrl.searchParams.get("todas") === "1";
  return responderLicitacao(async () => {
    const documentos = await veDocumentos(u);
    const itens = await proximasDatas(u.empresaId, { ate: todas ? null : inicioHojeBR(new Date(), JANELA_PROXIMAS_DIAS + 1), documentos });
    if (!todas) return { itens };
    const [pessoas, cartoes] = await Promise.all([
      pessoasDaEmpresa(u.empresaId),
      prisma.licitacao.findMany({
        where: { empresaId: u.empresaId, etapa: { notIn: ["PERDIDA", "DESISTIDA"] } },
        select: { id: true, numero: true, orgao: true }, orderBy: [{ sessaoEm: { sort: "asc", nulls: "last" } }, { criadoEm: "desc" }],
      }),
    ]);
    return { itens, pessoas, cartoes };
  });
}
