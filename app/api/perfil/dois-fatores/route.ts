import { NextRequest, NextResponse } from "next/server";
import bcrypt from "bcryptjs";
import { z } from "zod";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { erroDeValidacao, erroNoCampo } from "@/lib/forms/erros-server";
import { conferirBloqueio, limparTentativas, registrarTentativa } from "@/lib/acesso/limite";
import {
  confirmarAtivacao, desativarDoisFatores, estadoDoisFatores, iniciarAtivacao, novosCodigosRecuperacao,
} from "@/lib/acesso/dois-fatores";
import { MENSAGEM_DESATIVAR_EXIGIDO } from "@/lib/acesso/dois-fatores-obrigatorio";
import { regravarSessaoAtual } from "@/lib/acesso/sessao-cookie";

/**
 * Meu perfil › Segurança › Verificação em duas etapas (só da PRÓPRIA pessoa: o id vem da sessão).
 *
 *   GET                              o estado (ligada desde quando, quantos códigos de recuperação sobram)
 *   POST { acao: "iniciar", senha }  confere a senha e devolve o QR code (a ativação só vale depois de confirmar)
 *   POST { acao: "confirmar", codigo }  o 1º código do aplicativo liga o 2FA e devolve os códigos de recuperação
 *   POST { acao: "desativar", senha }   desliga (pede a senha; recusa quando o perfil de acesso exige o 2FA)
 *   POST { acao: "codigos", senha }     códigos de recuperação novos (os antigos deixam de valer)
 *
 * Senha errada e código errado contam no limite DOIS_FATORES (5 em 15 min por pessoa): quem pegou uma sessão aberta
 * não liga, desliga nem troca os códigos sem a senha, e não fica chutando.
 */
const schema = z.discriminatedUnion("acao", [
  z.object({ acao: z.literal("iniciar"), senha: z.string().min(1, "Informe a sua senha") }).strict(),
  z.object({ acao: z.literal("confirmar"), codigo: z.string().trim().min(1, "Digite o código do aplicativo") }).strict(),
  z.object({ acao: z.literal("desativar"), senha: z.string().min(1, "Informe a sua senha") }).strict(),
  z.object({ acao: z.literal("codigos"), senha: z.string().min(1, "Informe a sua senha") }).strict(),
]);

export async function GET() {
  const session = await auth();
  if (!session?.user) return NextResponse.json({ erro: "Não autorizado" }, { status: 401 });
  return NextResponse.json(await estadoDoisFatores(session.user.id));
}

export async function POST(req: NextRequest) {
  const session = await auth();
  if (!session?.user) return NextResponse.json({ erro: "Não autorizado" }, { status: 401 });
  const usuarioId = session.user.id;

  const parsed = schema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return erroDeValidacao(parsed.error, parsed.error.issues[0]?.message ?? "Dados inválidos");
  const corpo = parsed.data;

  const alvos = { usuarioId };
  const bloqueio = await conferirBloqueio("DOIS_FATORES", alvos);
  if (bloqueio.bloqueado) {
    return NextResponse.json({ erro: `Muitas tentativas erradas. Aguarde ${bloqueio.minutos} min e tente de novo.` }, { status: 429 });
  }

  if (corpo.acao === "confirmar") {
    const r = await confirmarAtivacao(usuarioId, corpo.codigo);
    if (!r.ok && r.motivo === "codigo-invalido") {
      await registrarTentativa("DOIS_FATORES", alvos);
      return erroNoCampo("codigo", "Código inválido. Confira o horário do celular e digite o código que aparece agora.");
    }
    if (!r.ok) return NextResponse.json({ erro: "Comece a ativação de novo: o QR code mudou ou a verificação já está ligada." }, { status: 409 });
    await limparTentativas("DOIS_FATORES", alvos);
    const res = NextResponse.json({ ok: true, codigos: r.codigos, estado: await estadoDoisFatores(usuarioId) });
    // Ligou: se o perfil exigia, a marca sai do cookie desta sessão já (o portão do middleware libera o sistema)
    if (session.user.ativarDoisFatores) await regravarSessaoAtual(req, res, (t) => ({ ...t, ativarDoisFatores: false }));
    return res;
  }

  // As outras ações pedem a senha
  const usuario = await prisma.usuario.findUnique({ where: { id: usuarioId }, select: { senha: true, email: true } });
  if (!usuario) return NextResponse.json({ erro: "Usuário não encontrado" }, { status: 404 });
  if (!(await bcrypt.compare(corpo.senha, usuario.senha))) {
    await registrarTentativa("DOIS_FATORES", alvos);
    return erroNoCampo("senha", "Senha incorreta.");
  }
  await limparTentativas("DOIS_FATORES", alvos);

  if (corpo.acao === "iniciar") {
    const inicio = await iniciarAtivacao(usuarioId, usuario.email);
    if (!inicio) return NextResponse.json({ erro: "A verificação em duas etapas já está ligada." }, { status: 409 });
    return NextResponse.json(inicio);
  }

  if (corpo.acao === "desativar") {
    // O perfil exige: não desliga (a tela nem mostra o botão). O administrador zera em Configurações › Usuários
    if ((await estadoDoisFatores(usuarioId)).exigido) return NextResponse.json({ erro: MENSAGEM_DESATIVAR_EXIGIDO }, { status: 403 });
    await desativarDoisFatores(usuarioId);
    return NextResponse.json({ ok: true, estado: await estadoDoisFatores(usuarioId) });
  }

  const codigos = await novosCodigosRecuperacao(usuarioId);
  if (!codigos) return NextResponse.json({ erro: "A verificação em duas etapas não está ligada." }, { status: 409 });
  return NextResponse.json({ ok: true, codigos, estado: await estadoDoisFatores(usuarioId) });
}
