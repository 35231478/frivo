/**
 * PMOC — Etapa 3: desenha o DOCUMENTO do plano em PDF, no servidor (pdf-lib: JavaScript puro, sem
 * navegador nem binário nativo — cabe numa função da Vercel).
 *
 * Tamanho: o texto usa as fontes padrão do PDF (Helvetica), que não são embutidas — o documento
 * sem anexo fica em dezenas de KB. A logo só entra se for PNG ou JPG pequena. A ART é anexada ao
 * fim (as páginas do PDF dela, ou a imagem numa página); se o total passar do limite de resposta da
 * hospedagem, o documento sai sem o arquivo e diz que a ART segue em arquivo separado.
 */
import { PDFDocument, StandardFonts, type PDFFont, type PDFImage, type RGB } from "pdf-lib";
import { acento, status } from "@/lib/ui/tokens";
import { identificarTipo } from "@/lib/anexos";
import { agruparPendencias, rotuloMes, type ModeloDocumento } from "@/lib/pmoc-documento";
import type { SituacaoExecucao } from "@/lib/pmoc-cumprimento";
import { nomeComPmoc } from "@/lib/pmoc-cronograma";
// A folha, o cabeçalho corrido, a seção, o parágrafo, a tabela e o rodapé moram em lib/pdf: esta
// maquinaria nasceu aqui e saiu quando a Ficha de Admissão passou a precisar da mesma coisa.
import { A4, C, Desenho, MARGEM, cor } from "@/lib/pdf/desenho";
import { registroCompletoRt } from "@/lib/rt/registro";

/** Tamanho máximo do PDF entregue: a resposta de uma função da Vercel vai até 4,5 MB */
export const TAMANHO_MAX_DOCUMENTO = 4_000_000;
/** Lado maior da logo no PDF, em pixels: o dobro do que o timbre ocupa a 300 dpi */
const LADO_MAX_LOGO = 900;
/** Até este peso a logo entra como veio; acima, é reduzida */
const TAMANHO_LOGO_DIRETO = 200_000;
/** Meses por tabela do cronograma (uma folha em paisagem) */
export const MESES_POR_TABELA = 12;

export interface ArquivoArt { nome: string | null; bytes: Uint8Array }
export interface DocumentoPdf {
  bytes: Uint8Array;
  paginas: number;
  /** Como a ART entrou: as páginas do PDF dela, a imagem numa página, ou não entrou */
  art: "PDF" | "IMAGEM" | null;
  /** Por que o arquivo da ART não entrou (quando havia arquivo) */
  artFora: "GRANDE" | "ILEGIVEL" | null;
  nomeArquivo: string;
}

/** O desenho da assinatura do cliente (PNG), já embutido no documento */
type ComAssinatura = Desenho & { assinaturaCliente?: PDFImage | null };

/** Fundo e letra de cada serviço na tabela do cronograma (repete depois do 5º) */
const TONS: { fundo: RGB; letra: RGB }[] = [
  { fundo: C.acentoClaro, letra: cor(acento.hover) },
  { fundo: cor(status.atencao.claro), letra: cor(status.atencao.texto) },
  { fundo: C.okClaro, letra: C.ok },
  { fundo: C.previstoClaro, letra: C.previsto },
  { fundo: C.atrasadoClaro, letra: C.atrasado },
];


/**
 * A logo da empresa. O cadastro aceita até 2 MB e WEBP: a grande é reduzida e a WEBP vira PNG, em vez de sumir do
 * documento sem ninguém saber. Ilegível: o documento sai com o nome da empresa.
 */
export async function embutirLogo(doc: PDFDocument, logo: string | null): Promise<PDFImage | null> {
  const m = logo ? /^data:[^;,]*(?:;[^;,]*)*;base64,([\s\S]+)$/.exec(logo) : null;
  if (!m) return null;
  try {
    const bytes = new Uint8Array(Buffer.from(m[1], "base64"));
    const tipo = identificarTipo(bytes);
    if (tipo !== "image/png" && tipo !== "image/jpeg" && tipo !== "image/webp") return null;
    if (tipo === "image/webp" || bytes.length > TAMANHO_LOGO_DIRETO) {
      const sharp = (await import("sharp")).default;
      const menor = sharp(bytes, { failOn: "none" }).rotate().resize({ width: LADO_MAX_LOGO, height: LADO_MAX_LOGO, fit: "inside", withoutEnlargement: true });
      // JPG continua JPG (foto em PNG pesa muito mais); PNG e WEBP ficam em PNG, por causa da transparência
      return tipo === "image/jpeg" ? await doc.embedJpg(await menor.jpeg({ quality: 88 }).toBuffer()) : await doc.embedPng(await menor.png().toBuffer());
    }
    if (tipo === "image/png") return await doc.embedPng(bytes);
    if (tipo === "image/jpeg") return await doc.embedJpg(bytes);
  } catch { /* logo ilegível: o documento sai com o nome da empresa */ }
  return null;
}

