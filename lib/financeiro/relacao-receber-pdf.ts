/**
 * O DESENHO da Relação de contas a receber (PR 8) e da de contas a pagar (P8 do pagar), com a maquinaria comum dos PDF do Frivo (lib/pdf/desenho: folha,
 * cabeçalho corrido, rodapé "Página N de M", cores dos tokens). A4 deitado: as oito colunas não cabem em pé.
 * O que vai em cada folha vem pronto de paginarRelacao (lib/financeiro/relacao-receber); aqui só se desenha.
 */
import { PDFDocument, StandardFonts, type PDFFont, type RGB } from "pdf-lib";
import { A4, C, Desenho, MARGEM, RODAPE, TOPO_CONTEUDO } from "@/lib/pdf/desenho";
import {
  ALTURA_RELACAO, NENHUMA_CONTA, cortarTexto, paginarRelacao, paraWinAnsi, reaisDeCentavos, rotuloQuantidade,
  type ItemRelacao, type LinhaRelacao, type ModeloRelacao, type SomaRelacao,
} from "@/lib/financeiro/relacao-receber";
import { embutirLogo } from "@/lib/pmoc-documento-pdf";

/** A logo no cabeçalho: no máximo esta largura (pt), com a altura do bloco do título */
const LOGO_MAX_LARG = 110;

const RECUO = 5;
const TAM = 7.5;
const TAM_CAB = 6.8;
const TAM_FILTRO = 8.5;
const ENTRELINHA_FILTRO = 12;

type Coluna = { id: keyof LinhaRelacao; titulo: string; largura: number; direita?: boolean };
/** A largura útil da folha deitada */
const UTIL = A4[1] - 2 * MARGEM;
const FIXAS: Coluna[] = [
  { id: "numero", titulo: "Número", largura: 88 },
  { id: "cliente", titulo: "Cliente", largura: 124 },
  { id: "descricao", titulo: "Descrição", largura: 0 },
  { id: "categoria", titulo: "Categoria", largura: 92 },
  { id: "situacao", titulo: "Situação", largura: 96 },
  { id: "valor", titulo: "Valor (R$)", largura: 66, direita: true },
  { id: "recebido", titulo: "Recebido (R$)", largura: 70, direita: true },
  { id: "emAberto", titulo: "Em aberto (R$)", largura: 72, direita: true },
];
/** A Descrição fica com o que sobra */
export const COLUNAS_RELACAO: Coluna[] = FIXAS.map((c) => (c.id === "descricao" ? { ...c, largura: UTIL - FIXAS.reduce((s, x) => s + x.largura, 0) } : c));

/** As colunas do modelo: os títulos da pessoa e do quitado vêm dele quando tem (o pagar) */
export function colunasDaRelacao(m: Pick<ModeloRelacao, "colunas">): Coluna[] {
  if (!m.colunas) return COLUNAS_RELACAO;
  const { pessoa, quitado } = m.colunas;
  return COLUNAS_RELACAO.map((c) => (c.id === "cliente" ? { ...c, titulo: pessoa } : c.id === "recebido" ? { ...c, titulo: `${quitado} (R$)` } : c));
}

/** Onde acaba o espaço de conteúdo da folha deitada (acima do rodapé) */
const FIM = A4[0] - MARGEM - RODAPE;
/** Título e "empresa · gerado em" na 1ª folha, antes das linhas do filtro */
const TITULO_ALTURA = 22 + 14;

/**
 * A altura livre para a tabela (sem o cabeçalho dela) na 1ª folha, com `linhasFiltro` linhas de filtro, e nas outras.
 * A paginação e o desenho usam a mesma conta.
 */
export function capacidadesRelacao(linhasFiltro: number) {
  const topoTabela = TOPO_CONTEUDO + TITULO_ALTURA + linhasFiltro * ENTRELINHA_FILTRO + 8;
  return { primeira: FIM - topoTabela - ALTURA_RELACAO.cabecalhoTabela, demais: FIM - TOPO_CONTEUDO - ALTURA_RELACAO.cabecalhoTabela };
}

