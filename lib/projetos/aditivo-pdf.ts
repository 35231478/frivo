/**
 * PROJETOS / OBRAS (O-6, PR A) — o ADITIVO DO CONTRATO em PDF (pdf-lib, a maquinaria de lib/pdf/desenho), em A4: a
 * empresa, a obra e o cliente no alto, o motivo, os itens novos, as alterações de quantidade, o valor do contrato antes e
 * depois, o prazo e a aprovação (nome, documento, data e a assinatura). Gerado na hora, com o estado guardado. NUNCA
 * custos.
 */
import { embutirFoto } from "@/lib/pdf/imagem";
import { comUltimaFolhaCheia, type AjustesFolhas } from "@/lib/pdf/folhas";
import { semCifrao } from "@/lib/pdf/timbre";
import { abrirPdfDaObra, alturaAssinatura, assinaturaDoCliente, dataBR, dataHoraBR } from "@/lib/projetos/pdf-comum";
import { reais, textoNumero } from "@/lib/projetos/planilha";
import { textoTipos } from "@/lib/projetos/aditivo";
import type { DocumentoAditivo } from "@/lib/projetos/aditivo-server";

export interface AditivoPdf { bytes: Uint8Array; paginas: number; nomeArquivo: string }

const comSinal = (v: number, texto: (n: number) => string) => `${v < 0 ? "-" : v > 0 ? "+" : ""}${texto(Math.abs(v))}`;
const valor = (v: number) => semCifrao(reais(v));
const soma = (l: readonly { valor: number }[]) => Math.round(l.reduce((s, x) => s + x.valor, 0) * 100) / 100;

async function folhasDoAditivo(a: DocumentoAditivo, ajustes: AjustesFolhas) {
  const { doc, d } = await abrirPdfDaObra({
    ajustes,
    empresa: a.empresa, obra: a.obra, nome: a.aditivo.titulo, titulo: `${a.aditivo.titulo} ao contrato`, emitidoEm: a.emitidoEm,
    // Quem lê é o cliente: "Enviado ao cliente" é a situação vista do escritório
    direita: [["Situação", a.situacao === "ENVIADO" ? "Aguardando aprovação" : a.situacaoRotulo]],
    campos: [{ rotulo: "Data", valor: dataBR(a.aditivo.data) }, { rotulo: "Tipo", valor: textoTipos(a.aditivo.tipos) }],
  });
  d.titulo("Motivo");
  d.paragrafo(a.aditivo.motivo, { tamanho: 9.5, depois: 8 });
  const u = d.util;
  if (a.novos.length) {
    d.titulo("Itens novos");
    d.tabela(
      [{ titulo: "Capítulo", largura: 78 }, { titulo: "Código", largura: 46 }, { titulo: "Descrição", largura: u - 370 }, { titulo: "Unidade", largura: 48 },
        { titulo: "Quantidade", largura: 62, direita: true }, { titulo: "Valor unitário (R$)", largura: 66, direita: true }, { titulo: "Total (R$)", largura: 70, direita: true }],
      a.novos.map((l) => [l.capitulo ?? "—", l.codigo ?? "—", l.descricao, l.unidade ?? "—", textoNumero(l.quantidade), valor(l.valorUnitario), valor(l.valor)]),
      { fecho: d.totais({ total: ["Total dos itens novos", reais(soma(a.novos))] }) },
    );
  }
  if (a.alteracoes.length) {
    d.titulo("Acréscimos e supressões");
    d.tabela(
      [{ titulo: "Código", largura: 46 }, { titulo: "Descrição", largura: u - 396 }, { titulo: "Unidade", largura: 48 },
        { titulo: "Quantidade contratada", largura: 62, direita: true }, { titulo: "Diferença", largura: 54, direita: true }, { titulo: "Nova quantidade", largura: 60, direita: true },
        { titulo: "Valor unitário (R$)", largura: 62, direita: true }, { titulo: "Valor (R$)", largura: 64, direita: true }],
      a.alteracoes.map((l) => [l.codigo ?? "—", l.descricao, l.unidade ?? "—", textoNumero(l.quantidadeAnterior), comSinal(l.quantidade, textoNumero), textoNumero(l.quantidadeNova), valor(l.valorUnitario), comSinal(l.valor, valor)]),
      { fecho: d.totais({ total: ["Total das alterações", comSinal(soma(a.alteracoes), reais)] }) },
    );
  }
  const quadro = [
    ...(a.valores.contratoAntes !== null ? [{ rotulo: "Valor do contrato antes deste aditivo", valor: reais(a.valores.contratoAntes) }] : []),
    { rotulo: "Este aditivo", valor: comSinal(a.valores.aditivo, reais) },
    ...(a.valores.contratoDepois !== null ? [{ rotulo: "Valor do contrato com este aditivo", valor: reais(a.valores.contratoDepois) }] : []),
    ...(a.prazo ? [{ rotulo: "Prazo final", valor: a.prazo.anterior ? `De ${dataBR(a.prazo.anterior)} para ${dataBR(a.prazo.novo)}` : dataBR(a.prazo.novo) }] : []),
  ];
  // O valor e o prazo com a aprovação: a folha final nunca tem só a assinatura
  d.manterJunto(d.alturaCampos(quadro) + 24 + (a.aditivo.observacao ? 0 : alturaAssinatura(!!a.aprovacao, !!a.aprovacao?.assinaturaUrl)));
  d.titulo("Valor e prazo");
  d.campos(quadro);
  if (a.aditivo.observacao) d.paragrafo(a.aditivo.observacao, { tamanho: 9.5, depois: 8 });
  const ap = a.aprovacao;
  assinaturaDoCliente(d, "Aprovação do cliente",
    ap && `Aprovado por ${ap.nome ?? "—"}${ap.documento ? ` (${ap.documento})` : ""} em ${dataHoraBR(ap.em)}, ${ap.origem === "LINK" ? "pelo link eletrônico" : "no documento anexado pela empresa"}.`,
    ap ? await embutirFoto(doc, ap.assinaturaUrl) : null, ap);
  d.rodapes(d.paginas.length);
  return { d, salvar: async () => ({ bytes: await doc.save(), paginas: doc.getPageCount(), nomeArquivo: a.nomeArquivo }) };
}

export async function gerarPdfAditivo(a: DocumentoAditivo): Promise<AditivoPdf> {
  return comUltimaFolhaCheia((ajustes) => folhasDoAditivo(a, ajustes));
}
