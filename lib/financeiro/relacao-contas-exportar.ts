/**
 * O Exportar da Relação de contas a receber/pagar (Imprimir, CSV e XLS, como o do CA; print r03 de 13/12).
 *  - CSV e XLS: uma linha por Data › Descrição › Nome (o último nível, como a planilha precisa para somar e filtrar) e o
 *    Total geral no fim. No XLS os valores são números; no CSV, "-1500,00" (o Excel brasileiro lê como número).
 *  - Imprimir: o PDF do relatório com os três níveis abertos (a data, a descrição e o nome, recuados), o Total geral e
 *    o cabeçalho do CA (a logo, a razão social, o título, o período e os filtros; data, hora e página no rodapé).
 */
import { PDFDocument } from "pdf-lib";
import { C } from "@/lib/pdf/desenho";
import { comUltimaFolhaCheia, type AjustesFolhas } from "@/lib/pdf/folhas";
import { documentoPadrao, timbre, type EmpresaDoTimbre } from "@/lib/pdf/timbre";
import { filtrosDoRelatorio } from "@/lib/relatorios/tabela-exportar";
import { formatarData } from "@/lib/utils";
import {
  CHIPS, COLUNAS_VALOR, dataBr, LADOS, NIVEIS, ROTULO_FILTRO_PERIODO, ROTULO_LADO, rotuloMes, TITULO_CHIP, TITULO_NIVEL_DATA, TITULO_RELACAO_CONTAS, valorBr,
  type FormatoExportar, type NoRelacao, type OpcoesChips, type ParamsRelacao, type Relacao,
} from "@/lib/financeiro/relacao-contas";

export { FORMATOS_EXPORTAR, type FormatoExportar } from "@/lib/financeiro/relacao-contas";

/** "relacao-contas-2026-12-vencimento.csv" */
export const nomeDoArquivo = (formato: FormatoExportar, p: ParamsRelacao) => 
  `relacao-contas-${p.dias ? `${p.dias.de}-a-${p.dias.ate}` : p.mes}-${p.filtro}.${formato}`;

/** O filtro em texto, como o cabeçalho do CA: o período e cada chip (os chips em Todos não aparecem, menos o dos lados) */
export function textoDoFiltro(p: ParamsRelacao, opcoes?: OpcoesChips): string[] {
  const todos = LADOS.every((l) => p.lados.includes(l));
  return [
    `Filtrar período por: ${ROTULO_FILTRO_PERIODO[p.filtro]}`,
    `Período: ${p.dias ? `${dataBr(p.dias.de)} a ${dataBr(p.dias.ate)}` : rotuloMes(p.mes)}`,
    `A pagar ou a receber: ${todos ? "Todos" : p.lados.map((l) => ROTULO_LADO[l]).join(", ")}`,
    ...CHIPS.filter((c) => p[c]?.length).map((c) => {
      const nomes = (opcoes?.[c] ?? []).filter((o) => p[c]!.includes(o.valor)).map((o) => o.rotulo);
      return `${TITULO_CHIP[c]}: ${nomes.length ? nomes.join(", ") : "Nenhum"}`;
    }),
    // A engrenagem de cada nível: a ordem invertida e os valores tirados (até três pelo nome)
    ...NIVEIS.flatMap((i) => {
      const fora = (p.ocultos?.[i] ?? []).map((v) => (i === 0 ? dataBr(v) : v));
      const partes = [
        ...(p.ordem?.[i] === "za" ? ["de Z a A"] : []),
        ...(fora.length ? [`sem ${fora.slice(0, 3).join(", ")}${fora.length > 3 ? ` e mais ${fora.length - 3}` : ""}`] : []),
      ];
      return partes.length ? [`${titulosNiveis(p)[i]}: ${partes.join("; ")}`] : [];
    }),
  ];
}

/** Os títulos dos três níveis (o primeiro muda com o "Filtrar período por") */
const titulosNiveis = (p: ParamsRelacao) => [TITULO_NIVEL_DATA[p.filtro], "Descrição da parcela", "Nome do cliente ou fornecedor"];

/* ───────── CSV e XLS ───────── */

export const titulosPlanilha = (p: ParamsRelacao) =>
  [TITULO_NIVEL_DATA[p.filtro], "Descrição da parcela", "Nome do cliente ou fornecedor", ...COLUNAS_VALOR.map((c) => c.titulo)];

