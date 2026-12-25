import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { exigirPermissao } from "@/lib/permissoes-server";
import type { Permissoes } from "@/lib/permissoes";
import { erroDeValidacao, erroNoCampo } from "@/lib/forms/erros-server";
import { urlBasePublica } from "@/lib/acesso/recuperacao";
import { cancelarTrocaDeEmail, pedirTrocaDeEmail, type AtorTroca } from "@/lib/acesso/troca-email";

type Params = { params: Promise<{ id: string }> };

/**
 * O e-mail de login de um usuário do escritório (Configurações › Usuários; regras em lib/acesso/troca-email).
 * POST { email }: pede a troca (o mesmo e-mail reenvia o link). Volta { pendente } até a pessoa confirmar pelo novo
 * e-mail; quem ainda não criou a senha muda na hora e recebe outro convite ({ email, convite }). DELETE: cancela.
 */
const schema = z.object({ email: z.string().trim().toLowerCase().email("E-mail inválido: confira o endereço.").max(160) }).strict();

async function ator(req: NextRequest): Promise<{ ator: AtorTroca } | { resposta: NextResponse }> {
  const guard = await exigirPermissao("configuracoes", "gerenciar");
  if (guard.erro) return { resposta: guard.resposta };
  const eu = guard.session.user!;
  return { ator: { id: eu.id, empresaId: eu.empresaId, role: eu.role, permissoes: eu.permissoes as Permissoes, baseUrl: urlBasePublica(req.nextUrl.origin) } };
}
const recusa = (r: { status: number; erro: string; campo?: string }) =>
  r.campo ? erroNoCampo(r.campo, r.erro, r.status) : NextResponse.json({ erro: r.erro }, { status: r.status });

export async function POST(req: NextRequest, { params }: Params) {
  const a = await ator(req);
  if ("resposta" in a) return a.resposta;
  const parsed = schema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return erroDeValidacao(parsed.error, parsed.error.issues[0]?.message ?? "Dados inválidos. Confira os campos e tente de novo.");
  const r = await pedirTrocaDeEmail(a.ator, (await params).id, parsed.data.email);
  if (!r.ok) return recusa(r);
  const { ok: _ok, ...resto } = r;
  return NextResponse.json(resto);
}

export async function DELETE(req: NextRequest, { params }: Params) {
  const a = await ator(req);
  if ("resposta" in a) return a.resposta;
  const r = await cancelarTrocaDeEmail(a.ator, (await params).id);
  return r.ok ? NextResponse.json({ pendente: null }) : recusa(r);
}
