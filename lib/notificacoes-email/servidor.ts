import { prisma } from "@/lib/prisma";
import { enviarEmailInterno } from "@/lib/email";
import { CHAVE_PREFERENCIA_EMAIL, emailLigado, lerPreferenciaEmail, type PreferenciaEmail, type TipoEmail } from "./tipos";

export async function lerPreferenciaEmailDe(usuarioId: string): Promise<PreferenciaEmail> {
  const linha = await prisma.preferenciaUsuario.findUnique({ where: { usuarioId_chave: { usuarioId, chave: CHAVE_PREFERENCIA_EMAIL } }, select: { valor: true } });
  return lerPreferenciaEmail(linha?.valor);
}

/** Dos usuários dados, os que DESLIGARAM este aviso por e-mail (uma consulta para a lista toda) */
export async function desligaramEmail(usuarioIds: string[], tipo: TipoEmail): Promise<Set<string>> {
  const ids = [...new Set(usuarioIds.filter(Boolean))];
  if (!ids.length) return new Set();
  const linhas = await prisma.preferenciaUsuario.findMany({ where: { usuarioId: { in: ids }, chave: CHAVE_PREFERENCIA_EMAIL }, select: { usuarioId: true, valor: true } });
  return new Set(linhas.filter((l) => !emailLigado(lerPreferenciaEmail(l.valor), tipo)).map((l) => l.usuarioId));
}

export type ResultadoEmailUsuario = { ok: true } | { ok: false; erro: string; desligado?: true };

/**
 * O e-mail interno a UMA pessoa da equipe, se ela não desligou este aviso em Meu perfil › Preferências. Desligado não
 * é falha de envio: volta `desligado` (quem tenta de novo depois não deve insistir).
 */
export async function enviarEmailAoUsuario(
  empresaId: string, usuario: { id: string; email: string }, tipo: TipoEmail, assunto: string, html: string,
): Promise<ResultadoEmailUsuario> {
  if ((await desligaramEmail([usuario.id], tipo)).size) return { ok: false, erro: "A pessoa desligou este aviso por e-mail.", desligado: true };
  const r = await enviarEmailInterno(empresaId, usuario.email, assunto, html);
  return r.ok ? { ok: true } : { ok: false, erro: r.erro ?? "Erro no envio." };
}
