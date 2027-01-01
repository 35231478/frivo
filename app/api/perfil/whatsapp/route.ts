import { NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { emModoTecnico } from "@/lib/tecnico/modo";
import { contaComComando, desconectar, gerarCodigo } from "@/lib/whatsapp/comando/numero-server";
import { textoDoCodigo } from "@/lib/whatsapp/comando/regras";
import { formatarTelefone, soDigitos } from "@/lib/whatsapp/telefone";

/**
 * Meu perfil › Preferências › Pedidos pelo WhatsApp (lib/whatsapp/comando): o celular da PRÓPRIA pessoa, pela sessão.
 *  - GET: o celular conectado. POST: um código novo, de uso único e 10 minutos, com a mensagem pronta. DELETE: desconecta.
 */
const MSG_INDISPONIVEL = "Os pedidos pelo WhatsApp estão desligados nesta empresa.";

async function quem() {
  const session = await auth();
  if (!session?.user) return { resposta: NextResponse.json({ erro: "Sessão encerrada. Entre de novo." }, { status: 401 }) };
  const u = session.user;
  return { u: { usuarioId: u.id, empresaId: u.empresaId }, conta: emModoTecnico(u) ? null : await contaComComando(u.empresaId) };
}

export async function GET() {
  const q = await quem();
  if ("resposta" in q) return q.resposta;
  if (!q.conta) return NextResponse.json({ disponivel: false });
  const n = await prisma.whatsappNumero.findFirst({ where: q.u, select: { telefone: true, confirmadoEm: true } });
  return NextResponse.json({ disponivel: true, telefone: n?.telefone ? formatarTelefone(n.telefone) : null, desde: n?.confirmadoEm ?? null }, { headers: { "Cache-Control": "no-store" } });
}

export async function POST() {
  const q = await quem();
  if ("resposta" in q) return q.resposta;
  if (!q.conta) return NextResponse.json({ erro: MSG_INDISPONIVEL }, { status: 409 });
  const { codigo, expiraEm } = await gerarCodigo(q.u);
  const texto = textoDoCodigo(codigo), numero = soDigitos(q.conta.numeroExibicao);
  return NextResponse.json({ texto, expiraEm, numero: numero ? formatarTelefone(numero) : null, link: numero ? `https://wa.me/${numero}?text=${encodeURIComponent(texto)}` : null }, { headers: { "Cache-Control": "no-store" } });
}

/** Desconectar vale mesmo com a chave da empresa desligada */
export async function DELETE() {
  const q = await quem();
  if ("resposta" in q) return q.resposta;
  await desconectar(q.u);
  return NextResponse.json({ ok: true });
}
