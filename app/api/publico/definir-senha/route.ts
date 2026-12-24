import { NextRequest, NextResponse } from "next/server";
import { erroDeValidacao, erroNoCampo } from "@/lib/forms/erros-server";
import { z } from "zod";
import { definirSenhaPorConvite, mensagemErroLink, verificarTokenConvite } from "@/lib/usuarios/convite";
import { problemaSenha } from "@/lib/acesso/senha";
import { conferirBloqueio, ipDaRequisicao, registrarTentativa } from "@/lib/acesso/limite";

/**
 * Pública (fora do login): confere o link (GET) e define a senha (POST). Serve ao convite de acesso (token guardado
 * só como hash, lib/acesso/convite-acesso) e ao "Esqueci minha senha" (token assinado). Expira e é de uso único.
 *
 * Limite de tentativas (DEFINIR_SENHA): só LINK RECUSADO conta, por IP. Passou do limite, nem o link é conferido —
 * a mesma resposta para qualquer token, então varrer tokens no escuro não ensina nada.
 */
const MSG_BLOQUEIO = (min: number) => `Muitas tentativas com links inválidos. Aguarde ${min} min e tente de novo.`;

async function bloqueado(req: NextRequest) {
  const b = await conferirBloqueio("DEFINIR_SENHA", { ip: ipDaRequisicao(req.headers) });
  return b.bloqueado ? NextResponse.json({ erro: MSG_BLOQUEIO(b.minutos) }, { status: 429 }) : null;
}
const recusado = (req: NextRequest) => registrarTentativa("DEFINIR_SENHA", { ip: ipDaRequisicao(req.headers) });

export async function GET(req: NextRequest) {
  const parado = await bloqueado(req);
  if (parado) return parado;
  const v = await verificarTokenConvite(req.nextUrl.searchParams.get("token") ?? "");
  if (!v.ok) {
    await recusado(req);
    return NextResponse.json({ erro: mensagemErroLink(v.erro, v.finalidade), finalidade: v.finalidade }, { status: 400 });
  }
  return NextResponse.json({ nome: v.usuario.nome, email: v.usuario.email, finalidade: v.finalidade });
}

const schema = z.object({
  token: z.string().min(10).max(2000),
  senha: z.string().superRefine((s, ctx) => { const p = problemaSenha(s); if (p) ctx.addIssue({ code: "custom", message: p }); }),
  confirmar: z.string(),
}).strict();

export async function POST(req: NextRequest) {
  const parsed = schema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return erroDeValidacao(parsed.error, parsed.error.issues[0]?.message ?? "Dados inválidos. Confira os campos e tente de novo.");
  const { token, senha, confirmar } = parsed.data;
  if (senha !== confirmar) return erroNoCampo("confirmar", "A confirmação não confere com a senha.");
  const parado = await bloqueado(req);
  if (parado) return parado;
  const r = await definirSenhaPorConvite(token, senha);
  if (!r.ok) {
    await recusado(req);
    return NextResponse.json({ erro: mensagemErroLink(r.erro, r.finalidade) }, { status: 400 });
  }
  // Só o e-mail (para entrar em seguida): a senha nunca volta
  return NextResponse.json({ ok: true, email: r.usuario.email });
}
