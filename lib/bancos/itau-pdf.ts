/**
 * O PDF do boleto do Itaú. A API de Cobrança do Itaú não devolve PDF (docs/boletos/itau/README.md): a empresa monta o
 * boleto com os códigos que o banco registrou. Recibo do pagador em cima, ficha de compensação embaixo com o código de
 * barras (intercalado 2 de 5) e, quando o banco deu o Pix, o QR para pagar com Pix. A4, letras grandes o bastante
 * para ler no celular.
 */
import { PDFDocument, StandardFonts, rgb, type PDFFont, type PDFPage } from "pdf-lib";
import QRCode from "qrcode";
import { formatarCpfCnpj, formatarMoeda } from "@/lib/utils";
import { codigoBarrasDaLinha, dacNossoNumeroItau, linhaFormatada } from "@/lib/bancos/itau-regras";

export interface DadosPdfItau {
  beneficiario: { nome: string; documento: string; endereco: string };
  agencia: string;
  /** Conta com dígito, só números ("123456" = 12345-6) */
  conta: string;
  idBeneficiario: string;
  carteira: string;
  nossoNumero: string;
  seuNumero: string;
  pagador: { nome: string; documento: string; endereco: string };
  /** AAAA-MM-DD */
  vencimento: string;
  /** AAAA-MM-DD */
  emissao: string;
  valor: number;
  linhaDigitavel: string | null;
  codigoBarras: string | null;
  pixCopiaECola: string | null;
  instrucoes: string[];
}

/** Larguras do intercalado 2 de 5 (N = fina, W = grossa) */
const PADROES = ["NNWWN", "WNNNW", "NWNNW", "WWNNN", "NNWNW", "WNWNN", "NWWNN", "NNNWW", "WNNWN", "NWNWN"];

/** As barras do código (44 números): lista de [é barra, largura em módulos] */
export function barrasIntercalado25(codigo: string): [boolean, number][] {
  const r: [boolean, number][] = [[true, 1], [false, 1], [true, 1], [false, 1]];
  const larg = (c: string) => (c === "W" ? 3 : 1);
  for (let i = 0; i + 1 < codigo.length; i += 2) {
    const a = PADROES[Number(codigo[i])], b = PADROES[Number(codigo[i + 1])];
    for (let k = 0; k < 5; k++) { r.push([true, larg(a[k])]); r.push([false, larg(b[k])]); }
  }
  r.push([true, 3], [false, 1], [true, 1]);
  return r;
}

const dataBR = (iso: string) => { const [a, m, d] = iso.slice(0, 10).split("-"); return `${d}/${m}/${a}`; };
const contaComDigito = (c: string) => (c.length > 1 ? `${c.slice(0, -1)}-${c.slice(-1)}` : c);