/** O PDF da relação. Devolve os bytes e o número de folhas */
export async function desenharRelacao(m: ModeloRelacao): Promise<{ pdf: Uint8Array; folhas: number }> {
  const doc = await PDFDocument.create();
  doc.setTitle(paraWinAnsi(m.titulo));
  doc.setCreator("Frivo");
  const normal = await doc.embedFont(StandardFonts.Helvetica);
  const negrito = await doc.embedFont(StandardFonts.HelveticaBold);
  const empresa = paraWinAnsi(m.empresa) || "Empresa";
  const d = new Desenho(doc, normal, negrito, { empresa, titulo: paraWinAnsi(m.titulo), geradoEm: paraWinAnsi(m.geradoEm) });
  // A Relação de contas a pagar troca os títulos da pessoa e do quitado (Fornecedor, Pago)
  const COLUNAS = colunasDaRelacao(m);

  const texto = (t: string, x: number, y: number, op: { fonte?: PDFFont; tamanho?: number; cor?: RGB; largura: number; direita?: boolean }) => {
    const fonte = op.fonte ?? normal, tamanho = op.tamanho ?? TAM;
    const t2 = cortarTexto(paraWinAnsi(t), op.largura, (s) => fonte.widthOfTextAtSize(s, tamanho));
    if (!t2) return;
    const dx = op.direita ? op.largura - fonte.widthOfTextAtSize(t2, tamanho) : 0;
    d.escrever(t2, x + dx, y, { fonte, tamanho, cor: op.cor });
  };

  // O filtro: uma frase, quebrada na largura da folha
  const filtro = d.linhas(paraWinAnsi(`Filtro: ${m.filtro.join(" · ")}`), UTIL, TAM_FILTRO);
  const folhas = paginarRelacao(m, capacidadesRelacao(filtro.length));

  const cabecalhoTabela = () => {
    d.caixa(MARGEM, d.y, UTIL, ALTURA_RELACAO.cabecalhoTabela, C.fundo, C.borda);
    let x = MARGEM;
    for (const c of COLUNAS) {
      texto(c.titulo.toUpperCase(), x + RECUO, d.y + 5.5, { fonte: negrito, tamanho: TAM_CAB, cor: C.apoio, largura: c.largura - 2 * RECUO, direita: c.direita });
      x += c.largura;
    }
    d.y += ALTURA_RELACAO.cabecalhoTabela;
  };
  /** As três colunas de dinheiro de uma soma (subtotal, total) */
  const somas = (s: SomaRelacao, y: number, tamanho: number) => {
    let x = MARGEM;
    for (const c of COLUNAS) {
      const v = c.id === "valor" ? s.valor : c.id === "recebido" ? s.recebido : c.id === "emAberto" ? s.emAberto : null;
      if (v !== null) texto(reaisDeCentavos(v), x + RECUO, y, { fonte: negrito, tamanho, largura: c.largura - 2 * RECUO, direita: true });
      x += c.largura;
    }
  };
  /** Até onde vai o texto que fica à esquerda das colunas de dinheiro */
  const larguraAntesDoDinheiro = COLUNAS.filter((c) => !c.direita).reduce((s, c) => s + c.largura, 0) - 2 * RECUO;

  const desenhar = (item: ItemRelacao) => {
    const h = ALTURA_RELACAO[item.tipo];
    switch (item.tipo) {
      case "grupo": {
        d.caixa(MARGEM, d.y, UTIL, h, C.acentoClaro);
        texto(`${item.grupo.rotulo}${item.continuacao ? " (continuação)" : ""}`, MARGEM + RECUO, d.y + 6, { fonte: negrito, tamanho: 8.5, largura: UTIL / 2 });
        const qtd = rotuloQuantidade(item.grupo.subtotal.quantidade);
        texto(qtd, MARGEM + UTIL / 2, d.y + 6.5, { tamanho: TAM, cor: C.apoio, largura: UTIL / 2 - RECUO, direita: true });
        break;
      }
      case "conta": {
        let x = MARGEM;
        for (const c of COLUNAS) {
          const v = item.linha[c.id];
          const t = c.direita ? (v === null ? "—" : reaisDeCentavos(v as number)) : String(v ?? "");
          texto(t, x + RECUO, d.y + 3.5, { largura: c.largura - 2 * RECUO, direita: c.direita });
          x += c.largura;
        }
        d.reta(MARGEM, d.y + h, MARGEM + UTIL, d.y + h, C.linha);
        break;
      }
      case "subtotal": {
        texto(`Subtotal: ${rotuloQuantidade(item.grupo.subtotal.quantidade)}`, MARGEM + RECUO, d.y + 4.5, { fonte: negrito, largura: larguraAntesDoDinheiro });
        somas(item.grupo.subtotal, d.y + 4.5, TAM);
        d.reta(MARGEM, d.y + h - 1, MARGEM + UTIL, d.y + h - 1, C.borda);
        break;
      }
      case "total": {
        d.caixa(MARGEM, d.y + 3, UTIL, h - 3, C.fundo, C.borda);
        texto(`Total geral: ${rotuloQuantidade(m.total.quantidade)}`, MARGEM + RECUO, d.y + 9, { fonte: negrito, tamanho: 8.5, largura: larguraAntesDoDinheiro });
        somas(m.total, d.y + 9, 8.5);
        break;
      }
      case "aviso":
        texto(item.texto, MARGEM, d.y + 3, { cor: C.apoio, largura: UTIL });
        break;
      case "vazio":
        texto(NENHUMA_CONTA, MARGEM, d.y + 14, { tamanho: 10, cor: C.apoio, largura: UTIL });
        break;
    }
    d.y += h;
  };

  // O cabeçalho do Conta Azul: a logo, a razão social, o título, o período e os filtros. A logo fica à esquerda do
  // título, na altura do bloco do título (não muda a conta de quantas linhas cabem na 1ª folha)
  const logo = await embutirLogo(doc, m.logo ?? null);
  const LOGO_ALT = TITULO_ALTURA - 6;
  const logoLarg = logo ? Math.min(LOGO_MAX_LARG, (logo.width / logo.height) * LOGO_ALT) : 0;
  const xTitulo = MARGEM + (logo ? logoLarg + 10 : 0);

  folhas.forEach((itens, i) => {
    d.novaPagina(true);
    if (i === 0) {
      if (logo) {
        const alt = (logoLarg / logo.width) * logo.height;
        d.pagina.drawImage(logo, { x: MARGEM, y: d.altura - d.y - alt, width: logoLarg, height: alt });
      }
      d.escrever(paraWinAnsi(m.titulo), xTitulo, d.y, { tamanho: 15, fonte: negrito });
      d.y += 22;
      texto(`${empresa} · Gerado em ${m.geradoEm}`, xTitulo, d.y, { tamanho: 8.5, cor: C.apoio, largura: UTIL - (xTitulo - MARGEM) });
      d.y += 14;
      for (const linha of filtro) { d.escrever(linha, MARGEM, d.y, { tamanho: TAM_FILTRO }); d.y += ENTRELINHA_FILTRO; }
      d.y += 8;
    }
    // A lista vazia não tem tabela: só o aviso
    if (itens.some((x) => x.tipo === "conta" || x.tipo === "grupo" || x.tipo === "subtotal" || x.tipo === "total")) cabecalhoTabela();
    itens.forEach(desenhar);
  });
  d.rodapes(d.paginas.length);
  return { pdf: await doc.save(), folhas: d.paginas.length };
}
