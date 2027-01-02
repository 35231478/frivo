import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { TOKEN_RELATORIO_OBRA } from "@/lib/projetos/relatorio";
import { dataISO } from "@/lib/projetos/regras";
import { lerOpcoesDiario } from "@/lib/projetos/opcoes-link";
import { medicaoObraVencidaNoLink, relatorioObraVencidoNoLink } from "@/lib/publico/validade-server";
import { respostaFotoClienteDiario } from "@/lib/projetos/diario-server";
import { rotaDoLink } from "@/lib/publico/limite-do-link-server";

const TOKEN = /^[A-Za-z0-9_-]{20,80}$/;
const naoEncontrada = () => NextResponse.json({ erro: "Foto não encontrada. Confira o link com a empresa." }, { status: 404 });

/**
 * GET ?r=<token do relatório> | ?m=<token da medição>, &o=<opções assinadas> — a foto do diário de obra pelo link do
 * cliente (O-5, o diário no envio). Só abre quando o token é de uma obra ativa (o relatório; ou a medição que já foi ao cliente), as
 * opções assinadas daquele link ligam o diário e a foto é de uma atividade das OS daquela obra, no período do diário do
 * link (o assinado no relatório; o da medição no boletim). Qualquer outra coisa: 404. `&tam=mini`: a miniatura da tela.
 */
async function responder(req: NextRequest, { params }: { params: Promise<{ fotoId: string }> }) {
  const { fotoId } = await params;
  const q = new URL(req.url).searchParams;
  const r = q.get("r"), m = q.get("m"), o = q.get("o"), tam = { miniatura: q.get("tam") === "mini" };
  if (!fotoId || fotoId.length > 64 || !o) return naoEncontrada();
  if (r) {
    if (!TOKEN_RELATORIO_OBRA.test(r)) return naoEncontrada();
    const op = lerOpcoesDiario(o, r);
    if (!op.diario) return naoEncontrada();
    const p = await prisma.projeto.findFirst({ where: { relatorioToken: r, ativo: true }, select: { id: true, empresaId: true } });
    if (!p || (await relatorioObraVencidoNoLink(r))) return naoEncontrada();
    return respostaFotoClienteDiario(p.empresaId, p.id, fotoId, { de: op.de, ate: op.ate }, tam);
  }
  if (m) {
    if (!TOKEN.test(m)) return naoEncontrada();
    const op = lerOpcoesDiario(o, m);
    if (!op.diario) return naoEncontrada();
    const med = await prisma.projetoMedicao.findFirst({
      where: { tokenPublico: m, situacao: { notIn: ["RASCUNHO", "CANCELADA"] }, projeto: { ativo: true } },
      select: { empresaId: true, projetoId: true, periodoInicio: true, periodoFim: true },
    });
    if (!med || (await medicaoObraVencidaNoLink(m))) return naoEncontrada();
    return respostaFotoClienteDiario(med.empresaId, med.projetoId, fotoId, { de: dataISO(med.periodoInicio), ate: dataISO(med.periodoFim) }, tam);
  }
  return naoEncontrada();
}

export const GET = rotaDoLink(responder, { soConfere: true });