function capa(d: Desenho, m: ModeloDocumento, logo: PDFImage | null) {
  d.novaPagina();
  // DOC-09: o timbre dos outros documentos (logo e empresa à esquerda; à direita o documento e "Emitido em"; o filete na
  // cor da casa e o título no centro, em caixa alta), no lugar da faixa colorida cheia. Cobre o cabeçalho corrido.
  d.caixa(0, 0, d.largura, 44, C.branco);
  const topo = 34, direita = 130;
  let x = MARGEM, alturaTimbre = 0;
  if (logo) {
    const escala = Math.min(110 / logo.width, 56 / logo.height);
    const w = logo.width * escala, h = logo.height * escala;
    d.pagina.drawImage(logo, { x: MARGEM, y: d.altura - topo - h, width: w, height: h });
    x = MARGEM + w + 14;
    alturaTimbre = h;
  }
  const largura = d.largura - x - MARGEM - direita;
  d.escrever(d.caber(m.empresa.nome, largura, 13, d.negrito), x, topo, { tamanho: 13, fonte: d.negrito });
  // O endereço completo pode passar de uma linha: quebra em vez de terminar em reticências
  const linhas = m.empresa.linhas.slice(0, 3).flatMap((l) => d.linhas(l, largura, 8));
  linhas.forEach((l, i) => d.escrever(l, x, topo + 19 + i * 11, { tamanho: 8, cor: C.apoio }));
  alturaTimbre = Math.max(alturaTimbre, 19 + linhas.length * 11);
  const aDireita = (texto: string, y: number, tamanho: number, op: { fonte?: PDFFont; cor?: RGB } = {}) =>
    d.escrever(texto, d.largura - MARGEM - (op.fonte ?? d.normal).widthOfTextAtSize(d.limpo(texto), tamanho), y, { tamanho, ...op });
  aDireita("DOCUMENTO", topo, 7.5, { cor: C.apoio });
  aDireita("PMOC", topo + 11, 18, { fonte: d.negrito, cor: C.acento });
  aDireita(`Emitido em ${d.m.geradoEm}`, topo + 34, 8, { cor: C.apoio });
  const filete = topo + Math.max(alturaTimbre, 46) + 12;
  d.reta(MARGEM, filete, d.largura - MARGEM, filete, C.acento, 1.5);
  const titulo = "PLANO DE MANUTENÇÃO, OPERAÇÃO E CONTROLE";
  d.escrever(titulo, (d.largura - d.negrito.widthOfTextAtSize(d.limpo(titulo), 12)) / 2, filete + 18, { tamanho: 12, fonte: d.negrito });

  d.y = filete + 56;
  d.paragrafo(m.nome, { tamanho: 20, fonte: d.negrito, entrelinha: 26, depois: 6 });
  // Situação: pílula com a cor do status
  const tom = m.status === "VIGENTE" ? { f: C.okClaro, l: C.ok } : m.status === "EXPIRADO" ? { f: C.atrasadoClaro, l: C.atrasado } : { f: C.previstoClaro, l: C.previsto };
  const rotulo = d.limpo(`${m.statusRotulo} · ${m.vigencia}`);
  d.caixa(MARGEM, d.y, d.negrito.widthOfTextAtSize(rotulo, 9.5) + 18, 20, tom.f);
  d.escrever(rotulo, MARGEM + 9, d.y + 5.5, { tamanho: 9.5, fonte: d.negrito, cor: tom.l });
  d.y += 44;

  for (const grupo of m.identificacao) {
    d.escrever(grupo.grupo.toUpperCase(), MARGEM, d.y, { tamanho: 7.5, fonte: d.negrito, cor: C.acento });
    d.y += 13;
    for (const campo of grupo.campos) {
      const linhas = d.linhas(campo.valor, d.util - 150, 10.5);
      d.escrever(campo.rotulo, MARGEM, d.y + 1, { tamanho: 9, cor: C.apoio });
      linhas.forEach((l, i) => d.escrever(l, MARGEM + 150, d.y + i * 14, { tamanho: 10.5 }));
      d.y += linhas.length * 14 + 5;
      d.reta(MARGEM, d.y - 2, d.largura - MARGEM, d.y - 2, C.linha);
      d.y += 3;
    }
    d.y += 12;
  }
}