export async function gerarPdfBoletoItau(d: DadosPdfItau): Promise<Uint8Array> {
  const pdf = await PDFDocument.create();
  pdf.setTitle(`Boleto Itaú ${d.nossoNumero}`);
  pdf.setProducer("Frivo");
  const page = pdf.addPage([595.28, 841.89]);
  const fonte = await pdf.embedFont(StandardFonts.Helvetica);
  const negrito = await pdf.embedFont(StandardFonts.HelveticaBold);
  const M = 32, L = page.getWidth() - 2 * M;
  const cinza = rgb(0.35, 0.38, 0.43), linha = rgb(0.55, 0.57, 0.6);
  const nn = `${d.carteira}/${d.nossoNumero}-${dacNossoNumeroItau(d.idBeneficiario, d.carteira, d.nossoNumero)}`;
  const agConta = `${d.agencia} / ${contaComDigito(d.conta)}`;
  const linhaTxt = linhaFormatada(d.linhaDigitavel);
  const barras = d.codigoBarras ?? (d.linhaDigitavel ? codigoBarrasDaLinha(d.linhaDigitavel) : null);

  const texto = (p: PDFPage, t: string, x: number, y: number, tam: number, f: PDFFont = fonte, cor = rgb(0, 0, 0)) =>
    p.drawText(cabe(t, f, tam, L - (x - M)), { x, y, size: tam, font: f, color: cor });
  const campo = (rotulo: string, valor: string, x: number, y: number, w: number, h = 26, destaque = false) => {
    page.drawRectangle({ x, y, width: w, height: h, borderColor: linha, borderWidth: 0.6 });
    page.drawText(rotulo, { x: x + 3, y: y + h - 8, size: 6.5, font: fonte, color: cinza });
    page.drawText(cabe(valor, destaque ? negrito : fonte, destaque ? 11 : 9.5, w - 6), { x: x + 3, y: y + 5, size: destaque ? 11 : 9.5, font: destaque ? negrito : fonte });
  };
  const cabecalho = (y: number, comLinha: boolean) => {
    page.drawText("Itaú", { x: M, y, size: 18, font: negrito, color: rgb(0.93, 0.44, 0) });
    page.drawLine({ start: { x: M + 44, y: y - 4 }, end: { x: M + 44, y: y + 16 }, thickness: 1, color: linha });
    page.drawText("341-7", { x: M + 52, y, size: 15, font: negrito });
    page.drawLine({ start: { x: M + 102, y: y - 4 }, end: { x: M + 102, y: y + 16 }, thickness: 1, color: linha });
    if (comLinha) texto(page, linhaTxt, M + 112, y + 1, 11.5, negrito);
    else texto(page, "Recibo do pagador", M + 112, y + 1, 11, negrito);
  };

  // ---- Recibo do pagador ----
  let y = 790;
  cabecalho(y, false);
  y -= 36;
  campo("Beneficiário", `${d.beneficiario.nome} · ${formatarCpfCnpj(d.beneficiario.documento)}`, M, y, L * 0.6);
  campo("Agência / Código do beneficiário", agConta, M + L * 0.6, y, L * 0.4);
  y -= 26;
  campo("Pagador", `${d.pagador.nome} · ${formatarCpfCnpj(d.pagador.documento)}`, M, y, L * 0.6);
  campo("Nosso número", nn, M + L * 0.6, y, L * 0.4);
  y -= 26;
  campo("Vencimento", dataBR(d.vencimento), M, y, L * 0.25, 26, true);
  campo("Valor do documento", formatarMoeda(d.valor), M + L * 0.25, y, L * 0.25, 26, true);
  campo("Número do documento", d.seuNumero, M + L * 0.5, y, L * 0.25);
  campo("Data do documento", dataBR(d.emissao), M + L * 0.75, y, L * 0.25);
  y -= 22;
  texto(page, "Linha digitável", M, y, 7, fonte, cinza);
  y -= 14;
  texto(page, linhaTxt || "—", M, y, 12, negrito);

  // ---- Pix (quando o banco deu) ----
  if (d.pixCopiaECola) {
    y -= 18;
    const png = await QRCode.toBuffer(d.pixCopiaECola, { type: "png", margin: 1, width: 300, errorCorrectionLevel: "M" });
    const img = await pdf.embedPng(png);
    const lado = 118;
    page.drawImage(img, { x: M, y: y - lado, width: lado, height: lado });
    texto(page, "Pague com Pix", M + lado + 14, y - 18, 13, negrito);
    texto(page, "Abra o app do seu banco, escolha Pix e leia o QR code.", M + lado + 14, y - 36, 9.5);
    texto(page, "Ou use o Pix copia e cola:", M + lado + 14, y - 52, 9.5);
    const pedacos = quebrar(d.pixCopiaECola, fonte, 7.5, L - lado - 14);
    pedacos.slice(0, 6).forEach((p, i) => texto(page, p, M + lado + 14, y - 66 - i * 10, 7.5, fonte, cinza));
    y -= lado + 6;
  }

  // ---- Corte ----
  y -= 18;
  for (let x = M; x < M + L; x += 8) page.drawLine({ start: { x, y }, end: { x: x + 4, y }, thickness: 0.6, color: linha });
  texto(page, "Corte na linha pontilhada", M + L - 92, y + 4, 6.5, fonte, cinza);

  // ---- Ficha de compensação ----
  y -= 34;
  cabecalho(y, true);
  y -= 34;
  const col = L * 0.72, dir = L - col;
  campo("Local de pagamento", "Pagável em qualquer banco ou lotérica até o vencimento", M, y, col);
  campo("Vencimento", dataBR(d.vencimento), M + col, y, dir, 26, true);
  y -= 26;
  campo("Beneficiário", `${d.beneficiario.nome} · ${formatarCpfCnpj(d.beneficiario.documento)}`, M, y, col);
  campo("Agência / Código do beneficiário", agConta, M + col, y, dir);
  y -= 26;
  const q = col / 5;
  campo("Data do documento", dataBR(d.emissao), M, y, q);
  campo("Número do documento", d.seuNumero, M + q, y, q);
  campo("Espécie doc.", "DM", M + 2 * q, y, q);
  campo("Aceite", "N", M + 3 * q, y, q);
  campo("Data processamento", dataBR(d.emissao), M + 4 * q, y, q);
  campo("Nosso número", nn, M + col, y, dir);
  y -= 26;
  campo("Uso do banco", "", M, y, q);
  campo("Carteira", d.carteira, M + q, y, q);
  campo("Espécie", "R$", M + 2 * q, y, q);
  campo("Quantidade", "", M + 3 * q, y, q);
  campo("Valor", "", M + 4 * q, y, q);
  campo("(=) Valor do documento", formatarMoeda(d.valor), M + col, y, dir, 26, true);
  y -= 104;
  page.drawRectangle({ x: M, y, width: col, height: 104, borderColor: linha, borderWidth: 0.6 });
  page.drawText("Instruções (texto de responsabilidade do beneficiário)", { x: M + 3, y: y + 96, size: 6.5, font: fonte, color: cinza });
  d.instrucoes.flatMap((t) => emLinhas(t, fonte, 9, col - 8)).slice(0, 7).forEach((t, i) => texto(page, t, M + 4, y + 80 - i * 12, 9));
  ["(-) Desconto / Abatimento", "(+) Mora / Multa", "(=) Valor cobrado", ""].forEach((r, i) => {
    page.drawRectangle({ x: M + col, y: y + 104 - (i + 1) * 26, width: dir, height: 26, borderColor: linha, borderWidth: 0.6 });
    if (r) page.drawText(r, { x: M + col + 3, y: y + 104 - i * 26 - 8, size: 6.5, font: fonte, color: cinza });
  });
  y -= 46;
  page.drawRectangle({ x: M, y, width: L, height: 46, borderColor: linha, borderWidth: 0.6 });
  page.drawText("Pagador", { x: M + 3, y: y + 38, size: 6.5, font: fonte, color: cinza });
  texto(page, `${d.pagador.nome} · ${formatarCpfCnpj(d.pagador.documento)}`, M + 4, y + 24, 9.5);
  texto(page, d.pagador.endereco, M + 4, y + 11, 8.5, fonte, cinza);
  page.drawText("Autenticação mecânica · Ficha de compensação", { x: M + L - 170, y: y - 10, size: 6.5, font: fonte, color: cinza });

  // ---- Código de barras ----
  if (barras && /^\d{44}$/.test(barras)) {
    const larguras = barrasIntercalado25(barras);
    const modulos = larguras.reduce((s, [, w]) => s + w, 0);
    const modulo = 292 / modulos; // 103 mm
    let x = M;
    const alto = 46;
    for (const [barra, w] of larguras) {
      if (barra) page.drawRectangle({ x, y: y - 18 - alto, width: w * modulo, height: alto, color: rgb(0, 0, 0) });
      x += w * modulo;
    }
  }
  return pdf.save();
}

