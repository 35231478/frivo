/**
 * PROJETOS / OBRAS (O-4, PR B) — o BOLETIM DE MEDIÇÃO em PDF (pdf-lib, a maquinaria de lib/pdf/desenho), numa folha
 * deitada: a empresa e a obra no alto, a tabela por capítulo (contratado, anterior, período, acumulado e saldo), o
 * total, os valores (bruto, entrada, retenção, líquido) e a aprovação; em anexo, as OS do período (o número abre o
 * relatório de cada uma) e o avanço de cada etapa. Nunca custos. Com o diário escolhido no envio, a seção "Diário de
 * obra" do período da medição (lib/projetos/diario-pdf).
 */
import type { PDFImage } from "pdf-lib";
import { C, MARGEM, type Desenho } from "@/lib/pdf/desenho";
import { embutirFoto } from "@/lib/pdf/imagem";
import { comUltimaFolhaCheia, type AjustesFolhas } from "@/lib/pdf/folhas";
import { semCifrao } from "@/lib/pdf/timbre";
import { abrirPdfDaObra, dataBR, dataHoraBR } from "@/lib/projetos/pdf-comum";
import { reais, textoNumero } from "@/lib/projetos/planilha";
import type { Boletim, LinhaBoletim, TotaisBoletim } from "@/lib/projetos/medicao-aprovacao-server";
import { secaoDiarioPdf, type LerFotoDiario } from "@/lib/projetos/diario-pdf";
import { imagemFotoDiario } from "@/lib/projetos/diario-server";

export interface BoletimPdf { bytes: Uint8Array; paginas: number; nomeArquivo: string }

const pct = (n: number) => `${n.toLocaleString("pt-BR", { maximumFractionDigits: 2 })}%`;
const FOLGA = 5;

function colunas(d: Desenho) {
  const fixas = [{ titulo: "Código", largura: 52 }, { titulo: "Unidade", largura: 48 }, { titulo: "Quantidade no período", largura: 66, direita: true },
    { titulo: "Contratado (R$)", largura: 76, direita: true }, { titulo: "Anterior (R$)", largura: 76, direita: true }, { titulo: "Período (R$)", largura: 74, direita: true },
    { titulo: "Acumulado (R$)", largura: 76, direita: true }, { titulo: "Acumulado (%)", largura: 62, direita: true }, { titulo: "Saldo (R$)", largura: 74, direita: true }];
  const usado = fixas.reduce((s, c) => s + c.largura, 0);
  return [fixas[0], { titulo: "Descrição", largura: d.util - usado }, ...fixas.slice(1)];
}
const percentual = (t: TotaisBoletim) => pct(t.contratado ? Math.round((t.acumulado / t.contratado) * 10000) / 100 : 0);
const valoresLinha = (t: TotaisBoletim, acumulado: string) => [...[t.contratado, t.anterior, t.periodo, t.acumulado].map((v) => semCifrao(reais(v))), acumulado, semCifrao(reais(t.saldo))];

function tabela(d: Desenho, b: Boletim) {
  const cols = colunas(d), varios = b.capitulos.length > 1;
  // O total da obra, embaixo das mesmas colunas e na folha da última linha
  const total = {
    altura: 18,
    desenhar: () => d.tabela(cols.map((c) => ({ ...c, negrito: true })), [["", "Total da obra", "", "", ...valoresLinha(b.total, percentual(b.total))]], { linhaDeTotal: true, folga: FOLGA }),
  };
  b.capitulos.forEach((c, i) => {
    if (varios) d.titulo(c.nome);
    const linhas = c.linhas.map((l: LinhaBoletim) => [
      l.codigo ?? "", l.descricao, l.unidade ?? "", l.quantidadePeriodo ? textoNumero(l.quantidadePeriodo) : "—", ...valoresLinha(l, pct(l.percentualAcumulado)),
    ]);
    const n = linhas.length;
    if (varios) linhas.push(["", `Total de ${c.nome}`, "", "", ...valoresLinha(c.total, percentual(c.total))]);
    d.tabela(cols, linhas, {
      folga: FOLGA, estilo: (l) => (l === n ? { negrito: true, fundo: C.fundo } : undefined), junto: (l) => varios && l === n - 1,
      fecho: i === b.capitulos.length - 1 ? total : undefined,
    });
  });
  if (!b.capitulos.length) total.desenhar();
}