function cronograma(d: Desenho, m: ModeloDocumento, numero: number) {
  d.novaPagina(true);
  d.secao(numero, "Cronograma de manutenção");
  if (!m.itens.length) {
    d.paragrafo("Este plano ainda não tem cronograma cadastrado.", { cor: C.apoio });
    return;
  }
  // DOC-80: o número, sem a frase que explica a tabela
  d.paragrafo(`${m.totalExecucoes} execuções previstas na vigência do plano.`, { tamanho: 9, cor: C.apoio, depois: 6 });
  d.tabela(
    [{ titulo: "Cód.", largura: 46, negrito: true }, { titulo: "Serviço", largura: 170 }, { titulo: "Aplica-se a", largura: 176 }, { titulo: "Equip.", largura: 48, direita: true },
      { titulo: "Periodicidade", largura: 90 }, { titulo: "Dia", largura: 34, direita: true }, { titulo: "Fim de semana", largura: 134 }, { titulo: "Início", largura: 59.9 }],
    m.itens.map((i) => [i.codigo, i.servico, i.aplicaSe, String(i.equipamentos), i.frequencia, String(i.dia), i.fimSemana, i.inicio]),
  );
  if (!m.meses.length) {
    d.paragrafo("Nenhuma execução prevista dentro da vigência do plano com este cronograma.", { cor: C.apoio });
    return;
  }

  const tomDe = new Map(m.servicos.map((s, i) => [s.codigo, TONS[i % TONS.length]]));
  const colEquip = 186, altura = 24;
  for (let inicio = 0; inicio < m.meses.length; inicio += MESES_POR_TABELA) {
    const meses = m.meses.slice(inicio, inicio + MESES_POR_TABELA);
    const colMes = (d.util - colEquip) / MESES_POR_TABELA;
    const cabecalho = () => {
      d.caixa(MARGEM, d.y, d.util, 18, C.fundo, C.borda);
      d.escrever("EQUIPAMENTO", MARGEM + 5, d.y + 5.5, { tamanho: 7, fonte: d.negrito, cor: C.apoio });
      meses.forEach((mes, i) => {
        const t = rotuloMes(mes).toUpperCase();
        d.escrever(t, MARGEM + colEquip + i * colMes + (colMes - d.negrito.widthOfTextAtSize(t, 7)) / 2, d.y + 5.5, { tamanho: 7, fonte: d.negrito, cor: C.apoio });
      });
      d.y += 18;
    };
    // Não começa uma tabela no pé da folha: cabeçalho + 3 linhas, no mínimo
    d.garantir(18 + altura * Math.min(3, m.cronograma.length) + 20);
    if (m.meses.length > MESES_POR_TABELA) {
      d.escrever(`${rotuloMes(meses[0])} a ${rotuloMes(meses[meses.length - 1])}`, MARGEM, d.y, { tamanho: 9, fonte: d.negrito });
      d.y += 15;
    }
    cabecalho();
    d.aoQuebrar = cabecalho;
    for (const linha of m.cronograma) {
      d.garantir(altura);
      d.escrever(d.caber(linha.tag === "—" ? linha.descricao : `${linha.tag} · ${linha.descricao}`, colEquip - 10, 8, d.negrito), MARGEM + 5, d.y + 4, { tamanho: 8, fonte: d.negrito });
      d.escrever(d.caber(linha.local, colEquip - 10, 6.5), MARGEM + 5, d.y + 14, { tamanho: 6.5, cor: C.apoio });
      linha.celulas.slice(inicio, inicio + MESES_POR_TABELA).forEach((c, i) => {
        if (!c) return;
        const x = MARGEM + colEquip + i * colMes, tom = tomDe.get(c.codigo) ?? TONS[0];
        d.caixa(x + 1.5, d.y + 2, colMes - 3, altura - 4, tom.fundo);
        d.escrever(c.codigo, x + (colMes - d.negrito.widthOfTextAtSize(c.codigo, 7.5)) / 2, d.y + 4.5, { tamanho: 7.5, fonte: d.negrito, cor: tom.letra });
        d.escrever(c.data, x + (colMes - d.normal.widthOfTextAtSize(c.data, 7)) / 2, d.y + 13.5, { tamanho: 7, cor: C.texto });
      });
      d.y += altura;
      d.reta(MARGEM, d.y, MARGEM + d.util, d.y, C.linha);
    }
    d.aoQuebrar = null;
    d.y += 12;
  }

  // Legenda e observações
  d.garantir(16 + m.observacoes.length * 12);
  let x = MARGEM;
  for (const s of m.servicos) {
    const tom = tomDe.get(s.codigo) ?? TONS[0];
    const rotulo = d.limpo(s.nome);
    const w = d.negrito.widthOfTextAtSize(s.codigo, 7.5) + 10;
    if (x + w + d.normal.widthOfTextAtSize(rotulo, 8) + 22 > d.largura - MARGEM) { x = MARGEM; d.y += 16; d.garantir(16); }
    d.caixa(x, d.y, w, 13, tom.fundo);
    d.escrever(s.codigo, x + 5, d.y + 3, { tamanho: 7.5, fonte: d.negrito, cor: tom.letra });
    d.escrever(rotulo, x + w + 5, d.y + 2.5, { tamanho: 8, cor: C.texto });
    x += w + d.normal.widthOfTextAtSize(rotulo, 8) + 22;
  }
  d.y += 22;
  for (const o of m.observacoes) d.paragrafo(o, { tamanho: 8, cor: C.apoio, entrelinha: 11, depois: 2 });
}

