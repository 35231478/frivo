import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { exigirAlgumaPermissao, exigirPermissao } from "@/lib/permissoes-server";
import { emailConfigAtiva } from "@/lib/email";
import { MSG_REGUA, motivoNaoSalvarRegua } from "@/lib/financeiro/regua-cobranca";
import { clientesForaDaRegua, configRegua, salvarConfigRegua } from "@/lib/financeiro/regua-cobranca-server";

/**
 * Cobrança C2 — Configurações › Régua de cobrança da empresa da sessão. GET: quem cuida de Contas a receber ou vê as
 * Configurações (a régua, os clientes fora dela e se o e-mail transacional está ativo). PUT: Configurações › gerenciar.
 */
export async function GET() {
  const guard = await exigirAlgumaPermissao([["financeiro", "contasReceber"], ["configuracoes", "visualizar"]]);
  if (guard.erro) return guard.resposta;
  const empresaId = guard.session.user!.empresaId;
  const [cfg, fora, email] = await Promise.all([configRegua(empresaId), clientesForaDaRegua(empresaId), emailConfigAtiva(empresaId)]);
  return NextResponse.json({ ...cfg, clientesFora: fora, emailAtivo: email });
}

const schema = z.object({ ativa: z.boolean(), dias: z.array(z.number()), maxEnvios: z.number() });

export async function PUT(req: NextRequest) {
  const guard = await exigirPermissao("configuracoes", "gerenciar");
  if (guard.erro) return guard.resposta;
  const parsed = schema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ erro: MSG_REGUA.diasInvalidos }, { status: 400 });
  const motivo = motivoNaoSalvarRegua(parsed.data);
  if (motivo) return NextResponse.json({ erro: motivo }, { status: 400 });
  return NextResponse.json(await salvarConfigRegua(guard.session.user!.empresaId, parsed.data));
}
