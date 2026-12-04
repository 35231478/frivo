/**
 * ATENDIMENTO WHATSAPP — o número da EMPRESA (lib do servidor).
 *
 * Um lugar só para ler a conta e decifrar os segredos. O que sai daqui para a tela é sempre `contaParaTela` (sem
 * token, sem segredo do app, sem hash). Os segredos decifrados só vivem na memória de quem chama a Meta.
 */
import type { WhatsappConta } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { descriptografar } from "@/lib/crypto";
import type { Credenciais } from "./meta";

/** Nesta fase, um número por empresa: a conta da empresa (a mais antiga, se um dia houver mais) */
export function contaDaEmpresa(empresaId: string) {
  return prisma.whatsappConta.findFirst({ where: { empresaId }, orderBy: { criadoEm: "asc" } });
}

/** As credenciais decifradas (null = o token não decifra: a chave do servidor mudou, ou o dado foi mexido) */
export function credenciaisDa(conta: Pick<WhatsappConta, "phoneNumberId" | "wabaId" | "tokenCifrado">): Credenciais | null {
  const token = descriptografar(conta.tokenCifrado);
  return token ? { phoneNumberId: conta.phoneNumberId, wabaId: conta.wabaId, token } : null;
}

/** O segredo do app que assina os avisos desta conta: o dela (app próprio) ou o do Frivo (ambiente) */
export function segredoDoAppDa(conta: Pick<WhatsappConta, "appSecretCifrado"> | null): string | null {
  if (conta?.appSecretCifrado) return descriptografar(conta.appSecretCifrado);
  return process.env.META_APP_SECRET || null;
}

/** O Frivo tem o próprio app da Meta configurado (o modo do Provedor de Tecnologia)? */
export const appDoFrivoConfigurado = () => !!process.env.META_APP_SECRET;

/**
 * O Embedded Signup (botão "Conectar WhatsApp") está disponível? Só quando o Frivo é Provedor de Tecnologia na Meta e
 * o ambiente tem o app (META_APP_ID + META_APP_SECRET) e a configuração do Embedded Signup (META_ES_CONFIG_ID). O id do
 * app e o da configuração são públicos (vão para o navegador); o segredo nunca sai do servidor.
 */
export function embeddedSignup(): { appId: string; configId: string } | null {
  const appId = process.env.META_APP_ID?.trim();
  const configId = process.env.META_ES_CONFIG_ID?.trim();
  if (!appId || !configId || !appDoFrivoConfigurado() || !/^\d{5,30}$/.test(appId) || !/^\d{5,30}$/.test(configId)) return null;
  return { appId, configId };
}

/** A URL do webhook desta conta (a que a empresa cola no app da Meta) */
export function urlDoWebhook(base: string, chaveWebhook: string) {
  return `${base.replace(/\/$/, "")}/api/webhooks/whatsapp?c=${encodeURIComponent(chaveWebhook)}`;
}

/** O que a tela de Configurações pode ver da conta: nada de segredo */
export function contaParaTela(c: WhatsappConta | null, base: string) {
  if (!c) return null;
  return {
    id: c.id,
    phoneNumberId: c.phoneNumberId,
    wabaId: c.wabaId,
    numeroExibicao: c.numeroExibicao,
    nomeVerificado: c.nomeVerificado,
    origem: c.origem,
    ativo: c.ativo,
    temToken: !!c.tokenCifrado,
    // Termina com …: só os 4 últimos, para a pessoa reconhecer qual token está salvo (nunca o token)
    tokenFinal: (() => { const t = descriptografar(c.tokenCifrado); return t && t.length > 12 ? `…${t.slice(-4)}` : null; })(),
    appProprio: !!c.appSecretCifrado,
    temVerifyToken: !!c.verifyTokenHash,
    urlWebhook: urlDoWebhook(base, c.chaveWebhook),
    ultimoTesteEm: c.ultimoTesteEm?.toISOString() ?? null,
    ultimoTesteOk: c.ultimoTesteOk,
    ultimoTesteErro: c.ultimoTesteErro,
    ultimoWebhookEm: c.ultimoWebhookEm?.toISOString() ?? null,
  };
}

export type ContaTela = NonNullable<ReturnType<typeof contaParaTela>>;
