/**
 * A CARTA DE REAJUSTE ao cliente, em PDF: uma folha por contrato (o lote sai num arquivo só, para imprimir). O desenho vem
 * de lib/pdf/desenho. Os valores chegam prontos (a mesma conta da prévia e do que é gravado ao aplicar): nada é
 * recalculado aqui. Contrato que pede o aceite leva o campo de "De acordo".
 */
import { PDFDocument, StandardFonts } from "pdf-lib";
import { C, Desenho, MARGEM } from "@/lib/pdf/desenho";
import { enderecoEmLinha, type EnderecoPartes } from "@/lib/orcamentos/proposta";
import { textoCompetencia, textoPercentual, type Competencia } from "@/lib/contratos/reajuste";
import { passoCobranca } from "@/lib/financeiro/contrato-previsao";
import { formatarCpfCnpj, formatarData, formatarDataHora, formatarMoeda, formatarTelefone } from "@/lib/utils";
import { nomeExibido } from "@/lib/clientes/nome-exibido";

export type CartaReajuste = {
  numero: string; cliente: string; documento: string | null; endereco: string | null;
  indice: string; percentual: number; aniversario: Competencia; inicioContrato: string;
  valorAtual: number; valorNovo: number; valeDesde: Competencia; primeiroVencimento: string; periodicidade: string | null;
  /** Vazio quando o contrato tem um item só (o valor da cobrança já diz tudo) */
  itens: { descricao: string; de: number; para: number }[];
  pedeAceite: boolean;
};
export type EmpresaDaCarta = EnderecoPartes & {
  nome: string; nomeFantasia: string | null; cnpj: string | null; telefone: string | null; celular: string | null; email: string | null;
};

function carta(d: Desenho, e: EmpresaDaCarta, c: CartaReajuste, agora: Date) {
  d.novaPagina();
  d.y += 6;
  d.tituloGrande("Reajuste do contrato", 18, 30);
  d.paragrafo([e.cidade, formatarData(agora)].filter(Boolean).join(", "), { cor: C.apoio, depois: 14 });
  d.campos([
    { rotulo: "Cliente", valor: c.cliente }, { rotulo: "CPF ou CNPJ", valor: c.documento ? formatarCpfCnpj(c.documento) : "Não informado" },
    { rotulo: "Contrato", valor: `${c.numero}, com início em ${formatarData(c.inicioContrato)}` }, { rotulo: "Endereço", valor: c.endereco || "Não informado" },
  ]);
  d.y += 6;
  const cobranca = passoCobranca(c.periodicidade) > 1 ? "de cada cobrança" : "mensal";
  d.paragrafo("Prezado cliente,", { tamanho: 10.5, depois: 6 });
  d.paragrafo(
    `O contrato ${c.numero} completa mais um ano em ${textoCompetencia(c.aniversario)}. Conforme a cláusula de reajuste anual, o valor ${cobranca} passa a ser o informado abaixo, a partir da cobrança de ${textoCompetencia(c.valeDesde)}, com vencimento em ${formatarData(c.primeiroVencimento)}.`,
    { tamanho: 10.5, depois: 14 },
  );
  const w = (d.util - 20) / 3;
  d.garantir(70);
  ([["Valor atual", formatarMoeda(c.valorAtual)], [c.indice, textoPercentual(c.percentual)], ["Valor novo", formatarMoeda(c.valorNovo)]] as const).forEach(([rotulo, valor], i) => {
    const x = MARGEM + i * (w + 10);
    d.caixa(x, d.y, w, 52, i === 2 ? C.acentoClaro : C.fundo, C.borda);
    d.escrever(d.caber(rotulo.toUpperCase(), w - 20, 7, d.negrito), x + 10, d.y + 10, { tamanho: 7, fonte: d.negrito, cor: C.apoio });
    d.escrever(d.caber(valor, w - 20, 15, d.negrito), x + 10, d.y + 25, { tamanho: 15, fonte: d.negrito });
  });
  d.y += 68;
  if (c.itens.length) {
    d.tabela(
      [{ titulo: "Serviço", largura: d.util - 200 }, { titulo: "Valor atual", largura: 100, direita: true }, { titulo: "Valor novo", largura: 100, direita: true, negrito: true }],
      c.itens.map((i) => [i.descricao, formatarMoeda(i.de), formatarMoeda(i.para)]),
    );
    d.y += 8;
  }
  d.paragrafo("As cobranças já emitidas não mudam. As demais condições do contrato continuam valendo.", { tamanho: 10.5, depois: 6 });
  const contato = [e.telefone || e.celular ? formatarTelefone((e.telefone || e.celular)!) : null, e.email].filter(Boolean).join(" ou ");
  if (contato) d.paragrafo(`Dúvidas: ${contato}.`, { tamanho: 10.5, depois: 6 });
  d.paragrafo("Atenciosamente,", { tamanho: 10.5, depois: 10 });
  const empresa = nomeExibido(e);
  d.paragrafo(empresa, { tamanho: 10.5, fonte: d.negrito });
  d.paragrafo([e.cnpj ? `CNPJ ${formatarCpfCnpj(e.cnpj)}` : null, enderecoEmLinha(e)].filter(Boolean).join(" · "), { tamanho: 8.5, cor: C.apoio, depois: 18 });
  if (!c.pedeAceite) return;
  d.manterJunto(112);
  d.caixa(MARGEM, d.y, d.util, 104, undefined, C.borda);
  d.escrever("DE ACORDO DO CLIENTE", MARGEM + 12, d.y + 12, { tamanho: 7.5, fonte: d.negrito, cor: C.apoio });
  d.escrever(d.caber(`Aceito o valor de ${formatarMoeda(c.valorNovo)} no contrato ${c.numero}, a partir de ${textoCompetencia(c.valeDesde)}.`, d.util - 24, 10), MARGEM + 12, d.y + 27, { tamanho: 10 });
  const col = (d.util - 24 - 32) / 3;
  ["Nome", "Assinatura", "Data"].forEach((t, i) => {
    const x = MARGEM + 12 + i * (col + 16);
    d.reta(x, d.y + 80, x + col, d.y + 80, C.apoio);
    d.escrever(t, x, d.y + 85, { tamanho: 8, cor: C.apoio });
  });
  d.y += 116;
}

export async function cartasDeReajustePdf(empresa: EmpresaDaCarta, cartas: readonly CartaReajuste[], agora = new Date()): Promise<Uint8Array> {
  const pdf = await PDFDocument.create();
  const [normal, negrito] = [await pdf.embedFont(StandardFonts.Helvetica), await pdf.embedFont(StandardFonts.HelveticaBold)];
  const titulo = cartas.length === 1 ? `Reajuste do contrato ${cartas[0].numero}` : "Reajuste de contratos";
  pdf.setTitle(titulo);
  const d = new Desenho(pdf, normal, negrito, { empresa: nomeExibido(empresa), titulo: "Carta de reajuste", geradoEm: formatarDataHora(agora) });
  for (const c of cartas) carta(d, empresa, c, agora);
  d.rodapes(d.paginas.length);
  return pdf.save();
}
