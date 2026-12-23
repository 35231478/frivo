import { createHash } from "node:crypto";

/**
 * "Impressão" da senha atual: hash do hash, curto. Vai no link de convite/recuperação (uso único) e
 * na sessão (trocou a senha → as sessões com a impressão antiga caem). Não permite recuperar a senha.
 */
export const impressaoDaSenha = (senhaHash: string) => createHash("sha256").update(senhaHash).digest("base64url").slice(0, 22);

/**
 * A "impressão" do e-mail de login (como a do contato do portal, SEG-28). Vai assinada no "Esqueci minha senha": o login
 * que trocou de e-mail depois do envio não abre mais pelo link que foi ao e-mail antigo. Não permite recuperar o e-mail.
 */
export const impressaoDoEmailDeLogin = (email: string) => createHash("sha256").update(`login-email:${email.trim().toLowerCase()}`).digest("base64url").slice(0, 22);
