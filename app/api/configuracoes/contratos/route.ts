import { NextRequest, NextResponse } from "next/server";
import { exigirAlgumaPermissao, exigirPermissao, exigirModuloNaApi } from "@/lib/permissoes-server";
import { erroDeValidacao } from "@/lib/forms/erros-server";
import { prisma } from "@/lib/prisma";
import { contratoAvisoDiasSchema, diasAvisoContrato } from "@/lib/contratos/renovacao";

/**
 * CONTRATOS da empresa da sessão (proposta 5.4, CT-03): quantos dias antes do fim da vigência o contrato aparece como
 * "vencendo". GET: quem vê contratos ou Configurações. PUT: Configurações › gerenciar.
 * O campo fica em Configurações › Orçamentos e propostas (components/config/contrato-aviso-config); a tela geral de
 * Configurações não sobrescreve este campo.
 */
export async function GET() {
  const guard = await exigirAlgumaPermissao([["contratos", "visualizar"], ["configuracoes", "visualizar"]]);
  if (guard.erro) return guard.resposta;
  const c = await prisma.configuracao.findUnique({ where: { empresaId: guard.session.user!.empresaId }, select: { contratoAvisoDias: true } });
  return NextResponse.json({ avisoDias: diasAvisoContrato(c?.contratoAvisoDias) });
}

export async function PUT(req: NextRequest) {
  const guard = await exigirPermissao("configuracoes", "gerenciar");
  if (guard.erro) return guard.resposta;
  // Caçada PC-4: com o módulo desligado a tela some; a API também não grava (403 com o módulo)
  const desligado = await exigirModuloNaApi(guard.session.user!.empresaId, "contratos");
  if (desligado) return desligado;
  const empresaId = guard.session.user!.empresaId;
  const parsed = contratoAvisoDiasSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return erroDeValidacao(parsed.error, parsed.error.issues[0]?.message ?? "Dados inválidos. Confira os campos e tente de novo.");
  const dados = { contratoAvisoDias: parsed.data.avisoDias };
  await prisma.configuracao.upsert({ where: { empresaId }, create: { empresaId, ...dados }, update: dados });
  return NextResponse.json({ avisoDias: parsed.data.avisoDias });
}
