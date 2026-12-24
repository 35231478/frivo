import { NextRequest, NextResponse } from "next/server";
import { erroDeValidacao, erroNoCampo } from "@/lib/forms/erros-server";
import bcrypt from "bcryptjs";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { getPortalSession } from "@/lib/auth-portal";
import { problemaSenha } from "@/lib/acesso/senha";
import { apagarTentativas, conferirBloqueio, limparTentativas, registrarTentativa } from "@/lib/acesso/limite";
import { impressaoDaSenha } from "@/lib/acesso/impressao-senha";
import { regravarSessaoPortal } from "@/lib/portal/sessao-cookie-portal";
import { exigirPortalNaApi } from "@/lib/portal/modulos-server";
import { registrarNoAcesso } from "@/lib/portal/historico-acesso-server";
import { textosDaSenha } from "@/lib/portal/perfil";

/**
 * Portal do cliente: o PRÓPRIO contato troca a senha (o contato vem da sessão; nada de id no corpo). Exige a
 * senha recebida (com limite de erros por contato), a nova segue a regra de senha forte e precisa ser
 * diferente. Depois da troca: a troca obrigatória é limpa, as outras sessões (com a senha antiga) caem e
 * esta continua (o cookie do portal é regravado com os atributos certos, sem a marca).
 * PC2-15: a mesma rota serve à Minha conta; ali a senha é a "atual" (no 1º acesso, a "recebida").
 */
const schema = (informe: string) => z.object({
  senhaAtual: z.string().min(1, informe),
  novaSenha: z.string().superRefine((s, ctx) => { const p = problemaSenha(s); if (p) ctx.addIssue({ code: "custom", message: p }); }),
  confirmar: z.string().min(1, "Confirme a nova senha."),
}).strict();

export async function PATCH(req: NextRequest) {
  const sessao = await getPortalSession({ comTroca: true });
  if (!sessao?.user?.id) return NextResponse.json({ erro: "Sessão encerrada. Entre de novo." }, { status: 401 });
  // Loja de Módulos: portal desligado pela empresa = 403 com o módulo
  const semModulo = await exigirPortalNaApi(sessao.user.empresaId);
  if (semModulo) return semModulo;
  const contatoId = sessao.user.id;
  const textos = textosDaSenha(!!sessao.user.trocarSenha);

  const parsed = schema(textos.informe).safeParse(await req.json().catch(() => null));
  if (!parsed.success) return erroDeValidacao(parsed.error, parsed.error.issues[0]?.message ?? "Dados inválidos. Confira os campos e tente de novo.");
  const { senhaAtual, novaSenha, confirmar } = parsed.data;
  if (novaSenha !== confirmar) return erroNoCampo("confirmar", "A confirmação não confere com a nova senha.");

  // Conta a tentativa ANTES do bcrypt e só então olha o limite (como o login do portal e a verificação em duas etapas):
  // N pedidos em paralelo não passam todos pela conferência antes de qualquer um contar. Senha certa, ou o pedido nem
  // chegou a conferir: a marca desta requisição sai (caçada A-7)
  const alvos = { usuarioId: contatoId };
  const registros = await registrarTentativa("PORTAL_TROCA_SENHA", alvos);
  const bloqueio = await conferirBloqueio("PORTAL_TROCA_SENHA", alvos, new Date(), { contandoEsta: true });
  if (bloqueio.bloqueado) {
    await apagarTentativas(registros);
    return NextResponse.json({ erro: textos.bloqueio(bloqueio.minutos) }, { status: 429 });
  }

  const contato = await prisma.contatoCliente.findUnique({ where: { id: contatoId }, select: { senha: true, email: true } });
  if (!contato?.senha) { await apagarTentativas(registros); return NextResponse.json({ erro: "Sessão encerrada. Entre de novo." }, { status: 401 }); }
  if (!(await bcrypt.compare(senhaAtual, contato.senha))) return erroNoCampo("senhaAtual", textos.incorreta);
  await apagarTentativas(registros);
  if (senhaAtual === novaSenha) return erroNoCampo("novaSenha", textos.diferente);
  await limparTentativas("PORTAL_TROCA_SENHA", alvos);

  const hash = await bcrypt.hash(novaSenha, 12);
  await prisma.contatoCliente.update({ where: { id: contatoId }, data: { senha: hash, trocarSenha: false, senhaProvisoria: null } });
  if (contato.email) await limparTentativas("PORTAL_LOGIN", { email: contato.email });

  // A primeira senha própria é o convite aceito; a troca de quem já entrava não é evento do acesso
  if (sessao.user.trocarSenha) {
    const eu = { id: contatoId, nome: sessao.user.name ?? "" };
    await registrarNoAcesso({ empresaId: sessao.user.empresaId, clienteId: sessao.user.clienteId, contato: eu }, { contatoId, nome: eu.nome }, [{ acao: "CRIOU_SENHA" }]);
  }

  const res = NextResponse.json({ ok: true });
  await regravarSessaoPortal(req, res, (t) => ({ ...t, fs: impressaoDaSenha(hash), trocarSenha: false }));
  return res;
}
