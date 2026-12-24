import { NextRequest, NextResponse } from "next/server";
import { erroNoCampo } from "@/lib/forms/erros-server";
import { z } from "zod";
import { problemaSenha, SENHA_MAXIMA } from "@/lib/acesso/senha";
import { conferirBloqueio, ipDaRequisicao, registrarTentativa } from "@/lib/acesso/limite";
import { lembrarEmpresaDoPortal } from "@/lib/portal/empresa-lembrada";
import { apagarCookiePortal } from "@/lib/portal/sessao-cookie-portal";
import { definirSenhaPortal, empresaDoLinkPortal, MENSAGEM_ERRO_TOKEN_PORTAL } from "@/lib/portal/recuperacao";

/**
 * Pública: define a nova senha do contato do portal pelo link assinado (uso único).
 *
 * SEG-28: o mesmo limite do /definir-senha do sistema (DEFINIR_SENHA): só LINK RECUSADO conta, por IP. Passou do
 * limite, nem o link é conferido. Quem tem o link bom cria a senha como antes.
 */
const schema = z.object({ token: z.string().min(1).max(2000), senha: z.string().max(SENHA_MAXIMA) }).strict();
const MSG_BLOQUEIO = (min: number) => `Muitas tentativas com links inválidos. Aguarde ${min} min e tente de novo.`;

export async function POST(req: NextRequest) {
  const parsed = schema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ erro: "Dados inválidos. Confira os campos e tente de novo." }, { status: 400 });
  const { token, senha } = parsed.data;

  const problema = problemaSenha(senha);
  if (problema) return erroNoCampo("senha", problema);

  const ip = ipDaRequisicao(req.headers);
  const b = await conferirBloqueio("DEFINIR_SENHA", { ip });
  if (b.bloqueado) return NextResponse.json({ erro: MSG_BLOQUEIO(b.minutos) }, { status: 429 });

  const r = await definirSenhaPortal(token, senha);
  if (!r.ok) {
    await registrarTentativa("DEFINIR_SENHA", { ip });
    return NextResponse.json({ erro: MENSAGEM_ERRO_TOKEN_PORTAL[r.erro] }, { status: 400 });
  }
  // A tela seguinte é a de entrar: já com a marca da empresa que convidou
  await lembrarEmpresaDoPortal(await empresaDoLinkPortal(token).catch(() => null));
  // Aparelho com o portal aberto por OUTRO contato: sem isto, a senha era criada e a pessoa caía na conta do outro
  const res = NextResponse.json({ ok: true });
  apagarCookiePortal(res, req.cookies.getAll().map((c) => c.name));
  return res;
}
