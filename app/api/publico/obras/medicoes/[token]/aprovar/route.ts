import { NextRequest, NextResponse } from "next/server";
import { aprovacaoLinkSchema } from "@/lib/projetos/medicao";
import { aprovarPeloLink } from "@/lib/projetos/medicao-aprovacao-server";
import { ipDaRequisicao } from "@/lib/orcamentos/ciclo";
import { tratarMedicao } from "@/lib/projetos/rotas-medicao";
import { erroDeValidacao } from "@/lib/forms/erros-server";
import { prisma } from "@/lib/prisma";
import { recusaPeloPortal } from "@/lib/portal/aprovar-pelo-portal-server";
import { rotaDoLink } from "@/lib/publico/limite-do-link-server";

/** POST { nome, documento?, assinaturaUrl? } — o cliente aprova a medição pelo link (só a enviada; troca atômica). Público. */
async function responder(req: NextRequest, { params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  // Caçada do portal P4-1: aberto pelo portal, vale a permissão "Aprovar faturas" do contato
  const m = await prisma.projetoMedicao.findUnique({ where: { tokenPublico: token }, select: { empresaId: true, projeto: { select: { clienteId: true } } } });
  const semPermissao = m ? await recusaPeloPortal(m.empresaId, m.projeto.clienteId) : null;
  if (semPermissao) return semPermissao;
  const parsed = aprovacaoLinkSchema.safeParse(await req.json().catch(() => ({})));
  if (!parsed.success) return erroDeValidacao(parsed.error, parsed.error.issues[0]?.message ?? "Dados inválidos. Confira os campos e tente de novo.");
  return tratarMedicao(async () => NextResponse.json(await aprovarPeloLink(token, { ...parsed.data, ip: ipDaRequisicao(req.headers) })));
}

export const POST = rotaDoLink(responder);
