import { NextRequest, NextResponse } from "next/server";
import { MENSAGEM_ERRO_TROCA, confirmarTrocaDeEmail, conferirTrocaDeEmail, type ErroTroca } from "@/lib/acesso/troca-email";
import { conferirBloqueio, ipDaRequisicao, registrarTentativa } from "@/lib/acesso/limite";

/**
 * Pública (fora do login): a pessoa confirma o novo e-mail de login. GET confere o link e não muda nada (o antivírus do
 * e-mail abre links sozinho); só o POST, do botão, troca o e-mail. Link recusado conta por IP, como em /definir-senha.
 */
async function bloqueado(req: NextRequest) {
  const b = await conferirBloqueio("DEFINIR_SENHA", { ip: ipDaRequisicao(req.headers) });
  return b.bloqueado ? NextResponse.json({ erro: `Muitas tentativas com links inválidos. Aguarde ${b.minutos} min e tente de novo.` }, { status: 429 }) : null;
}
async function recusado(req: NextRequest, erro: ErroTroca) {
  await registrarTentativa("DEFINIR_SENHA", { ip: ipDaRequisicao(req.headers) });
  return NextResponse.json({ erro: MENSAGEM_ERRO_TROCA[erro] }, { status: 400 });
}

export async function GET(req: NextRequest) {
  const parado = await bloqueado(req);
  if (parado) return parado;
  const v = await conferirTrocaDeEmail(req.nextUrl.searchParams.get("token") ?? "");
  return v.ok ? NextResponse.json({ nome: v.usuario.nome, email: v.emailNovo, empresa: v.empresa }) : recusado(req, v.erro);
}

export async function POST(req: NextRequest) {
  const parado = await bloqueado(req);
  if (parado) return parado;
  const corpo = await req.json().catch(() => null);
  const v = await confirmarTrocaDeEmail(typeof corpo?.token === "string" ? corpo.token : "");
  return v.ok ? NextResponse.json({ ok: true, email: v.emailNovo }) : recusado(req, v.erro);
}
