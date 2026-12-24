import { prisma } from "@/lib/prisma";
import { enviarEmailInterno } from "@/lib/email";
import { CHAVE_PREFERENCIA_EMAIL, emailLigado, lerPreferenciaEmail, type DefTipoEmail, type PreferenciaEmail, type TipoEmail } from "./tipos";

export async function lerPreferenciaEmailDe(usuarioId: string): Promise<PreferenciaEmail> {
  const linha = await prisma.preferenciaUsuario.findUnique({ where: { usuarioId_chave: { usuarioId, chave: CHAVE_PREFERENCIA_EMAIL } }, select: { valor: true } });
  return lerPreferenciaEmail(linha?.valor);
}

/** Guarda as escolhas de uma pessoa (só dos avisos que ela recebe) e devolve o que mudou */
export async function gravarPreferenciaEmailDe(usuarioId: string, tipos: DefTipoEmail[], pedido: PreferenciaEmail): Promise<{ rotulo: string; ligado: boolean }[]> {
  const atual = await lerPreferenciaEmailDe(usuarioId);
  const mudou = tipos.flatMap((t) => {
    const ligado = pedido[t.id];
    if (ligado === undefined) return [];
    const antes = emailLigado(atual, t.id);
    atual[t.id] = ligado;
    return antes === ligado ? [] : [{ rotulo: t.rotulo, ligado }];
  });
  await prisma.preferenciaUsuario.upsert({
    where: { usuarioId_chave: { usuarioId, chave: CHAVE_PREFERENCIA_EMAIL } },
    update: { valor: atual }, create: { usuarioId, chave: CHAVE_PREFERENCIA_EMAIL, valor: atual },
  });
  return mudou;
}

/** Dos usuários dados, os que DESLIGARAM este aviso por e-mail (uma consulta para a lista toda) */
export async function desligaramEmail(usuarioIds: string[], tipo: TipoEmail): Promise<Set<string>> {
  const ids = [...new Set(usuarioIds.filter(Boolean))];
  if (!ids.length) return new Set();
  const linhas = await prisma.preferenciaUsuario.findMany({ where: { usuarioId: { in: ids }, chave: CHAVE_PREFERENCIA_EMAIL }, select: { usuarioId: true, valor: true } });
  // Quem não tem escolha gravada segue o padrão do tipo (os avisos novos vêm desligados)
  const pref = new Map(linhas.map((l) => [l.usuarioId, lerPreferenciaEmail(l.valor)]));
  return new Set(ids.filter((id) => !emailLigado(pref.get(id) ?? {}, tipo)));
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
  return r.ok ? { ok: true } : { ok: false, erro: r.erro ?? "Não foi possível enviar. Tente de novo." };
}
