/**
 * A pessoa confirma quem é ANTES de uma ação sensível (a exportação completa dos dados), mesmo com a sessão aberta: quem
 * achou um computador logado não passa daqui. Com a verificação em duas etapas ligada, o código do aplicativo (ou um de
 * recuperação); sem ela, a senha.
 *
 * Erro conta no limite CONFIRMAR_IDENTIDADE (5 em 15 min por pessoa), registrado antes de conferir, como em Meu perfil.
 */
import bcrypt from "bcryptjs";
import { prisma } from "@/lib/prisma";
import { conferirSegundoFator, exigeSegundoFator } from "@/lib/acesso/dois-fatores";
import { apagarTentativas, conferirBloqueio, limparTentativas, registrarTentativa } from "@/lib/acesso/limite";

export type FormaDeConfirmar = "senha" | "codigo";
export type ResultadoConfirmar = { ok: true } | { ok: false; status: number; erro: string; campo?: "confirmacao" };

const SELECT = { id: true, senha: true, totpSegredo: true, totpAtivadoEm: true, totpUltimoPasso: true, totpRecuperacao: true } as const;

export async function formaDeConfirmar(usuarioId: string): Promise<FormaDeConfirmar> {
  const u = await prisma.usuario.findUnique({ where: { id: usuarioId }, select: { totpSegredo: true, totpAtivadoEm: true } });
  return u && exigeSegundoFator(u) ? "codigo" : "senha";
}

export async function confirmarIdentidade(usuarioId: string, digitado: unknown): Promise<ResultadoConfirmar> {
  const u = await prisma.usuario.findFirst({ where: { id: usuarioId, ativo: true }, select: SELECT });
  if (!u) return { ok: false, status: 401, erro: "Sessão encerrada. Entre de novo." };
  const porCodigo = exigeSegundoFator(u);
  const texto = typeof digitado === "string" ? digitado : "";
  if (!texto.trim()) return { ok: false, status: 400, campo: "confirmacao", erro: porCodigo ? "Informe o código de verificação." : "Informe a senha." };

  const alvos = { usuarioId };
  const registros = await registrarTentativa("CONFIRMAR_IDENTIDADE", alvos);
  const bloqueio = await conferirBloqueio("CONFIRMAR_IDENTIDADE", alvos, new Date(), { contandoEsta: true });
  if (bloqueio.bloqueado) {
    await apagarTentativas(registros);
    return { ok: false, status: 429, erro: `Muitas tentativas erradas. Aguarde ${bloqueio.minutos} min e tente de novo.` };
  }
  const certo = porCodigo ? !!(await conferirSegundoFator(u, texto)) : await bcrypt.compare(texto, u.senha);
  if (!certo) return { ok: false, status: 400, campo: "confirmacao", erro: porCodigo ? "Código inválido. Confira os números e tente de novo." : "Senha incorreta." };
  await limparTentativas("CONFIRMAR_IDENTIDADE", alvos);
  return { ok: true };
}