/** As linhas da planilha: o último nível de cada ramo e o Total geral; os valores em reais (número) */
export function linhasPlanilha(r: Relacao): (string | number)[][] {
  const reais = (c: number) => c / 100;
  const out: (string | number)[][] = [];
  for (const d of r.linhas) for (const g of d.filhos) for (const n of g.filhos) {
    out.push([d.rotulo, g.rotulo, n.rotulo, ...COLUNAS_VALOR.map((c) => reais(n.valores[c.chave]))]);
  }
  out.push(["Total geral", "", "", ...COLUNAS_VALOR.map((c) => reais(r.total[c.chave]))]);
  return out;
}

/** O formato de cada coluna da planilha: as três de texto e os valores em reais (1.234,56) */
export const FORMATOS_PLANILHA = ["data" as const, undefined, undefined, ...COLUNAS_VALOR.map(() => "valor" as const)];

/** O número como o CSV brasileiro escreve: "-1500,00" (sem milhar; o Excel lê como número) */
export const numeroCsv = (v: number) => v.toFixed(2).replace(".", ",");

/* ───────── Imprimir (PDF) ───────── */

const LARG_VALOR = 84;
const RECUO_NIVEL = 12;

/** "10/12/2026 às 14:30", no relógio de Brasília (o "Gerado em" do cabeçalho do PDF) */
export const geradoEmBR = (agora: Date) => formatarData(agora, "dd/MM/yyyy 'às' HH:mm");

export interface ModeloImpressao { relacao: Relacao; params: ParamsRelacao; empresa: EmpresaDoTimbre; geradoEm: string }

/** As linhas do PDF: cada nível com a soma dele, recuado (0 a data, 1 a descrição, 2 o nome) */
export function linhasImpressao(r: Relacao): { nivel: number; rotulo: string; no: NoRelacao }[] {
  const out: { nivel: number; rotulo: string; no: NoRelacao }[] = [];
  const andar = (nos: NoRelacao[], nivel: number) => { for (const n of nos) { out.push({ nivel, rotulo: n.rotulo, no: n }); andar(n.filhos, nivel + 1); } };
  andar(r.linhas, 0);
  return out;
}

async function folhasDaRelacao(m: ModeloImpressao, ajustes: AjustesFolhas) {
  const pdf = await PDFDocument.create();
  pdf.setTitle(TITULO_RELACAO_CONTAS);
  pdf.setCreator("Frivo");
  const doc = await documentoPadrao(pdf, m.empresa, TITULO_RELACAO_CONTAS, m.geradoEm, ajustes), { d } = doc;
  d.novaPagina(true);
  timbre(doc, TITULO_RELACAO_CONTAS);
  filtrosDoRelatorio(d, textoDoFiltro(m.params, m.relacao.opcoes));

  const linhas = linhasImpressao(m.relacao);
  if (!linhas.length) d.paragrafo("Nenhuma conta neste período.", { tamanho: 9, cor: C.apoio });
  else {
    const valores = (v: NoRelacao["valores"]) => COLUNAS_VALOR.map((c) => valorBr(v[c.chave]));
    const total = linhas.length;
    d.tabela(
      [
        { titulo: `${TITULO_NIVEL_DATA[m.params.filtro]}, descrição e cliente ou fornecedor`, largura: d.util - LARG_VALOR * COLUNAS_VALOR.length },
        ...COLUNAS_VALOR.map((c) => ({ titulo: `${c.titulo} (R$)`, largura: LARG_VALOR, direita: true })),
      ],
      [...linhas.map((l) => [l.rotulo, ...valores(l.no.valores)]), ["Total geral", ...valores(m.relacao.total)]],
      {
        folga: 5,
        estilo: (i) => {
          const nivel = linhas[i]?.nivel ?? 0, v = linhas[i]?.no.valores ?? m.relacao.total;
          return {
            recuo: nivel * RECUO_NIVEL, negrito: nivel === 0, fundo: i === total || nivel === 0 ? C.acentoClaro : C.branco,
            tinta: (c) => (COLUNAS_VALOR[c - 1]?.chave === "vencido" && v.vencido !== 0 ? C.atrasado : undefined),
          };
        },
        // A data com a primeira descrição, a descrição com o primeiro nome, e o total com a última linha
        junto: (i) => i === total - 1 || (linhas[i + 1]?.nivel ?? 0) > (linhas[i]?.nivel ?? 0),
      },
    );
  }
  d.rodapes(d.paginas.length);
  return { d, salvar: async () => ({ pdf: await pdf.save(), folhas: d.paginas.length }) };
}

export async function desenharRelacaoContas(m: ModeloImpressao): Promise<{ pdf: Uint8Array; folhas: number }> {
  return comUltimaFolhaCheia((ajustes) => folhasDaRelacao(m, ajustes));
}