/** Corta o texto que não cabe (com reticências) */
function cabe(t: string, f: PDFFont, tam: number, max: number): string {
  const s = semCaracteresForaDaFonte(t);
  if (f.widthOfTextAtSize(s, tam) <= max) return s;
  let r = s;
  while (r.length > 1 && f.widthOfTextAtSize(`${r}…`, tam) > max) r = r.slice(0, -1);
  return `${r}…`;
}

/** Quebra um texto sem espaços (o Pix) em linhas da largura */
function quebrar(t: string, f: PDFFont, tam: number, max: number): string[] {
  const r: string[] = [];
  let atual = "";
  for (const c of t) {
    if (f.widthOfTextAtSize(atual + c, tam) > max) { r.push(atual); atual = ""; }
    atual += c;
  }
  if (atual) r.push(atual);
  return r;
}

/** Quebra entre palavras (a palavra que não cabe sozinha é cortada) */
function emLinhas(t: string, f: PDFFont, tam: number, max: number): string[] {
  const r: string[] = [];
  let atual = "";
  for (const p of semCaracteresForaDaFonte(t).split(" ").flatMap((w) => quebrar(w, f, tam, max))) {
    const junto = atual ? `${atual} ${p}` : p;
    if (f.widthOfTextAtSize(junto, tam) <= max) { atual = junto; continue; }
    r.push(atual); atual = p;
  }
  if (atual) r.push(atual);
  return r;
}

/** A Helvetica padrão só tem o Latin-1: o resto vira "?" em vez de derrubar o PDF */
function semCaracteresForaDaFonte(t: string): string {
  return t.replace(/[^\x20-\x7E\u00A0-\u00FF…]/g, (c) => (c === "\u202F" ? " " : "?"));
}
