/**
 * O caminho do aplicativo do banco, para os testes do Pix: PNG do QR → pixels (sharp) → texto (jsQR, leitor independente
 * de quem desenha, que é o qrcode) → campos. A leitura dos campos e o código verificador são contas próprias daqui, sem
 * usar nada de lib/financeiro/pix-estatico, e qualquer sobra, repetição ou tamanho errado vira erro.
 */
import jsqr from "jsqr";
import sharp from "sharp";

const jsQR = ((jsqr as unknown as { default?: typeof jsqr }).default ?? jsqr) as typeof jsqr;

/** O texto lido dos pixels do PNG (data URL); `lado` relê no tamanho em que a tela mostra. null = não deu para ler */
export async function textoDoPng(dataUrl: string, lado?: number): Promise<string | null> {
  const m = /^data:image\/png;base64,([A-Za-z0-9+/=]+)$/.exec(dataUrl);
  if (!m) throw new Error("não é um PNG em base64");
  const png = Buffer.from(m[1], "base64");
  if (png.subarray(0, 8).toString("hex") !== "89504e470d0a1a0a") throw new Error("não tem a assinatura de PNG");
  const { data, info } = await (lado ? sharp(png).resize(lado, lado) : sharp(png)).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  return jsQR(new Uint8ClampedArray(data), info.width, info.height)?.data ?? null;
}

/** Os campos "id + tamanho + conteúdo", na ordem em que vieram */
export function camposDoPix(s: string): [string, string][] {
  const campos: [string, string][] = [];
  for (let i = 0; i < s.length;) {
    const m = /^(\d{2})(\d{2})/.exec(s.slice(i));
    if (!m) throw new Error(`campo sem id e tamanho na posição ${i}`);
    const v = s.slice(i + 4, i + 4 + Number(m[2]));
    if (v.length !== Number(m[2])) throw new Error(`campo ${m[1]} menor do que diz`);
    if (campos.some(([id]) => id === m[1])) throw new Error(`campo ${m[1]} repetido`);
    campos.push([m[1], v]);
    i += 4 + v.length;
  }
  return campos;
}

/** CRC16 do Pix (polinômio 1021, início FFFF) por divisão de bits, outra conta que não a do gerador */
export function crcDoPix(s: string): string {
  const bits = [...Buffer.from(s, "utf8")].flatMap((b) => Array.from({ length: 8 }, (_, i) => (b >> (7 - i)) & 1));
  let resto = 0xffff;
  for (const bit of bits) {
    const sai = ((resto >> 15) & 1) ^ bit;
    resto = ((resto * 2) % 0x10000) ^ (sai ? 0x1021 : 0);
  }
  return resto.toString(16).toUpperCase().padStart(4, "0");
}

/** O Pix lido, campo a campo, já com o verificador conferido */
export function lerPix(codigo: string) {
  const campos = camposDoPix(codigo), c = Object.fromEntries(campos);
  const conta = Object.fromEntries(camposDoPix(c["26"] ?? "")), adicional = Object.fromEntries(camposDoPix(c["62"] ?? ""));
  return {
    ordem: campos.map(([id]) => id), formato: c["00"], arranjo: conta["00"], chave: conta["01"], outrosDaConta: Object.keys(conta).filter((k) => k !== "00" && k !== "01"),
    categoria: c["52"], moeda: c["53"], valor: c["54"], pais: c["58"], favorecido: c["59"], cidade: c["60"], identificador: adicional["05"],
    crc: c["63"], crcConfere: codigo.slice(-8, -4) === "6304" && c["63"] === crcDoPix(codigo.slice(0, -4)),
  };
}
