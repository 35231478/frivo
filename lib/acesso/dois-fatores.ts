/**
 * Verificação em duas etapas (2FA) do login do sistema: ativar com o QR code, confirmar com o 1º código, códigos de
 * recuperação, desativar e conferir o código no login (lib/auth). As regras do código estão em lib/acesso/totp.
 *
 * Tudo é da PRÓPRIA pessoa: o id vem da sessão (as rotas de Meu perfil) ou do login que acabou de conferir a senha.
 * O portal do cliente não usa isto (tem o login dele).
 */
import QRCode from "qrcode";
import { prisma } from "@/lib/prisma";
import { criptografar, descriptografar } from "@/lib/crypto";
import {
  conferirCodigo, enderecoOtpauth, gerarCodigosRecuperacao, gerarSegredo, hashCodigoRecuperacao, normalizarCodigoRecuperacao,
  segredoEmGrupos, somenteNumeros, DIGITOS,
} from "@/lib/acesso/totp";
import { doisFatoresLigado, perfilExigeDoisFatores } from "@/lib/acesso/dois-fatores-obrigatorio";

/** O nome que o aplicativo autenticador mostra */
export const EMISSOR_2FA = "Frivo";

export interface EstadoDoisFatores {
  ativo: boolean;
  ativadoEm: string | null;
  codigosRestantes: number;
  /** O perfil de acesso da pessoa exige o 2FA (lib/acesso/dois-fatores-obrigatorio): não dá para desligar */
  exigido: boolean;
}

export async function estadoDoisFatores(usuarioId: string): Promise<EstadoDoisFatores> {
  const u = await prisma.usuario.findUnique({
    where: { id: usuarioId },
    select: { totpAtivadoEm: true, totpSegredo: true, totpRecuperacao: true, perfilAcesso: { select: { ativo: true, exigirDoisFatores: true } } },
  });
  const ativo = !!u && doisFatoresLigado(u);
  return {
    ativo, ativadoEm: ativo ? u!.totpAtivadoEm!.toISOString() : null, codigosRestantes: ativo ? u!.totpRecuperacao.length : 0,
    exigido: perfilExigeDoisFatores(u?.perfilAcesso),
  };
}

export interface AtivacaoIniciada { qrCode: string; segredo: string; endereco: string }

/**
 * Começa a ativação: um segredo novo, guardado criptografado e ainda SEM valer no login (`totpAtivadoEm` nulo) até a
 * pessoa confirmar o 1º código. Começar de novo troca o segredo (o QR antigo deixa de servir). Já ativo: null.
 */
export async function iniciarAtivacao(usuarioId: string, email: string): Promise<AtivacaoIniciada | null> {
  const atual = await prisma.usuario.findUnique({ where: { id: usuarioId }, select: { totpAtivadoEm: true } });
  if (!atual || atual.totpAtivadoEm) return null;
  const segredo = gerarSegredo();
  await prisma.usuario.update({ where: { id: usuarioId }, data: { totpSegredo: criptografar(segredo), totpUltimoPasso: null, totpRecuperacao: [] } });
  const endereco = enderecoOtpauth({ emissor: EMISSOR_2FA, conta: email, segredo });
  const qrCode = await QRCode.toDataURL(endereco, { margin: 1, width: 240, errorCorrectionLevel: "M" });
  return { qrCode, segredo: segredoEmGrupos(segredo), endereco };
}

export type ResultadoConfirmacao = { ok: true; codigos: string[] } | { ok: false; motivo: "sem-ativacao" | "codigo-invalido" };

/** Confirma a ativação com o 1º código do aplicativo: liga o 2FA e devolve os códigos de recuperação (mostrados uma vez) */
export async function confirmarAtivacao(usuarioId: string, codigo: string, agora = new Date()): Promise<ResultadoConfirmacao> {
  const u = await prisma.usuario.findUnique({ where: { id: usuarioId }, select: { totpSegredo: true, totpAtivadoEm: true } });
  const segredo = u && !u.totpAtivadoEm ? descriptografar(u.totpSegredo) : null;
  if (!segredo) return { ok: false, motivo: "sem-ativacao" };
  const passo = conferirCodigo(segredo, codigo, agora.getTime());
  if (passo === null) return { ok: false, motivo: "codigo-invalido" };
  const codigos = gerarCodigosRecuperacao();
  // Só liga se ainda estava esperando a confirmação (dois cliques ao mesmo tempo não geram duas listas)
  const r = await prisma.usuario.updateMany({
    where: { id: usuarioId, totpAtivadoEm: null, totpSegredo: u!.totpSegredo },
    data: { totpAtivadoEm: agora, totpUltimoPasso: passo, totpRecuperacao: codigos.map(hashCodigoRecuperacao) },
  });
  if (r.count === 0) return { ok: false, motivo: "sem-ativacao" };
  return { ok: true, codigos };
}

