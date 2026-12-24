/**
 * PROJETOS / OBRAS (O-5, PR A) — o RELATÓRIO GERAL DA OBRA em PDF (pdf-lib, a maquinaria de lib/pdf/desenho), em A4:
 * a empresa e a obra no alto, o resumo (avanço e prazo), as etapas com a situação, as medições e o recebido (quando a
 * obra liga a opção) e todas as OS (o número abre a versão do cliente do relatório da OS). Nunca custos nem margem.
 * Com o diário escolhido no envio, a seção "Diário de obra" no fim (lib/projetos/diario-pdf).
 */
import { C, type Desenho } from "@/lib/pdf/desenho";
import { comUltimaFolhaCheia, type AjustesFolhas } from "@/lib/pdf/folhas";
import { semCifrao } from "@/lib/pdf/timbre";
import { abrirPdfDaObra, dataBR } from "@/lib/projetos/pdf-comum";
import { reais, textoNumero } from "@/lib/projetos/planilha";
import type { RelatorioObra } from "@/lib/projetos/relatorio-server";
import { secaoDiarioPdf, type LerFotoDiario } from "@/lib/projetos/diario-pdf";
import { imagemFotoDiario } from "@/lib/projetos/diario-server";

export interface RelatorioPdf { bytes: Uint8Array; paginas: number; nomeArquivo: string }

const pct = (n: number) => `${n.toLocaleString("pt-BR", { maximumFractionDigits: 1 })}%`;

function resumo(d: Desenho, r: RelatorioObra) {
  d.titulo("Resumo");
  d.campos([
    { rotulo: "Avanço", valor: pct(r.resumo.avanco) + (r.resumo.avancoEsperado !== null && r.resumo.estadoPrazo !== "ENTREGUE_NO_PRAZO" && r.resumo.estadoPrazo !== "ENTREGUE_COM_ATRASO" ? ` (esperado pelo prazo: ${pct(r.resumo.avancoEsperado)})` : "") },
    { rotulo: "Prazo", valor: r.resumo.prazo },
    { rotulo: "Ordens de serviço", valor: r.resumo.os.total ? `${r.resumo.os.concluidas} de ${r.resumo.os.total} concluídas` : "Nenhuma" },
  ]);
}

function etapas(d: Desenho, r: RelatorioObra) {
  d.titulo("Etapas");
  if (!r.etapas.length) { d.paragrafo("A obra não tem etapas.", { tamanho: 9, cor: C.apoio, depois: 8 }); return; }
  d.tabela(
    [{ titulo: "Etapa", largura: d.util - 290 }, { titulo: "Início", largura: 66 }, { titulo: "Fim", largura: 66 }, { titulo: "Avanço", largura: 58, direita: true }, { titulo: "Situação", largura: 100 }],
    r.etapas.map((e) => [e.nome, dataBR(e.dataInicio), dataBR(e.dataFim), pct(e.avanco), e.situacaoRotulo]),
  );
}

function financeiro(d: Desenho, r: RelatorioObra) {
  const f = r.financeiro!;
  d.titulo("Medições e recebimentos");
  const totais = [{ rotulo: f.medicoes.length && Math.abs(f.medicoes.reduce((s, m) => s + m.valor, 0) - f.medido) >= 0.01 ? "Total medido, antes da entrada e da retenção" : "Total medido", valor: reais(f.medido) }, { rotulo: "Total recebido", valor: reais(f.recebido) }];
  if (f.medicoes.length) {
    d.tabela(
      [{ titulo: "Medição", largura: 90 }, { titulo: "Período", largura: d.util - 290 }, { titulo: "Valor (R$)", largura: 90, direita: true }, { titulo: "Situação", largura: 110 }],
      f.medicoes.map((m) => [m.titulo, m.periodo, semCifrao(reais(m.valor)), m.situacao]),
      { links: f.medicoes.map((m) => [m.href]), fecho: { altura: d.alturaCampos(totais) + 8, desenhar: () => { d.espaco(8); d.campos(totais); } } },
    );
  } else { d.paragrafo("Nenhuma medição no período.", { tamanho: 9, cor: C.apoio, depois: 8 }); d.campos(totais); }
}

function ordens(d: Desenho, r: RelatorioObra) {
  d.titulo("Ordens de serviço");
  if (!r.os.length) { d.paragrafo("Nenhuma ordem de serviço no período.", { tamanho: 9, cor: C.apoio, depois: 8 }); return; }
  d.tabela(
    [{ titulo: "Ordem de serviço", largura: 84 }, { titulo: "Data", largura: 66 }, { titulo: "Etapa", largura: d.util - 340 }, { titulo: "Quantidade executada", largura: 100, direita: true }, { titulo: "Situação", largura: 90 }],
    r.os.map((o) => [o.numero, dataBR(o.data), o.etapa ?? "—", o.quantidade === null ? "—" : `${textoNumero(o.quantidade)}${o.unidade ? ` ${o.unidade}` : ""}`, o.situacao]),
    { links: r.os.map((o) => [o.href]) },
  );
}

async function folhasDoRelatorio(r: RelatorioObra, op: { lerFoto?: LerFotoDiario }, ajustes: AjustesFolhas) {
  const { doc, d } = await abrirPdfDaObra({
    ajustes,
    empresa: r.empresa, obra: r.obra, nome: "Relatório", titulo: "Relatório da obra", emitidoEm: r.emitidoEm, direita: [["Período", r.periodoTexto]],
    campos: [
      ...(r.obra.responsavel ? [{ rotulo: "Responsável", valor: r.obra.responsavel }] : []),
      ...(r.obra.dataInicio && r.obra.dataFim ? [{ rotulo: "Período previsto", valor: `${dataBR(r.obra.dataInicio)} a ${dataBR(r.obra.dataFim)}` }]
        : r.obra.dataInicio ? [{ rotulo: "Início previsto", valor: dataBR(r.obra.dataInicio) }] : r.obra.dataFim ? [{ rotulo: "Fim previsto", valor: dataBR(r.obra.dataFim) }] : []),
      { rotulo: "Situação", valor: r.obra.situacao + (r.obra.dataEntrega ? ` em ${dataBR(r.obra.dataEntrega)}` : "") },
    ],
  });
  resumo(d, r);
  etapas(d, r);
  if (r.financeiro) financeiro(d, r);
  ordens(d, r);
  if (r.diario) await secaoDiarioPdf(d, 5, r.diario, op.lerFoto ?? ((id) => imagemFotoDiario(r.empresaId, id)));
  d.rodapes(d.paginas.length);
  return { d, salvar: async () => ({ bytes: await doc.save(), paginas: doc.getPageCount(), nomeArquivo: r.nomeArquivo }) };
}

export async function gerarPdfRelatorio(r: RelatorioObra, op: { lerFoto?: LerFotoDiario } = {}): Promise<RelatorioPdf> {
  return comUltimaFolhaCheia((ajustes) => folhasDoRelatorio(r, op, ajustes));
}