/** B4: fundo e letra da célula de cada situação no planejado × executado */
const TOM_SITUACAO: Record<SituacaoExecucao, { fundo: RGB; letra: RGB }> = {
  REALIZADA: { fundo: C.okClaro, letra: C.ok },
  ATRASADA: { fundo: cor(status.atencao.claro), letra: cor(status.atencao.texto) },
  NAO_REALIZADA: { fundo: C.atrasadoClaro, letra: C.atrasado },
  CANCELADA: { fundo: C.fundo, letra: C.apoio },
  PREVISTA: { fundo: C.previstoClaro, letra: C.previsto },
};
const LEGENDA_SITUACAO: [SituacaoExecucao, string, string][] = [
  ["REALIZADA", "OK", "Realizada"], ["ATRASADA", "ATR", "Atrasada (OS aberta, data passou)"], ["NAO_REALIZADA", "NÃO", "Não realizada"],
  ["PREVISTA", "PREV", "Prevista"], ["CANCELADA", "CANC", "Cancelada antes da data"],
];

/** B4: planejado × executado, por equipamento e por mês, com o percentual cumprido e as pendências */
function cumprimento(d: Desenho, m: ModeloDocumento, numero: number) {
  const c = m.cumprimento;
  d.novaPagina(true);
  d.secao(numero, "Planejado × executado");
  if (!c) {
    d.paragrafo("O plano ainda não gerou ordens de serviço: o acompanhamento começa quando ele for publicado.", { cor: C.apoio });
    return;
  }
  d.paragrafo(c.resumo, { tamanho: 9, cor: C.apoio, depois: 6 }); // DOC-80: sem a fórmula do "Cumprido"
  if (c.meses.length) {
    const colEquip = 186, colPct = 44, altura = 22;
    for (let inicio = 0; inicio < c.meses.length; inicio += MESES_POR_TABELA) {
      const meses = c.meses.slice(inicio, inicio + MESES_POR_TABELA);
      const colMes = (d.util - colEquip - colPct) / MESES_POR_TABELA;
      const xPct = MARGEM + d.util - colPct;
      const centro = (t: string, x: number, w: number, tam: number, fonte = d.negrito) => x + (w - fonte.widthOfTextAtSize(t, tam)) / 2;
      const cabecalho = () => {
        d.caixa(MARGEM, d.y, d.util, 18, C.fundo, C.borda);
        d.escrever("EQUIPAMENTO", MARGEM + 5, d.y + 5.5, { tamanho: 7, fonte: d.negrito, cor: C.apoio });
        meses.forEach((mes, i) => { const t = rotuloMes(mes).toUpperCase(); d.escrever(t, centro(t, MARGEM + colEquip + i * colMes, colMes, 7), d.y + 5.5, { tamanho: 7, fonte: d.negrito, cor: C.apoio }); });
        d.escrever("CUMPRIDO", centro("CUMPRIDO", xPct, colPct, 6.5), d.y + 6, { tamanho: 6.5, fonte: d.negrito, cor: C.apoio });
        d.y += 18;
      };
      d.garantir(18 + altura * Math.min(3, c.linhas.length + 1) + 20);
      if (c.meses.length > MESES_POR_TABELA) { d.escrever(`${rotuloMes(meses[0])} a ${rotuloMes(meses[meses.length - 1])}`, MARGEM, d.y, { tamanho: 9, fonte: d.negrito }); d.y += 15; }
      cabecalho();
      d.aoQuebrar = cabecalho;
      for (const linha of c.linhas) {
        d.garantir(altura);
        d.escrever(d.caber(linha.tag === "—" ? linha.descricao : `${linha.tag} · ${linha.descricao}`, colEquip - 10, 8, d.negrito), MARGEM + 5, d.y + 7, { tamanho: 8, fonte: d.negrito });
        linha.celulas.slice(inicio, inicio + MESES_POR_TABELA).forEach((cel, i) => {
          if (!cel) return;
          const x = MARGEM + colEquip + i * colMes, tom = TOM_SITUACAO[cel.situacao];
          d.caixa(x + 1.5, d.y + 2, colMes - 3, altura - 4, tom.fundo);
          d.escrever(cel.sigla, centro(cel.sigla, x, colMes, 7.5), d.y + 4, { tamanho: 7.5, fonte: d.negrito, cor: tom.letra });
          d.escrever(cel.data, centro(cel.data, x, colMes, 6.5, d.normal), d.y + 12.5, { tamanho: 6.5, cor: cel.href ? C.acento : C.texto });
          // A manutenção feita abre o relatório da OS dela (a versão do cliente)
          if (cel.href) d.link(x + 1.5, d.y + 2, colMes - 3, altura - 4, cel.href);
        });
        d.escrever(linha.percentual, centro(linha.percentual, xPct, colPct, 8.5), d.y + 7, { tamanho: 8.5, fonte: d.negrito });
        d.y += altura;
        d.reta(MARGEM, d.y, MARGEM + d.util, d.y, C.linha);
      }
      // A linha do total: o cumprido de cada mês e o do plano
      d.garantir(altura);
      d.caixa(MARGEM, d.y, d.util, altura - 4, C.fundo);
      d.escrever("Cumprido no mês", MARGEM + 5, d.y + 5, { tamanho: 8, fonte: d.negrito });
      c.totalMes.slice(inicio, inicio + MESES_POR_TABELA).forEach((t, i) => d.escrever(t, centro(t, MARGEM + colEquip + i * colMes, colMes, 8), d.y + 5, { tamanho: 8, fonte: d.negrito }));
      d.escrever(c.percentual, centro(c.percentual, xPct, colPct, 9), d.y + 4.5, { tamanho: 9, fonte: d.negrito });
      d.y += altura;
      d.aoQuebrar = null;
      d.y += 10;
    }
    // Legenda
    d.garantir(18);
    let x = MARGEM;
    for (const [s, sigla, rotulo] of LEGENDA_SITUACAO) {
      const tom = TOM_SITUACAO[s], w = d.negrito.widthOfTextAtSize(sigla, 7.5) + 10;
      if (x + w + d.normal.widthOfTextAtSize(rotulo, 8) + 22 > d.largura - MARGEM) { x = MARGEM; d.y += 16; d.garantir(16); }
      d.caixa(x, d.y, w, 13, tom.fundo);
      d.escrever(sigla, x + 5, d.y + 3, { tamanho: 7.5, fonte: d.negrito, cor: tom.letra });
      d.escrever(rotulo, x + w + 5, d.y + 2.5, { tamanho: 8, cor: C.texto });
      x += w + d.normal.widthOfTextAtSize(rotulo, 8) + 22;
    }
    d.y += 24; // DOC-80: sem a frase que explica o link da manutenção realizada (o link continua)
  }

  d.garantir(110); // o título, o cabeçalho da tabela e o começo da primeira linha
  d.escrever("Pendências", MARGEM, d.y, { tamanho: 10, fonte: d.negrito });
  d.y += 16;
  if (!c.pendencias.length) { d.paragrafo("Nenhuma pendência: todas as manutenções que já venceram foram realizadas.", { cor: C.apoio }); return; }
  const pendencias = agruparPendencias(c.pendencias);
  d.tabela(
    [{ titulo: "Data prevista", largura: 70 }, { titulo: "Equipamento", largura: 270, negrito: true }, { titulo: "Serviço", largura: 140 }, { titulo: "OS", largura: 64 }, { titulo: "Situação", largura: d.util - 544 }],
    pendencias.map((p) => [p.data, p.equipamento, p.servico, p.os, p.situacao]),
    { links: pendencias.map((p) => [null, null, null, p.osHref]) },
  );
}

