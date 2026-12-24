/**
 * ATENDIMENTO WHATSAPP (PR 5) — o EMBEDDED SIGNUP preparado: o botão "Conectar WhatsApp" (self-service) que a empresa
 * cliente usa para ligar o próprio número ao app do Frivo na Meta, sem copiar token nenhum.
 *
 * Só funciona quando o Frivo for Provedor de Tecnologia na Meta e o ambiente tiver META_APP_ID, META_APP_SECRET e
 * META_ES_CONFIG_ID (lib/whatsapp/conta-server › embeddedSignup). Sem eles o botão nem aparece, e a configuração
 * manual (Configurações › WhatsApp) continua sendo o caminho, como até aqui.
 *
 * O caminho, depois que a pessoa termina o fluxo da Meta no navegador (que devolve o `code`, o número e a WABA):
 *  1. troca o `code` pelo token da empresa (o segredo do app vai no corpo, só no servidor);
 *  2. confere que o número é mesmo daquela WABA;
 *  3. grava a conta da empresa com o token CIFRADO, origem EMBEDDED_SIGNUP, avisos pelo app do Frivo (a URL do webhook
 *     sem ?c=); se a empresa já tinha um número, ele é trocado por este (um número por empresa nesta fase);
 *  4. inscreve o app na WABA (os avisos começam a chegar) e, com o PIN, registra o número na Cloud API.
 * Os passos 4 que falharem voltam como aviso (a conta já está salva; o "Testar conexão" refaz a inscrição).
 */
import { Prisma } from "@prisma/client";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { criptografar } from "@/lib/crypto";
import { novaChaveWebhook } from "./assinatura";
import { contaDaEmpresa, embeddedSignup } from "./conta-server";
import { ErroMeta, inscreverAppNaWaba, lerNumero, numeroEstaNaWaba, registrarNumero, trocarCodigoPorToken, type Credenciais } from "./meta";

const ID_META = z.string().trim().regex(/^\d{5,30}$/);

export const conectarSchema = z.object({
  code: z.string().trim().min(1).max(2000).regex(/^\S+$/),
  phoneNumberId: ID_META,
  wabaId: ID_META,
  /** O PIN de 6 dígitos da verificação em duas etapas (só para registrar um número novo na Cloud API) */
  pin: z.string().trim().regex(/^\d{6}$/, "O PIN tem 6 números.").optional().or(z.literal("")),
});
export type PedidoConectar = z.infer<typeof conectarSchema>;

export type ResultadoConectar =
  | { ok: true; contaId: string; avisos: string[] }
  | { ok: false; status: number; erro: string; campo?: string };

const motivo = (e: unknown) => (e instanceof ErroMeta ? e.message : "Não foi possível falar com a Meta agora. Tente de novo.");

export async function conectarPeloEmbeddedSignup(empresaId: string, usuarioId: string | null, p: PedidoConectar, agora = new Date()): Promise<ResultadoConectar> {
  const es = embeddedSignup();
  if (!es) return { ok: false, status: 404, erro: "O botão \"Conectar WhatsApp\" ainda não está disponível: configure o número manualmente." };

  // 1) o token da empresa
  let token: string;
  try {
    token = await trocarCodigoPorToken(es.appId, process.env.META_APP_SECRET!, p.code);
  } catch (e) {
    return { ok: false, status: 502, erro: `A Meta não confirmou a conexão: ${motivo(e).replace(/ (Tente|Conecte) de novo( em instantes)?\.$/, "")} Tente conectar de novo.` };
  }
  const cred: Credenciais = { phoneNumberId: p.phoneNumberId, wabaId: p.wabaId, token };

  // 2) o número é da WABA escolhida?
  try {
    if (!(await numeroEstaNaWaba(cred))) return { ok: false, status: 400, erro: "O número escolhido não pertence à conta do WhatsApp Business escolhida. Conecte de novo." };
  } catch (e) {
    return { ok: false, status: 502, erro: `Não foi possível conferir o número na Meta: ${motivo(e)}` };
  }
  const info = await lerNumero(cred).catch(() => null);

  // 3) grava (o token só cifrado; os avisos vêm pelo app do Frivo, sem segredo de app da empresa)
  const atual = await contaDaEmpresa(empresaId);
  const data = {
    phoneNumberId: p.phoneNumberId, wabaId: p.wabaId, tokenCifrado: criptografar(token), appSecretCifrado: null,
    origem: "EMBEDDED_SIGNUP", ativo: true,
    numeroExibicao: info?.numeroExibicao ?? null, nomeVerificado: info?.nomeVerificado ?? null,
    ultimoTesteEm: agora, ultimoTesteOk: true, ultimoTesteErro: null,
  };
  let contaId: string;
  try {
    contaId = atual
      ? (await prisma.whatsappConta.update({ where: { id: atual.id }, data, select: { id: true } })).id
      : (await prisma.whatsappConta.create({ data: { ...data, empresaId, chaveWebhook: novaChaveWebhook(), criadoPorId: usuarioId }, select: { id: true } })).id;
  } catch (e) {
    if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002") {
      return { ok: false, status: 409, erro: "Este número já está conectado em outra empresa do Frivo." };
    }
    throw e;
  }

  // 4) os avisos e o registro (falha aqui não desfaz a conexão: vira aviso na tela)
  const avisos: string[] = [];
  if (p.pin) {
    try { await registrarNumero(cred, p.pin); } catch (e) { avisos.push(`O número não foi registrado na Cloud API: ${motivo(e)}`); }
  }
  try { await inscreverAppNaWaba(cred); } catch (e) {
    avisos.push(`Os avisos da Meta ainda não foram ligados: ${motivo(e)} Use "Testar conexão" para tentar de novo.`);
    await prisma.whatsappConta.update({ where: { id: contaId }, data: { ultimoTesteOk: false, ultimoTesteErro: motivo(e) } });
  }
  return { ok: true, contaId, avisos };
}
