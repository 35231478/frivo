/**
 * PROJETOS / OBRAS (O-5, PR C) — o TERMO DE ENTREGA da obra em PDF (pdf-lib, a maquinaria de lib/pdf/desenho), em A4:
 * a empresa, a obra e o cliente no alto, a data da entrega, os equipamentos entregues (com a garantia e o start-up), o
 * teste de pressão e vácuo, as pendências justificadas, a garantia da obra e o bloco de assinatura (assinado: o nome, o documento, a data e a imagem
 * da assinatura). Gerado na hora, sempre com o estado guardado do termo. NUNCA custos nem valores.
 */
import { embutirFoto } from "@/lib/pdf/imagem";
import type { Desenho } from "@/lib/pdf/desenho";
import type { TermoEntrega } from "@/lib/projetos/entrega-server";
import { LABEL_MEDIDA_TESTE, medidasPresentes } from "@/lib/projetos/teste-pressao";
import { comUltimaFolhaCheia, type AjustesFolhas } from "@/lib/pdf/folhas";
import { abrirPdfDaObra, alturaAssinatura, assinaturaDoCliente, dataBR, dataHoraBR } from "@/lib/projetos/pdf-comum";

export interface TermoPdf { bytes: Uint8Array; paginas: number; nomeArquivo: string }

function equipamentos(d: Desenho, t: TermoEntrega) {
  d.titulo("Equipamentos entregues");
  const u = d.util;
  d.tabela(
    [
      { titulo: "Equipamento", largura: u - 432 }, { titulo: "Marca e modelo", largura: 70 }, { titulo: "Capacidade", largura: 62 },
      { titulo: "Nº de série", largura: 70 }, { titulo: "TAG", largura: 48 }, { titulo: "Ambiente", largura: 56 }, { titulo: "Garantia até", largura: 62 },
      { titulo: "Start-up", largura: 64 },
    ],
    t.equipamentos.map((e) => [e.nome, e.fabricante || "—", e.capacidade ?? "—", e.numeroSerie ?? "—", e.tag ?? "—", e.ambiente ?? "—", dataBR(e.garantiaAte), e.startup]),
  );
}

/** D-62: só os equipamentos com teste, e só as medidas que alguém respondeu */
function testes(d: Desenho, t: TermoEntrega) {
  const medidas = medidasPresentes(t.testes), u = d.util, larguraMedida = medidas.length > 2 ? 78 : 100;
  d.titulo("Teste de pressão e vácuo");
  d.tabela(
    [{ titulo: "Equipamento", largura: u - 122 - larguraMedida * medidas.length }, { titulo: "TAG", largura: 58 }, ...medidas.map((m) => ({ titulo: LABEL_MEDIDA_TESTE[m], largura: larguraMedida })), { titulo: "Data", largura: 64 }],
    t.testes.map((x) => [x.nome, x.tag ?? "—", ...medidas.map((m) => x.medidas[m] ?? "—"), dataBR(x.dia)]),
  );
}

function pendencias(d: Desenho, t: TermoEntrega) {
  d.titulo("Pendências justificadas");
  d.tabela([{ titulo: "Pendência", largura: d.util / 2 }, { titulo: "Justificativa", largura: d.util / 2 }], t.pendenciasJustificadas.map((p) => [p.descricao, p.justificativa]));
}

function garantia(d: Desenho, t: TermoEntrega) {
  d.titulo("Garantia da obra");
  if (!t.garantia) { d.paragrafo(t.equipamentos.length ? "Sem garantia da obra. Valem as garantias dos fabricantes informadas na tabela dos equipamentos." : "Sem garantia da obra.", { tamanho: 9.5, depois: 8 }); return; }
  const m = t.garantia.meses;
  d.paragrafo(`${m} ${m === 1 ? "mês" : "meses"} contados da entrega, até ${dataBR(t.garantia.ate)}${t.garantia.prevista ? " (se assinado hoje)" : ""}.${t.equipamentos.length ? " Os equipamentos com garantia do fabricante seguem a data informada na tabela." : ""}`, { tamanho: 9.5, depois: 8 });
}

async function folhasDoTermo(t: TermoEntrega, ajustes: AjustesFolhas) {
  const { doc, d } = await abrirPdfDaObra({
    ajustes,
    empresa: t.empresa, obra: t.obra, nome: "Termo de entrega", emitidoEm: t.emitidoEm, direita: [["Situação", t.situacao === "ASSINADO" ? "Assinado" : "Para assinatura"]],
    campos: [{ rotulo: "Data da entrega", valor: t.obra.dataEntrega ? dataBR(t.obra.dataEntrega) : "Na assinatura deste termo" }],
  });
  d.paragrafo(t.equipamentos.length
    ? "Declaramos entregues a obra e os equipamentos relacionados abaixo, instalados e em funcionamento, nas condições descritas neste termo."
    : "Declaramos entregue a obra identificada acima, nas condições descritas neste termo.", { tamanho: 9.5, depois: 8 });
  if (t.equipamentos.length) equipamentos(d, t);
  if (t.testes.length) testes(d, t);
  if (t.pendenciasJustificadas.length) pendencias(d, t);
  // A garantia vai com a assinatura: a folha final nunca tem só a assinatura
  d.manterJunto(70 + alturaAssinatura(!!t.assinatura, !!t.assinatura?.assinaturaUrl));
  garantia(d, t);
  const a = t.assinatura;
  assinaturaDoCliente(d, "Assinatura do cliente",
    a && `Assinado por ${a.nome ?? "—"}${a.documento ? ` (${a.documento})` : ""} em ${a.assinadoEm ? dataHoraBR(a.assinadoEm) : "—"}, ${a.origem === "LINK" ? "pelo link eletrônico" : "no documento anexado pela empresa"}.`,
    a ? await embutirFoto(doc, a.assinaturaUrl) : null, a);
  d.rodapes(d.paginas.length);
  return { d, salvar: async () => ({ bytes: await doc.save(), paginas: doc.getPageCount(), nomeArquivo: t.nomeArquivo }) };
}

export async function gerarPdfTermo(t: TermoEntrega): Promise<TermoPdf> {
  return comUltimaFolhaCheia((ajustes) => folhasDoTermo(t, ajustes));
}