/** DOC-81: o mínimo de itens da lista de atividades que passa para a folha seguinte */
export const ITENS_NA_QUEBRA = 3;

function planejamento(d: Desenho, m: ModeloDocumento, numero: number) {
  d.novaPagina();
  d.secao(numero, "Planejamento das atividades");
  if (!m.planejamento.length) {
    d.paragrafo("Nenhum equipamento ativo no plano.", { cor: C.apoio });
    return;
  }
  d.y += 2; // DOC-80: sem o parágrafo que explica a seção
  for (const p of m.planejamento) {
    d.garantir(46);
    d.caixa(MARGEM, d.y, d.util, 20, C.acentoClaro);
    d.escrever(d.caber(p.tipo, d.util - 130, 10, d.negrito), MARGEM + 8, d.y + 5, { tamanho: 10, fonte: d.negrito, cor: cor(acento.hover) });
    const n = p.equipamentos === 1 ? "1 equipamento" : `${p.equipamentos} equipamentos`;
    d.escrever(n, d.largura - MARGEM - 8 - d.normal.widthOfTextAtSize(n, 8.5), d.y + 6, { tamanho: 8.5, cor: cor(acento.hover) });
    d.y += 28;
    if (!p.atividades.length && !p.formularios.length) d.paragrafo("Checklist deste tipo de equipamento ainda não cadastrado.", { tamanho: 9, cor: C.apoio, x: MARGEM + 8, depois: 4 });
    const alturas = p.atividades.map((a) => d.linhas(a, d.util - 34, 9).length * 12.5 + 3);
    p.atividades.forEach((a, i) => {
      const linhas = d.linhas(a, d.util - 34, 9);
      // DOC-81: a lista não deixa menos de 3 itens sozinhos no topo da folha seguinte: os 3 últimos descem juntos
      const inicioDoFim = Math.max(0, p.atividades.length - ITENS_NA_QUEBRA);
      d.garantir(i === inicioDoFim ? alturas.slice(i).reduce((s, h) => s + h, 0) : alturas[i]);
      d.escrever(`${i + 1}.`, MARGEM + 8, d.y, { tamanho: 9, cor: C.apoio });
      linhas.forEach((l, k) => d.escrever(l, MARGEM + 28, d.y + k * 12.5, { tamanho: 9 }));
      d.y += linhas.length * 12.5 + 3;
    });
    for (const f of p.formularios) {
      d.y += 4;
      d.paragrafo(`Formulário "${f.nome}" — em ${f.servico}`, { tamanho: 9, fonte: d.negrito, x: MARGEM + 8, depois: 1 });
      if (f.campos.length) d.paragrafo(f.campos.join(" · "), { tamanho: 8.5, cor: C.apoio, x: MARGEM + 8, depois: 2 });
    }
    d.y += 12;
  }
}