async function valores(d: Desenho, b: Boletim, assinatura: PDFImage | null) {
  const v = b.valores;
  const linhas: [string, string, boolean][] = [["Valor medido no período", reais(v.valorBruto), false]];
  if (v.descontoEntrada) linhas.push(["Desconto da entrada", `- ${reais(v.descontoEntrada)}`, false]);
  if (v.retencaoValor || v.retencaoPercentual) linhas.push([`Retenção contratual (${pct(v.retencaoPercentual ?? 0)})`, `- ${reais(v.retencaoValor)}`, false]);
  linhas.push(["Valor a faturar", reais(v.valorLiquido), true]);
  const largura = 300, x = d.largura - MARGEM - largura;
  const larguraEsq = x - MARGEM - 24;
  // Curta, ao lado dos valores; comprida, embaixo deles e inteira (antes parava na 6ª linha, sem avisar)
  const observacao = b.medicao.observacao ? d.linhas(b.medicao.observacao, larguraEsq, 9) : [];
  const aoLado = observacao.length > 0 && observacao.length <= 6;
  const a = b.aprovacao;
  const aprovacao = a ? d.linhas(`Aprovada por ${a.nome ?? "—"}${a.documento ? ` (${a.documento})` : ""} em ${dataHoraBR(a.em)}, ${a.origem === "LINK" ? "pelo link" : "com documento do cliente"}.`, larguraEsq, 9) : [];
  // O bloco inteiro na mesma folha: os valores e, ao lado, a observação curta e a aprovação com a assinatura
  const esquerda = (aoLado ? 17 + observacao.length * 12 : 0) + (a ? 11 + aprovacao.length * 12 + (assinatura ? 72 : 0) : 0);
  d.garantir(Math.max(linhas.length * 18 + 10, esquerda + 6));
  const topoBloco = d.y;
  linhas.forEach(([rotulo, valor, forte], i) => {
    const y = topoBloco + i * 18;
    const f = forte ? d.negrito : d.normal, t = forte ? 12 : 8.25, cor = forte ? C.acento : undefined;
    if (forte) d.caixa(x, y - 2, largura, 24, C.acentoClaro);
    d.escrever(rotulo, x + 8, y + (forte ? 6 : 2), { tamanho: forte ? 9.75 : 8.25, fonte: f, cor: forte ? C.acento : C.apoio });
    d.escrever(valor, x + largura - 8 - f.widthOfTextAtSize(d.limpo(valor), t), y + (forte ? 4 : 2), { tamanho: t, fonte: f, cor });
  });
  // À esquerda dos valores: a observação e a aprovação
  let y = topoBloco;
  if (aoLado) {
    d.escrever("Observação", MARGEM, y, { tamanho: 8.25, cor: C.apoio });
    y += 11;
    for (const l of observacao) { d.escrever(l, MARGEM, y, { tamanho: 9 }); y += 12; }
    y += 6;
  }
  if (a) {
    d.escrever("Aprovação", MARGEM, y, { tamanho: 8.25, cor: C.apoio });
    y += 11;
    for (const l of aprovacao) { d.escrever(l, MARGEM, y, { tamanho: 9 }); y += 12; }
    if (assinatura) {
      const escala = Math.min(180 / assinatura.width, 60 / assinatura.height);
      const w = assinatura.width * escala, h = assinatura.height * escala;
      d.pagina.drawImage(assinatura, { x: MARGEM, y: d.altura - y - h - 4, width: w, height: h });
      y += h + 8;
      d.reta(MARGEM, y, MARGEM + 200, y, C.borda);
      y += 4;
    }
  }
  d.y = Math.max(topoBloco + linhas.length * 18 + 10, y + 6);
  if (observacao.length && !aoLado) {
    d.garantir(40);
    d.escrever("Observação", MARGEM, d.y, { tamanho: 8.25, cor: C.apoio });
    d.y += 11;
    d.paragrafo(b.medicao.observacao!, { tamanho: 9, depois: 6 });
  }
}

function anexo(d: Desenho, b: Boletim) {
  d.titulo("Relatório do período");
  if (b.os.length) {
    d.tabela(
      [{ titulo: "Concluída em", largura: 80 }, { titulo: "Ordem de serviço", largura: 100 }, { titulo: "Etapa", largura: d.util - 310 }, { titulo: "Quantidade executada", largura: 130, direita: true }],
      b.os.map((o) => [dataBR(o.data), o.numero, o.etapa ?? "—", o.quantidade === null ? "—" : textoNumero(o.quantidade)]),
      { links: b.os.map((o) => [null, o.href]) },
    );
  } else d.paragrafo("Nenhuma OS concluída no período.", { tamanho: 9, cor: C.apoio, depois: 8 });
  if (b.etapas.length) {
    d.titulo(`Avanço por etapa em ${dataBR(b.medicao.fim)}`);
    d.tabela([{ titulo: "Etapa", largura: d.util - 100 }, { titulo: "Avanço", largura: 100, direita: true }], b.etapas.map((e) => [e.nome, pct(e.avanco)]));
  }
}

async function folhasDoBoletim(b: Boletim, op: { lerFoto?: LerFotoDiario }, ajustes: AjustesFolhas) {
  const { doc, d } = await abrirPdfDaObra({
    ajustes,
    empresa: b.empresa, obra: b.obra, nome: `Boletim de medição, ${b.medicao.titulo},`, titulo: `Boletim de medição · ${b.medicao.titulo}`, emitidoEm: b.emitidoEm, paisagem: true,
    // quem lê é o cliente
    direita: [["Período", b.medicao.periodo], ["Situação", b.situacao === "ENVIADA" ? "Aguardando aprovação" : b.situacaoRotulo]],
  });
  tabela(d, b);
  await valores(d, b, await embutirFoto(doc, b.aprovacao?.assinaturaUrl));
  anexo(d, b);
  if (b.diario) await secaoDiarioPdf(d, 2, b.diario, op.lerFoto ?? ((id) => imagemFotoDiario(b.empresaId, id)));
  d.rodapes(d.paginas.length);
  return { d, salvar: async () => ({ bytes: await doc.save(), paginas: doc.getPageCount(), nomeArquivo: b.nomeArquivo }) };
}

export async function gerarPdfBoletim(b: Boletim, op: { lerFoto?: LerFotoDiario } = {}): Promise<BoletimPdf> {
  return comUltimaFolhaCheia((ajustes) => folhasDoBoletim(b, op, ajustes));
}
