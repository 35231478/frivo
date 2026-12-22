/**
 * Verificação em duas etapas (2FA) com aplicativo autenticador: o código de 6 números que muda a cada 30 segundos
 * (TOTP, RFC 6238, HMAC-SHA1, o padrão do Google Authenticator, Microsoft Authenticator, Authy e 1Password).
 *
 * Regras puras (só o `crypto` do Node): o segredo, o código de um instante, a conferência com a folga de um passo para
 * cada lado (relógio do celular um pouco adiantado ou atrasado), o endereço otpauth:// do QR code e os códigos de
 * recuperação. Quem grava e lê do banco é lib/acesso/dois-fatores.
 */
import { createHash, createHmac, randomBytes, timingSafeEqual } from "node:crypto";

const ALFABETO_BASE32 = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
/** Duração de cada código (segundos) e quantos números ele tem */
export const PERIODO_S = 30;
export const DIGITOS = 6;
/** Folga: aceita o código do passo anterior e do seguinte (até 30 s de diferença no relógio do celular) */
const FOLGA_PASSOS = 1;
/** Quantos códigos de recuperação a pessoa recebe (cada um entra uma vez) */
export const QUANTOS_CODIGOS_RECUPERACAO = 10;

export function paraBase32(dados: Uint8Array): string {
  let bits = 0, valor = 0, saida = "";
  for (const byte of dados) {
    valor = (valor << 8) | byte;
    bits += 8;
    while (bits >= 5) {
      saida += ALFABETO_BASE32[(valor >>> (bits - 5)) & 31];
      bits -= 5;
    }
  }
  if (bits > 0) saida += ALFABETO_BASE32[(valor << (5 - bits)) & 31];
  return saida;
}

/** Base32 (RFC 4648) sem preenchimento; aceita minúsculas e espaços. Caractere inválido: null. */
export function deBase32(texto: string): Buffer | null {
  const limpo = texto.replace(/[\s=]/g, "").toUpperCase();
  let bits = 0, valor = 0;
  const bytes: number[] = [];
  for (const c of limpo) {
    const i = ALFABETO_BASE32.indexOf(c);
    if (i < 0) return null;
    valor = (valor << 5) | i;
    bits += 5;
    if (bits >= 8) {
      bytes.push((valor >>> (bits - 8)) & 255);
      bits -= 8;
    }
  }
  return Buffer.from(bytes);
}

/** Um segredo novo: 20 bytes aleatórios (160 bits, o tamanho do HMAC-SHA1), em base32 */
export function gerarSegredo(): string {
  return paraBase32(randomBytes(20));
}

/** O passo de 30 s de um instante */
export const passoDoInstante = (ms: number) => Math.floor(ms / 1000 / PERIODO_S);

/** O código de um passo (RFC 4226: truncamento dinâmico do HMAC) */
export function codigoDoPasso(segredo: Buffer, passo: number, digitos = DIGITOS): string {
  const mensagem = Buffer.alloc(8);
  mensagem.writeBigUInt64BE(BigInt(passo));
  const hmac = createHmac("sha1", segredo).update(mensagem).digest();
  const inicio = hmac[hmac.length - 1] & 0x0f;
  const binario = ((hmac[inicio] & 0x7f) << 24) | (hmac[inicio + 1] << 16) | (hmac[inicio + 2] << 8) | hmac[inicio + 3];
  return String(binario % 10 ** digitos).padStart(digitos, "0");
}

/** O código como a pessoa digitou: só os números ("123 456" e "123-456" valem) */
export const somenteNumeros = (codigo: string) => codigo.replace(/\D/g, "");

/**
 * Confere o código do aplicativo. Devolve o passo que bateu (para gravar e não aceitar o mesmo código de novo) ou null.
 * `depoisDoPasso`: o último passo já aceito; um código desse passo ou de antes é recusado (o mesmo código não entra duas vezes).
 */
export function conferirCodigo(segredoBase32: string, codigo: string, agoraMs: number, depoisDoPasso: number | null = null): number | null {
  const segredo = deBase32(segredoBase32);
  const digitado = somenteNumeros(codigo);
  if (!segredo || segredo.length === 0 || digitado.length !== DIGITOS) return null;
  const atual = passoDoInstante(agoraMs);
  for (let d = -FOLGA_PASSOS; d <= FOLGA_PASSOS; d++) {
    const passo = atual + d;
    if (depoisDoPasso !== null && passo <= depoisDoPasso) continue;
    if (timingSafeEqual(Buffer.from(codigoDoPasso(segredo, passo)), Buffer.from(digitado))) return passo;
  }
  return null;
}

/**
 * O endereço que o QR code leva ao aplicativo: otpauth://totp/Frivo:pessoa@empresa?secret=…&issuer=Frivo
 * (o aplicativo mostra "Frivo" e o e-mail da conta).
 */
export function enderecoOtpauth(o: { emissor: string; conta: string; segredo: string }): string {
  const rotulo = `${encodeURIComponent(o.emissor)}:${encodeURIComponent(o.conta)}`;
  const q = new URLSearchParams({ secret: o.segredo, issuer: o.emissor, algorithm: "SHA1", digits: String(DIGITOS), period: String(PERIODO_S) });
  return `otpauth://totp/${rotulo}?${q.toString()}`;
}

/** O segredo em grupos de 4 para digitar à mão no aplicativo (quando não dá para ler o QR code) */
export const segredoEmGrupos = (segredo: string) => segredo.replace(/(.{4})/g, "$1 ").trim();

/**
 * Códigos de recuperação: 10 letras e números (50 bits) em dois grupos, "k7f2m-9xq4p". Servem quando o celular se perde.
 * Mostrados UMA vez; no banco fica só o SHA-256 de cada um.
 */
export function gerarCodigosRecuperacao(quantos = QUANTOS_CODIGOS_RECUPERACAO): string[] {
  return Array.from({ length: quantos }, () => {
    const c = paraBase32(randomBytes(7)).slice(0, 10).toLowerCase();
    return `${c.slice(0, 5)}-${c.slice(5)}`;
  });
}

/** O código de recuperação como a pessoa digitou: minúsculo, sem espaço nem traço */
export const normalizarCodigoRecuperacao = (codigo: string) => codigo.toLowerCase().replace(/[^a-z0-9]/g, "");

export const hashCodigoRecuperacao = (codigo: string) => createHash("sha256").update(normalizarCodigoRecuperacao(codigo)).digest("hex");