/** O livro de ocorrências: o que foi achado na manutenção, com a gravidade e a situação de cada uma */
function ocorrencias(d: Desenho, m: ModeloDocumento, numero: number) {
  d.y += 14;
  d.secao(numero, "Ocorrências");
  if (!m.ocorrencias.length) {
    d.paragrafo("Nenhuma ocorrência registrada neste plano até a emissão deste documento.", { cor: C.apoio });
    return;
  }
  d.paragrafo(`Não conformidades encontradas na manutenção dos equipamentos do plano. ${m.resumoOcorrencias}.`, { tamanho: 9, cor: C.apoio, depois: 6 });
  const texto = (o: ModeloDocumento["ocorrencias"][number]) => (o.resolucao ? `${o.descricao}\nResolução: ${o.resolucao}` : o.descricao);
  // A coluna "OS" só quando alguma ocorrência veio de uma OS (a registrada à mão não tem); o número abre o relatório dela
  if (m.ocorrencias.some((o) => o.os)) {
    d.tabela(
      [{ titulo: "Data", largura: 58 }, { titulo: "Equipamento", largura: 112, negrito: true }, { titulo: "Descrição", largura: d.util - 354 }, { titulo: "OS", largura: 50 }, { titulo: "Gravidade", largura: 58 }, { titulo: "Situação", largura: 76 }],
      m.ocorrencias.map((o) => [o.data, o.equipamento, texto(o), o.os ?? "—", o.gravidade, o.situacao]),
      { links: m.ocorrencias.map((o) => [null, null, null, o.osHref]) },
    );
    return;
  }
  d.tabela(
    [{ titulo: "Data", largura: 58 }, { titulo: "Equipamento", largura: 118, negrito: true }, { titulo: "Descrição", largura: d.util - 310 }, { titulo: "Gravidade", largura: 58 }, { titulo: "Situação", largura: 76 }],
    m.ocorrencias.map((o) => [o.data, o.equipamento, texto(o), o.gravidade, o.situacao]),
  );
}

/** O último laudo da qualidade do ar de cada local do plano (RE 09/2003 da Anvisa) */
function laudos(d: Desenho, m: ModeloDocumento, numero: number) {
  if (!m.laudos.length) return;
  d.y += 14;
  d.secao(numero, "Qualidade do ar interior");
  // DOC-81: sem nenhum laudo, uma linha (não uma tabela de travessões)
  if (m.laudos.every((l) => l.coleta === "—" && l.validade === "—")) {
    d.paragrafo("Nenhum laudo registrado.", { cor: C.apoio });
    return;
  }
  d.paragrafo("Último laudo da análise da qualidade do ar interior de cada local do plano (Resolução RE nº 09/2003 da Anvisa), com a situação na data de emissão deste documento.", { tamanho: 9, cor: C.apoio, depois: 6 });
  d.tabela(
    [{ titulo: "Local", largura: 104, negrito: true }, { titulo: "Coleta", largura: 58 }, { titulo: "Laboratório", largura: d.util - 396 }, { titulo: "Validade", largura: 58 },
      { titulo: "Resultado", largura: 68 }, { titulo: "Situação", largura: 108 }],
    // D-25: os valores medidos (com o limite da RE 9) descem abaixo do laboratório e da observação
    m.laudos.map((l) => [l.local, l.coleta, [l.laboratorio, l.observacao, l.valores].filter(Boolean).join("\n"), l.validade, l.resultado, l.situacao]),
  );
}

/** A relação dos ambientes climatizados (Portaria GM/MS 3.523/1998, anexo I, item 4): sem ambiente, a seção não sai */
export const TITULO_AMBIENTES = "Relação dos ambientes climatizados";

function ambientes(d: Desenho, m: ModeloDocumento, numero: number) {
  const a = m.ambientes;
  if (!a) return;
  d.y += 14;
  // O título não fica sozinho no pé da folha: título, cabeçalho da tabela e a primeira linha juntos
  d.garantir(36 + 27 + 30);
  d.secao(numero, TITULO_AMBIENTES);
  const numeros = { direita: true } as const;
  const larguras = [112, 84, 80, 50, 54, 60];
  d.tabela(
    [{ titulo: "Ambiente", largura: larguras[0], negrito: true }, { titulo: "Equipamentos", largura: larguras[1] },
      { titulo: "Capacidade\ninstalada (BTU/h)", largura: larguras[2], ...numeros }, { titulo: "Área (m²)", largura: larguras[3], ...numeros },
      { titulo: "Ocupantes\nfixos", largura: larguras[4], ...numeros }, { titulo: "Flutuantes", largura: larguras[5], ...numeros },
      { titulo: "Carga térmica\n(BTU/h)", largura: d.util - larguras.reduce((s, x) => s + x, 0), ...numeros }],
    [
      ...a.linhas.map((l) => [l.ambiente, l.equipamentos, l.capacidade, l.area, l.fixos, l.flutuantes, l.carga]),
      ["Total", "", "", a.total.area, a.total.fixos, a.total.flutuantes, ""],
    ],
  );
  if (a.estimada) d.paragrafo("* Área estimada.", { tamanho: 8, cor: C.apoio });
}