/** Desliga o 2FA (a rota já conferiu a senha): apaga o segredo e os códigos */
export async function desativarDoisFatores(usuarioId: string, zeradoPorId?: string): Promise<void> {
  await prisma.usuario.update({
    where: { id: usuarioId },
    data: {
      totpSegredo: null, totpAtivadoEm: null, totpUltimoPasso: null, totpRecuperacao: [],
      // O administrador zerou (perdeu o celular): o registro de quem e quando, no mesmo UPDATE
      ...(zeradoPorId ? { doisFatoresZeradoEm: new Date(), doisFatoresZeradoPorId: zeradoPorId } : {}),
    },
  });
}

/** Códigos de recuperação novos (os antigos deixam de valer). Sem 2FA ativo: null. */
export async function novosCodigosRecuperacao(usuarioId: string): Promise<string[] | null> {
  const codigos = gerarCodigosRecuperacao();
  const r = await prisma.usuario.updateMany({
    where: { id: usuarioId, totpAtivadoEm: { not: null }, totpSegredo: { not: null } },
    data: { totpRecuperacao: codigos.map(hashCodigoRecuperacao) },
  });
  return r.count ? codigos : null;
}

/** O que o login precisa saber do usuário para conferir o 2º fator */
export interface UsuarioComDoisFatores {
  id: string;
  totpSegredo: string | null;
  totpAtivadoEm: Date | null;
  totpUltimoPasso: number | null;
  totpRecuperacao: string[];
}

export const exigeSegundoFator = (u: Pick<UsuarioComDoisFatores, "totpSegredo" | "totpAtivadoEm">) => doisFatoresLigado(u);

/**
 * O 2º fator no login: o código de 6 números do aplicativo ou um código de recuperação (que deixa de valer na hora).
 * O mesmo código do aplicativo não entra duas vezes (o passo aceito fica gravado).
 */
export async function conferirSegundoFator(u: UsuarioComDoisFatores, codigo: string, agora = new Date()): Promise<"aplicativo" | "recuperacao" | null> {
  const digitado = codigo.trim();
  if (!digitado) return null;

  // Só números, 6 deles: o código do aplicativo. O resto: um código de recuperação (10 letras e números)
  if (!/[a-z]/i.test(digitado) && somenteNumeros(digitado).length === DIGITOS) {
    const segredo = descriptografar(u.totpSegredo);
    if (!segredo) return null;
    const passo = conferirCodigo(segredo, digitado, agora.getTime(), u.totpUltimoPasso);
    if (passo === null) return null;
    // Grava o passo só se ninguém usou um passo igual ou mais novo nesse meio tempo (o mesmo código em dois logins)
    const r = await prisma.usuario.updateMany({
      where: { id: u.id, OR: [{ totpUltimoPasso: null }, { totpUltimoPasso: { lt: passo } }] },
      data: { totpUltimoPasso: passo },
    });
    return r.count ? "aplicativo" : null;
  }

  if (normalizarCodigoRecuperacao(digitado).length !== 10) return null;
  const hash = hashCodigoRecuperacao(digitado);
  if (!u.totpRecuperacao.includes(hash)) return null;
  // Tira o código usado da lista só se ele ainda está lá (o mesmo código em dois logins: um só entra), sem regravar
  // a lista inteira (outro código usado ao mesmo tempo não volta)
  const tirados = await prisma.$executeRaw`UPDATE "usuarios" SET "totp_recuperacao" = array_remove("totp_recuperacao", ${hash}) WHERE "id" = ${u.id} AND ${hash} = ANY("totp_recuperacao")`;
  return tirados ? "recuperacao" : null;
}
