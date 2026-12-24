/**
 * A CARTA DE REAJUSTE ao cliente, em PDF: uma folha por contrato (o lote sai num arquivo só, para imprimir). O desenho vem
 * de lib/pdf/desenho. Os valores chegam prontos (a mesma conta da prévia e do que é gravado ao aplicar): nada é
 * recalculado aqui. Contrato que pede o aceite leva o campo de "De acordo".
 */
import { PDFDocument } from "pdf-lib";
import { C, MARGEM } from "@/lib/pdf/desenho";
import { comUltimaFolhaCheia, type AjustesFolhas } from "@/lib/pdf/folhas";
import { documentoPadrao, nomeECnpj, semCifrao, timbre, type DocumentoPadrao, type EmpresaDoTimbre } from "@/lib/pdf/timbre";
import { textoCompetencia, textoPercentual, type Competencia } from "@/lib/contratos/reajuste";
import { passoCobranca } from "@/lib/financeiro/contrato-previsao";
import { rotuloDocumento } from "@/lib/documento";
import { formatarCpfCnpj, formatarData, formatarDataHora, formatarMoeda, formatarTelefone } from "@/lib/utils";
import { nomeExibido } from "@/lib/clientes/nome-exibido";

export type CartaReajuste = {
  numero: string; cliente: string; documento: string | null; endereco: string | null;
  indice: string; percentual: number; aniversario: Competencia; inicioContrato: string;
  valorAtual: number; valorNovo: number; valeDesde: Competencia; primeiroVencimento: string; periodicidade: string | null; intervaloMeses?: number | null;
  /** Vazio quando o contrato tem um item só (o valor da cobrança já diz tudo) */
  itens: { descricao: string; de: number; para: number }[];
  pedeAceite: boolean;
};
export type EmpresaDaCarta = EmpresaDoTimbre;

function carta(doc: DocumentoPadrao, c: CartaReajuste, agora: Date) {
  const { d, empresa: e } = doc;
  d.novaParte(`Reajuste do contrato ${c.numero} · ${nomeECnpj(e)}`);
  d.novaPagina();
  timbre(doc, "Reajuste do contrato", { rotulo: "Contrato Nº", numero: c.numero });
  d.paragrafo([e.cidade, formatarData(agora)].filter(Boolean).join(", "), { tamanho: 9, cor: C.apoio, depois: 10 });
  d.campos([
    { rotulo: "Cliente", valor: c.cliente }, { rotulo: c.documento ? rotuloDocumento(c.documento) : "CPF ou CNPJ", valor: c.documento ? formatarCpfCnpj(c.documento) : "Não informado" },
    { rotulo: "Início do contrato", valor: formatarData(c.inicioContrato) }, { rotulo: "Endereço", valor: c.endereco || "Não informado" },
  ]);
  d.espaco(6);
  const cobranca = passoCobranca(c) > 1 ? "de cada cobrança" : "mensal";
  d.paragrafo("Prezado cliente,", { tamanho: 9.5, depois: 6 });
  d.paragrafo(
    `O contrato ${c.numero} completa mais um ano em ${textoCompetencia(c.aniversario)}. Conforme a cláusula de reajuste anual, o valor ${cobranca} passa a ser o informado abaixo, a partir da cobrança de ${textoCompetencia(c.valeDesde)}, com vencimento em ${formatarData(c.primeiroVencimento)}.`,
    { tamanho: 9.5, depois: 10 },
  );
  d.resumo([["Valor atual", formatarMoeda(c.valorAtual)], [c.indice, textoPercentual(c.percentual)], ["Valor novo", formatarMoeda(c.valorNovo)]]);
  if (c.itens.length) {
    d.tabela(
      [{ titulo: "Serviço", largura: d.util - 200 }, { titulo: "Valor atual (R$)", largura: 100, direita: true }, { titulo: "Valor novo (R$)", largura: 100, direita: true }],
      c.itens.map((i) => [i.descricao, semCifrao(formatarMoeda(i.de)), semCifrao(formatarMoeda(i.para))]),
      { fecho: d.totais({ linhas: [["Valor atual", formatarMoeda(c.valorAtual)]], total: ["Valor novo", formatarMoeda(c.valorNovo)] }) },
    );
    d.espaco(4);
  }
  // A despedida inteira na mesma folha: o nome da empresa não fica sozinho na seguinte
  d.manterJunto(96);
  d.paragrafo("As cobranças já emitidas não mudam. As demais condições do contrato continuam valendo.", { tamanho: 9.5, depois: 6 });
  const contato = [e.telefone || e.celular ? formatarTelefone((e.telefone || e.celular)!) : null, e.email].filter(Boolean).join(" ou ");
  if (contato) d.paragrafo(`Dúvidas: ${contato}.`, { tamanho: 9.5, depois: 6 });
  d.paragrafo("Atenciosamente,", { tamanho: 9.5, depois: 6 });
  d.paragrafo(nomeExibido(e), { tamanho: 9.5, fonte: d.negrito, depois: 14 });
  if (!c.pedeAceite) return;
  const aceite = d.linhas(`Aceito o valor de ${formatarMoeda(c.valorNovo)} no contrato ${c.numero}, a partir de ${textoCompetencia(c.valeDesde)}.`, d.util - 24, 9.5);
  const altura = 92 + aceite.length * 13;
  d.manterJunto(altura + 6);
  d.caixa(MARGEM, d.y, d.util, altura, undefined, C.borda);
  d.escrever("De acordo do cliente", MARGEM + 12, d.y + 11, { tamanho: 10, fonte: d.negrito });
  aceite.forEach((l, i) => d.escrever(l, MARGEM + 12, d.y + 28 + i * 13, { tamanho: 9.5 }));
  const col = (d.util - 24 - 32) / 3, linha = d.y + altura - 24;
  ["Nome", "Assinatura", "Data"].forEach((t, i) => {
    const x = MARGEM + 12 + i * (col + 16);
    d.reta(x, linha, x + col, linha, C.texto, 0.75);
    d.escrever(t, x, linha + 5, { tamanho: 8.25, cor: C.apoio });
  });
  d.y += altura; d.espaco(12);
}

async function folhasDasCartas(empresa: EmpresaDaCarta, cartas: readonly CartaReajuste[], agora: Date, ajustes: AjustesFolhas) {
  const pdf = await PDFDocument.create();
  pdf.setTitle(cartas.length === 1 ? `Reajuste do contrato ${cartas[0].numero}` : "Reajuste de contratos");
  const doc = await documentoPadrao(pdf, empresa, "Reajuste do contrato", formatarDataHora(agora), ajustes);
  for (const c of cartas) carta(doc, c, agora);
  doc.d.rodapes(doc.d.paginas.length);
  return { d: doc.d, salvar: () => pdf.save() };
}

export async function cartasDeReajustePdf(empresa: EmpresaDaCarta, cartas: readonly CartaReajuste[], agora = new Date()): Promise<Uint8Array> {
  return comUltimaFolhaCheia((ajustes) => folhasDasCartas(empresa, cartas, agora, ajustes));
}