/** "ART nº 1020…"; quando o número já foi digitado com a sigla ("ART-2026-010"), ela não se repete */
export const rotuloArt = (numero: string) => (/^art\b/i.test(numero.trim()) ? numero.trim() : `ART nº ${numero.trim()}`);

/**
 * As linhas da assinatura do RT no documento do PMOC (pura, testável). A UF e o RNP vão numa linha só deles: a coluna
 * da assinatura é estreita e, junto do registro, o RNP era cortado.
 */
export function linhasAssinaturaRt(m: Pick<ModeloDocumento, "rt" | "art">): string[] {
  const registro = registroCompletoRt({ crea: m.rt.crea });
  const ufERnp = registroCompletoRt({ registroUf: m.rt.registroUf, rnp: m.rt.rnp });
  return [
    m.rt.nome || "Responsável Técnico",
    ["Responsável Técnico", registro].filter(Boolean).join(" · "),
    ...(ufERnp ? [ufERnp] : []),
    ...(m.art.numero ? [rotuloArt(m.art.numero)] : []),
  ];
}

/** Fiscalização: o que fazer em falha do equipamento e em emergência (Portaria 3.523, Anexo I) */
function recomendacoes(d: Desenho, m: ModeloDocumento, numero: number) {
  d.y += 14;
  d.garantir(200); // a seção inteira na mesma página: é a que se imprime e se cola perto do equipamento
  d.secao(numero, "Recomendações em falha e emergência");
  for (const r of m.recomendacoes) d.paragrafo(`•  ${r}`, { tamanho: 9.5, entrelinha: 13.5, depois: 4 });
}

function assinaturas(d: Desenho, m: ModeloDocumento) {
  const largura = (d.util - 40) / 2;
  const rt = linhasAssinaturaRt(m);
  const cliente = m.identificacao[0]?.campos[0]?.valor ?? "";
  // O nome comprido desce de linha: numa assinatura ele não pode sair cortado
  const nomeRt = d.linhas(rt[0], largura, 9.5, d.negrito);
  const nomeCliente = [...(cliente ? [cliente] : []), ...(m.assinaturaCliente?.linhas ?? [])].flatMap((l) => d.linhas(l, largura, 8.5));
  const demaisRt = rt.slice(1).flatMap((l) => d.linhas(l, largura, 8.5));
  const altura = 20 + Math.max((nomeRt.length - 1) * 12 + demaisRt.length * 12, nomeCliente.length * 12);
  d.garantir(Math.max(120, 34 + altura));
  d.y += 34;
  // Cada informação na sua linha: o nº da ART não é mais cortado ("ART ART-...") e o CREA não se repete
  const bloco = (x: number, nome: string[], demais: string[]) => {
    d.reta(x, d.y, x + largura, d.y, C.texto);
    nome.forEach((l, i) => d.escrever(l, x, d.y + 6 + i * 12, { tamanho: 9.5, fonte: d.negrito }));
    demais.forEach((l, i) => d.escrever(l, x, d.y + 8 + nome.length * 12 + i * 12, { tamanho: 8.5, cor: C.apoio }));
  };
  // A assinatura do cliente no sistema fica em cima da linha dele; sem ela, a linha em branco para assinar no papel
  const i = (d as ComAssinatura).assinaturaCliente;
  if (i) {
    const escala = Math.min(150 / i.width, 44 / i.height, 1), w = i.width * escala, h = i.height * escala;
    d.pagina.drawImage(i, { x: MARGEM + largura + 40 + (largura - w) / 2, y: d.altura - d.y + 2, width: w, height: h });
  }
  bloco(MARGEM, nomeRt, demaisRt);
  bloco(MARGEM + largura + 40, ["Responsável pelo estabelecimento"], nomeCliente);
  d.y += Math.max(56, altura);
}

/** A ART numa página do documento, quando o arquivo é imagem */
function paginaDaArt(d: Desenho, m: ModeloDocumento, imagem: PDFImage) {
  d.novaPagina();
  d.escrever(m.art.numero ? `Anexo — ${rotuloArt(m.art.numero)}` : "Anexo — ART", MARGEM, d.y, { tamanho: 14, fonte: d.negrito });
  d.y += 28;
  const alturaLivre = d.fim - d.y;
  const escala = Math.min(d.util / imagem.width, alturaLivre / imagem.height, 1.5);
  const w = imagem.width * escala, h = imagem.height * escala;
  d.pagina.drawImage(imagem, { x: MARGEM + (d.util - w) / 2, y: d.altura - d.y - h, width: w, height: h });
  d.y += h;
}

function avisoArtFora(d: Desenho, m: ModeloDocumento, motivo: "GRANDE" | "ILEGIVEL") {
  d.novaPagina();
  d.escrever(m.art.numero ? `Anexo — ${rotuloArt(m.art.numero)}` : "Anexo — ART", MARGEM, d.y, { tamanho: 14, fonte: d.negrito });
  d.y += 30;
  d.paragrafo(motivo === "GRANDE"
    ? "O arquivo da Anotação de Responsabilidade Técnica é grande demais para ser incluído neste documento. Ele acompanha o plano em arquivo separado."
    : "O arquivo da Anotação de Responsabilidade Técnica não pôde ser incluído neste documento. Ele acompanha o plano em arquivo separado.", { cor: C.apoio });
}

