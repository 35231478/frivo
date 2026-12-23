/**
 * O "SAIR" do sistema e do app, um jeito só (tela): solta o aparelho das notificações e encerra a sessão.
 *
 * Antes o Sair deixava a inscrição de push no nome de quem saiu: num aparelho dividido, os avisos da pessoa anterior
 * (e da empresa dela) continuavam chegando. Quem entra depois, com a permissão já dada, inscreve o aparelho no nome dele
 * (SincronizarPush). Sem rede ou com o servidor lento, a saída não espera mais que LIMITE_MS.
 */
import { signOut } from "next-auth/react";
import { soltarAparelho } from "@/lib/push";

export const LIMITE_MS = 1500;

export async function sair(callbackUrl = "/login"): Promise<void> {
  await Promise.race([soltarAparelho().catch(() => undefined), new Promise<void>((r) => setTimeout(r, LIMITE_MS))]);
  await signOut({ callbackUrl });
}
