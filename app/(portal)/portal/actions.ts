"use server";

import { AuthError } from "next-auth";
import { portalSignIn, portalSignOut } from "@/lib/auth-portal";
import { destinoSeguroDoPortal } from "@/lib/portal/senha-provisoria";

export interface LoginState { erro?: string; email?: string }

/** Código do CredentialsSignin, onde quer que o NextAuth o tenha embrulhado. */
function codigoDoErro(e: AuthError): string | undefined {
  const direto = (e as { code?: unknown }).code;
  if (typeof direto === "string") return direto;
  const causa = (e.cause as { err?: { code?: unknown } } | undefined)?.err?.code;
  return typeof causa === "string" ? causa : undefined;
}

export async function portalLogin(_prev: LoginState, formData: FormData): Promise<LoginState> {
  const email = String(formData.get("email") ?? "");
  const senha = String(formData.get("senha") ?? "");
  try {
    // O link do e-mail (lembrete do pedido) volta para onde ia; só rota interna do portal (lib/portal/senha-provisoria)
    await portalSignIn("credentials", { email, senha, redirectTo: destinoSeguroDoPortal(formData.get("destino")) ?? "/portal/dashboard" });
    return {};
  } catch (e) {
    if (e instanceof AuthError) {
      const minutos = /^bloqueado-(\d+)$/.exec(codigoDoErro(e) ?? "")?.[1];
      // Y12: o erro devolve o e-mail digitado — a tela o preserva (só a senha é redigitada)
      // #607, item e: a senha está certa, mas a empresa bloqueou o acesso
      if (codigoDoErro(e) === "bloqueado-pela-empresa") return { erro: "Acesso ao portal bloqueado. Fale com a empresa.", email };
      if (minutos) return { erro: `Muitas tentativas. Aguarde ${minutos} min e tente de novo.`, email };
      return { erro: "E-mail ou senha inválidos. Confira os dois e tente de novo.", email };
    }
    throw e; // redirect (NEXT_REDIRECT) deve propagar
  }
}

/**
 * A senha acabou de ser criada pelo link do e-mail: entra com ela, sem digitar pela terceira vez. É a mesma conferência da
 * tela de entrar (limite de tentativas, acesso bloqueado, empresa e portal ativos). `false` = a tela mostra o botão Entrar.
 */
export async function entrarComASenhaCriada(email: string, senha: string): Promise<boolean> {
  try {
    await portalSignIn("credentials", { email, senha, redirect: false });
    return true;
  } catch (e) {
    if (e instanceof AuthError) return false;
    throw e;
  }
}

export async function portalLogout() {
  await portalSignOut({ redirectTo: "/portal/login" });
}