/** `semArt`: o motivo de o arquivo da ART ficar de fora desta vez (null = tenta incluir) */
async function desenhar(m: ModeloDocumento, art: ArquivoArt | null, semArt: "GRANDE" | "ILEGIVEL" | null): Promise<Omit<DocumentoPdf, "nomeArquivo">> {
  const doc = await PDFDocument.create();
  doc.setTitle(nomeComPmoc(m.nome)); doc.setAuthor(m.empresa.nome); doc.setSubject("Plano de Manutenção, Operação e Controle");
  doc.setCreator("Frivo"); doc.setProducer("Frivo"); doc.setLanguage("pt-BR");
  const d: ComAssinatura = new Desenho(doc, await doc.embedFont(StandardFonts.Helvetica), await doc.embedFont(StandardFonts.HelveticaBold),
    { empresa: m.empresa.nome, titulo: nomeComPmoc(m.nome), geradoEm: m.geradoEm });

  capa(d, m, await embutirLogo(doc, m.empresa.logo));
  d.assinaturaCliente = await embutirLogo(doc, m.assinaturaCliente?.imagem ?? null);

  d.novaPagina();
  d.secao(1, "Apresentação e base normativa");
  for (const p of m.texto) d.paragrafo(p, { tamanho: 10, entrelinha: 14.5, depois: 8 });

  d.y += 8;
  d.secao(2, "Equipamentos cobertos");
  if (m.equipamentos.length) {
    d.tabela(
      [{ titulo: "TAG", largura: 62, negrito: true }, { titulo: "Equipamento", largura: 142 }, { titulo: "Tipo", largura: 96 }, { titulo: "Capacidade", largura: 76 }, { titulo: "Local / ambiente", largura: d.util - 376 }],
      m.equipamentos.map((e) => [e.tag, e.descricao, e.tipo, e.capacidade, e.local]),
    );
  } else d.paragrafo("Nenhum equipamento ativo neste plano.", { cor: C.apoio });
  if (m.inativos > 0) d.paragrafo(`${m.inativos === 1 ? "1 equipamento do plano está inativo" : `${m.inativos} equipamentos do plano estão inativos`} no cadastro e não entra${m.inativos === 1 ? "" : "m"} no cronograma.`, { tamanho: 8, cor: C.apoio });

  // A relação dos ambientes entra depois dos equipamentos, só quando há ambiente; as seções seguintes andam um número
  let numero = 3;
  if (m.ambientes) ambientes(d, m, numero++);
  cronograma(d, m, numero++);
  cumprimento(d, m, numero++);
  planejamento(d, m, numero++);
  ocorrencias(d, m, numero++);
  laudos(d, m, numero++);
  recomendacoes(d, m, numero);
  assinaturas(d, m);

  // ART: a imagem vira uma página do documento; o PDF entra depois, com as páginas como são
  let entrou: DocumentoPdf["art"] = null, fora: DocumentoPdf["artFora"] = null;
  let pdfDaArt: PDFDocument | null = null;
  if (art) {
    const tipo = identificarTipo(art.bytes, art.nome ?? "");
    if (semArt) fora = semArt;
    else {
      try {
        if (tipo === "image/jpeg" || tipo === "image/png") { paginaDaArt(d, m, tipo === "image/png" ? await doc.embedPng(art.bytes) : await doc.embedJpg(art.bytes)); entrou = "IMAGEM"; }
        else if (tipo === "application/pdf") { pdfDaArt = await PDFDocument.load(art.bytes); entrou = "PDF"; }
        else fora = "ILEGIVEL";
      } catch { fora = "ILEGIVEL"; entrou = null; pdfDaArt = null; }
    }
    if (fora) avisoArtFora(d, m, fora);
  }

  d.rodapes(d.paginas.length);
  if (pdfDaArt) {
    try { for (const p of await doc.copyPages(pdfDaArt, pdfDaArt.getPageIndices())) doc.addPage(p); }
    catch { return desenhar(m, art, "ILEGIVEL"); } // o PDF da ART não pôde ser copiado: sai o aviso no lugar
  }
  return { bytes: await doc.save(), paginas: doc.getPageCount(), art: entrou, artFora: fora };
}

/**
 * Gera o PDF do documento. Com o arquivo da ART, tenta anexá-lo; se o resultado passar de
 * `limite` (ou o arquivo não puder ser lido), o documento sai sem o anexo e diz isso numa página.
 */
export async function gerarPdfDocumento(m: ModeloDocumento, art: ArquivoArt | null = null, limite = TAMANHO_MAX_DOCUMENTO): Promise<DocumentoPdf> {
  let r = await desenhar(m, art, null);
  if (art && r.bytes.length > limite) r = await desenhar(m, art, "GRANDE");
  return { ...r, nomeArquivo: m.nomeArquivo };
}
