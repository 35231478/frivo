/**
 * O PIX DA EMPRESA com o valor e o identificador da cobrança: o "copia e cola" do QR estático do Banco Central, montado
 * com a chave do cadastro da empresa. Nada é registrado em banco nenhum e ninguém avisa o pagamento: a confirmação é da
 * empresa, pela conciliação. Puro (servidor e testes).
 */
import { cpfValido, digitos } from "@/lib/documento";
import { lerChavePix } from "@/lib/financeiro/chave-pix";

const campo = (id: string, v: string) => `${id}${String(v.length).padStart(2, "0")}${v}`;

function crc16(s: string): string {
  let crc = 0xffff;
  for (const b of Buffer.from(s, "utf8")) {
    crc ^= b << 8;
    for (let i = 0; i < 8; i++) crc = crc & 0x8000 ? ((crc << 1) ^ 0x1021) & 0xffff : (crc << 1) & 0xffff;
  }
  return crc.toString(16).toUpperCase().padStart(4, "0");
}

/** O nome e a cidade no formato do QR: sem acento nem símbolo, no tamanho que o padrão aceita */
const limpo = (texto: string | null | undefined, max: number) =>
  (texto ?? "").normalize("NFD").replace(/[^\x20-\x7e]/g, "").replace(/[^A-Za-z0-9 .&/-]/g, " ").replace(/\s+/g, " ").trim().slice(0, max).trim();

/** O identificador do Pix aceita só letras e números: "CR-3361/2" vira "CR3361P2" (a barra é a parcela) */
export const identificadorDoPix = (numero: string) => numero.replace(/\//g, "P").replace(/[^A-Za-z0-9]/g, "").slice(0, 25) || "***";

/**
 * A chave no formato do Pix, ou null. Os 11 números soltos que valem como CPF e também como celular não entram: o QR
 * poderia levar o dinheiro para outra pessoa.
 */
export function chaveParaOQr(chave: string | null | undefined): string | null {
  const c = (chave ?? "").trim();
  const lida = c ? lerChavePix(c) : null;
  if (!lida?.ok || /[^\x21-\x7e]/.test(lida.chave)) return null;
  // Com a pontuação de CPF e o dígito errado, é um CPF digitado errado, não um celular
  if (lida.tipo === "TELEFONE" && /^\d{3}\.\d{3}\.\d{3}-?\d{2}$/.test(c)) return null;
  if (/^\d{11}$/.test(c) && cpfValido(c) && /^[1-9][1-9]9/.test(digitos(c))) return null;
  return lida.chave;
}

/** O copia e cola do Pix da empresa; null sem chave que valha ou sem valor */
export function pixDaEmpresa(p: { chave: string | null | undefined; valor: number; numero: string; favorecido: string; cidade?: string | null }): string | null {
  const chave = chaveParaOQr(p.chave), favorecido = limpo(p.favorecido, 25);
  if (!chave || !favorecido || !(p.valor > 0)) return null;
  const corpo = campo("00", "01") + campo("26", campo("00", "br.gov.bcb.pix") + campo("01", chave)) + campo("52", "0000") + campo("53", "986")
    + campo("54", p.valor.toFixed(2)) + campo("58", "BR") + campo("59", favorecido) + campo("60", limpo(p.cidade, 15) || "BRASIL")
    + campo("62", campo("05", identificadorDoPix(p.numero))) + "6304";
  return corpo + crc16(corpo);
}
