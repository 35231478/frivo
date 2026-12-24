import { createHmac, timingSafeEqual } from "node:crypto";
import { chaveEmail, ehGrupo, type GrupoOpcional } from "@/lib/mensagens/parar";

/**
 * O link "Parar de receber" do rodapé: a empresa, o assunto e os e-mails para quem a mensagem foi, assinados com o
 * segredo do Auth. Sem tabela e sem validade: continua valendo meses depois. Quem abre só mexe nesses e-mails.
 */
export interface LinkDeAvisos { empresaId: string; grupo: GrupoOpcional; emails: string[] }

const segredo = () => process.env.AUTH_SECRET ?? process.env.NEXTAUTH_SECRET ?? null;
const assinatura = (chave: string, dados: string) => createHmac("sha256", chave).update(`avisos:${dados}`).digest("base64url");

export function tokenDeAvisos(d: LinkDeAvisos): string | null {
  const chave = segredo();
  if (!chave || !d.emails.length) return null;
  const dados = Buffer.from(JSON.stringify([d.empresaId, d.grupo, ...d.emails.map(chaveEmail)])).toString("base64url");
  return `${dados}.${assinatura(chave, dados)}`;
}

export function lerTokenDeAvisos(token: string): LinkDeAvisos | null {
  const chave = segredo();
  const [dados, sig, ...resto] = token.split(".");
  if (!chave || !dados || !sig || resto.length) return null;
  const esperado = Buffer.from(assinatura(chave, dados)), veio = Buffer.from(sig);
  if (esperado.length !== veio.length || !timingSafeEqual(esperado, veio)) return null;
  try {
    const [empresaId, grupo, ...emails] = JSON.parse(Buffer.from(dados, "base64url").toString("utf8")) as string[];
    return empresaId && ehGrupo(grupo) && emails.length ? { empresaId, grupo, emails } : null;
  } catch { return null; }
}

/** A página do cliente e o endereço que o botão do próprio provedor de e-mail chama */
export const paginaDeAvisos = (base: string, token: string) => `${base}/avisos/${token}`;
export const apiDeAvisos = (base: string, token: string) => `${base}/api/publico/avisos/${token}`;
