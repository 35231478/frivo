/**
 * PMOC — Etapa 3: desenha o DOCUMENTO do plano em PDF, no servidor (pdf-lib: JavaScript puro, sem
 * navegador nem binário nativo — cabe numa função da Vercel).
 *
 * O cabeçalho, a letra, os títulos e o rodapé são os dos outros documentos (lib/pdf/timbre). A ART é anexada ao
 * fim (as páginas do PDF dela, ou a imagem numa página); se o total passar do limite de resposta da
 * hospedagem, o documento sai sem o arquivo e diz que a ART segue em arquivo separado.
 */
import { PDFDocument, type PDFImage, type RGB } from "pdf-lib";
import { acento, status } from "@/lib/ui/tokens";
import { identificarTipo } from "@/lib/anexos";
import { agruparPendencias, rotuloMes, type ModeloDocumento } from "@/lib/pmoc-documento";
import type { SituacaoExecucao } from "@/lib/pmoc-cumprimento";
import { nomeComPmoc } from "@/lib/pmoc-cronograma";
import { ALTURA_DO_GRUPO, C, MARGEM, cor, type Desenho } from "@/lib/pdf/desenho";
import { embutirLogo } from "@/lib/pdf/imagem";
import { comUltimaFolhaCheia, type AjustesFolhas } from "@/lib/pdf/folhas";
import { documentoPadrao, timbre, type DocumentoPadrao } from "@/lib/pdf/timbre";
import { registroCompletoRt } from "@/lib/rt/registro";

/** Tamanho máximo do PDF entregue: a resposta de uma função da Vercel vai até 4,5 MB */
export const TAMANHO_MAX_DOCUMENTO = 4_000_000;
/** Meses por tabela do cronograma */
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

/** Fundo e letra de cada serviço na tabela do cronograma (repete depois do 5º) */
const TONS: { fundo: RGB; letra: RGB }[] = [
  { fundo: C.acentoClaro, letra: cor(acento.hover) },
  { fundo: cor(status.atencao.claro), letra: cor(status.atencao.texto) },
  { fundo: C.okClaro, letra: C.ok },
  { fundo: C.previstoClaro, letra: C.previsto },
  { fundo: C.atrasadoClaro, letra: C.atrasado },
];


export { embutirLogo };

function capa(padrao: DocumentoPadrao, m: ModeloDocumento) {
  const { d } = padrao;
  d.novaPagina();
  timbre(padrao, "Plano de manutenção, operação e controle", { rotulo: "Documento", numero: "PMOC" });
  d.paragrafo(m.nome, { tamanho: 13, fonte: d.negrito, entrelinha: 17, depois: 5 });
  // Situação: pílula com a cor do status
  const tom = m.status === "VIGENTE" ? { f: C.okClaro, l: C.ok } : m.status === "EXPIRADO" ? { f: C.atrasadoClaro, l: C.atrasado } : { f: C.previstoClaro, l: C.previsto };
  const rotulo = d.limpo(`${m.statusRotulo} · ${m.vigencia}`);
  d.caixa(MARGEM, d.y, d.negrito.widthOfTextAtSize(rotulo, 9) + 16, 18, tom.f);
  d.escrever(rotulo, MARGEM + 8, d.y + 5, { tamanho: 9, fonte: d.negrito, cor: tom.l });
  d.y += 18; d.espaco(10);
  for (const grupo of m.identificacao) {
    d.titulo(grupo.grupo, d.alturaCampos(grupo.campos));
    d.campos(grupo.campos);
  }
}

/** Uma célula do mês: a sigla no fundo da cor dela, com a data embaixo */
interface CelulaGrade { sigla: string; data: string; tom: { fundo: RGB; letra: RGB }; href?: string | null }
interface LinhaGrade { nome: string; apoio?: string; /** O local, no plano de mais de um: a faixa antes das linhas dele */ grupo?: string; celulas: (CelulaGrade | null)[]; /** O "Cumprido" da linha, na última coluna */ percentual?: string }

/**
 * A tabela de equipamento por mês (o cronograma e o planejado × executado), 12 meses por vez. O nome e o local do
 * equipamento saem inteiros, em quantas linhas precisar; a linha não parte entre folhas e o total vai com a última.
 */
function grade(d: Desenho, meses: string[], linhas: LinhaGrade[], op: { total?: { titulo: string; meses: string[]; geral: string }; /** O título e a frase da seção, na folha das primeiras linhas */ secao?: { titulo: string; texto: string } } = {}) {
  const { total, secao } = op;
  // Com poucos meses, a coluna do mês para de crescer e o que sobra vai para o nome do equipamento
  const colPct = total ? 54 : 0, colMes = Math.min(44, (d.util - (total ? 128 : 144) - colPct) / Math.min(MESES_POR_TABELA, meses.length)), colEquip = d.util - colPct - colMes * Math.min(MESES_POR_TABELA, meses.length), xPct = MARGEM + d.util - colPct;
  const centro = (t: string, x: number, w: number, tam: number, fonte = d.negrito) => x + (w - fonte.widthOfTextAtSize(d.limpo(t), tam)) / 2;
  const medidas = linhas.map((l) => {
    const nome = d.linhas(l.nome, colEquip - 12, 8.25, d.negrito), apoio = l.apoio ? d.linhas(l.apoio, colEquip - 12, 7.5) : [];
    return { nome, apoio, altura: Math.max(24, nome.length * 10.5 + apoio.length * 9.5 + 7) };
  });
  if (secao) {
    d.titulo(secao.titulo, 23 + 18 + (linhas[0]?.grupo ? ALTURA_DO_GRUPO : 0) + medidas.slice(0, 3).reduce((s, l) => s + l.altura, 0));
    d.paragrafo(secao.texto, { tamanho: 9, cor: C.apoio, depois: 6 });
  }
  for (let inicio = 0; inicio < meses.length; inicio += MESES_POR_TABELA) {
    const faixa = meses.slice(inicio, inicio + MESES_POR_TABELA), varias = meses.length > MESES_POR_TABELA;
    let grupo = "";
    const cabecalho = () => {
      d.caixa(MARGEM, d.y, d.util, 18, C.fundo);
      for (const y of [d.y, d.y + 18]) d.reta(MARGEM, y, MARGEM + d.util, y, C.borda);
      const op = { tamanho: 8.25, fonte: d.negrito, cor: C.apoio };
      d.escrever("Equipamento", MARGEM + 6, d.y + 5, op);
      faixa.forEach((mes, i) => { const t = rotuloMes(mes); d.escrever(t, centro(t, MARGEM + colEquip + i * colMes, colMes, 7.5), d.y + 5.5, { ...op, tamanho: 7.5 }); });
      if (total) d.escrever("Cumprido", centro("Cumprido", xPct, colPct, 8.25), d.y + 5, op);
      d.y += 18;
      if (grupo) d.faixaDoGrupo(grupo);
    };
    const alturaTotal = total ? 20 : 0;
    // Não começa uma tabela no pé da folha: o cabeçalho e as 3 primeiras linhas, no mínimo
    d.manterJunto(18 + (varias ? 15 : 0) + (linhas[0]?.grupo ? ALTURA_DO_GRUPO : 0) + medidas.slice(0, 3).reduce((s, l) => s + l.altura, 0) + (linhas.length <= 3 ? alturaTotal : 0));
    if (varias) { d.escrever(`${rotuloMes(faixa[0])} a ${rotuloMes(faixa[faixa.length - 1])}`, MARGEM, d.y, { tamanho: 9, fonte: d.negrito }); d.y += 15; }
    cabecalho();
    d.aoQuebrar = cabecalho;
    linhas.forEach((linha, n) => {
      const { nome, apoio, altura } = medidas[n], comTotal = altura + (n === linhas.length - 1 ? alturaTotal : 0);
      if ((linha.grupo ?? "") !== grupo) {
        grupo = "";
        d.manterJunto(ALTURA_DO_GRUPO + comTotal);
        grupo = linha.grupo ?? "";
        if (grupo) d.faixaDoGrupo(grupo);
      }
      d.garantir(comTotal);
      nome.forEach((t, k) => d.escrever(t, MARGEM + 6, d.y + 4 + k * 10.5, { tamanho: 8.25, fonte: d.negrito }));
      apoio.forEach((t, k) => d.escrever(t, MARGEM + 6, d.y + 4 + nome.length * 10.5 + k * 9.5, { tamanho: 7.5, cor: C.apoio }));
      linha.celulas.slice(inicio, inicio + MESES_POR_TABELA).forEach((c, i) => {
        if (!c) return;
        const x = MARGEM + colEquip + i * colMes, y = d.y + (altura - 24) / 2;
        d.caixa(x + 1, y + 2, colMes - 2, 20, c.tom.fundo);
        d.escrever(c.sigla, centro(c.sigla, x, colMes, 7.5), y + 3.5, { tamanho: 7.5, fonte: d.negrito, cor: c.tom.letra });
        d.escrever(c.data, centro(c.data, x, colMes, 7.5, d.normal), y + 12.5, { tamanho: 7.5, cor: c.href ? C.acento : C.texto });
        // A manutenção feita abre o relatório da OS dela (a versão do cliente)
        if (c.href) d.link(x + 1, y + 2, colMes - 2, 20, c.href);
      });
      if (linha.percentual) d.escrever(linha.percentual, centro(linha.percentual, xPct, colPct, 8.25), d.y + (altura - 8.25) / 2, { tamanho: 8.25, fonte: d.negrito });
      d.y += altura;
      d.reta(MARGEM, d.y, MARGEM + d.util, d.y, C.linha);
    });
    d.aoQuebrar = null;
    if (total) {
      d.caixa(MARGEM, d.y, d.util, 18, C.acentoClaro);
      d.escrever(total.titulo, MARGEM + 6, d.y + 5, { tamanho: 8.25, fonte: d.negrito });
      total.meses.slice(inicio, inicio + MESES_POR_TABELA).forEach((t, i) => d.escrever(t, centro(t, MARGEM + colEquip + i * colMes, colMes, 8), d.y + 5, { tamanho: 8, fonte: d.negrito }));
      d.escrever(total.geral, centro(total.geral, xPct, colPct, 9), d.y + 4.5, { tamanho: 9, fonte: d.negrito, cor: C.acento });
      d.y += 18;
    }
    d.espaco(12);
  }
}

/** O que cada sigla da grade quer dizer */
function legenda(d: Desenho, itens: { sigla: string; rotulo: string; tom: { fundo: RGB; letra: RGB } }[]) {
  d.garantir(18);
  let x = MARGEM;
  for (const { sigla, rotulo, tom } of itens) {
    const w = d.negrito.widthOfTextAtSize(d.limpo(sigla), 7.5) + 10, texto = d.limpo(rotulo), fim = x + w + d.normal.widthOfTextAtSize(texto, 8.25) + 5;
    if (x > MARGEM && fim > d.largura - MARGEM) { x = MARGEM; d.y += 16; d.garantir(16); }
    d.caixa(x, d.y, w, 13, tom.fundo);
    d.escrever(sigla, x + 5, d.y + 3, { tamanho: 7.5, fonte: d.negrito, cor: tom.letra });
    d.escrever(texto, x + w + 5, d.y + 2.5, { tamanho: 8.25, cor: C.texto });
    x += w + d.normal.widthOfTextAtSize(texto, 8.25) + 22;
  }
  d.y += 13; d.espaco(9);
}

function cronograma(d: Desenho, m: ModeloDocumento, numero: number) {
  // O título com o cabeçalho e as duas primeiras linhas da tabela dos serviços
  d.titulo(`${numero}. Cronograma de manutenção`, m.itens.length ? 120 : undefined);
  if (!m.itens.length) {
    d.paragrafo("Este plano ainda não tem cronograma cadastrado.", { cor: C.apoio });
    return;
  }
  // DOC-80: o número, sem a frase que explica a tabela
  d.paragrafo(`${m.totalExecucoes} execuções previstas na vigência do plano.`, { tamanho: 9, cor: C.apoio, depois: 6 });
  const larguras = [44, 84, 73, 72, 28, 73, 60];
  d.tabela(
    [{ titulo: "Código", largura: larguras[0], negrito: true }, { titulo: "Serviço", largura: larguras[1] }, { titulo: "Aplica-se a", largura: d.util - larguras.reduce((t, l) => t + l, 0) }, { titulo: "Equipamentos", largura: larguras[2], direita: true },
      { titulo: "Periodicidade", largura: larguras[3] }, { titulo: "Dia", largura: larguras[4], direita: true }, { titulo: "Fim de semana", largura: larguras[5] }, { titulo: "Início", largura: larguras[6] }],
    m.itens.map((i) => [i.codigo, i.servico, i.aplicaSe, String(i.equipamentos), i.frequencia, String(i.dia), i.fimSemana, i.inicio]),
  );
  if (!m.meses.length) {
    d.paragrafo("Nenhuma execução prevista dentro da vigência do plano com este cronograma.", { cor: C.apoio });
    return;
  }

  const tomDe = new Map(m.servicos.map((s, i) => [s.codigo, TONS[i % TONS.length]]));
  grade(d, m.meses, m.cronograma.map((l) => ({
    nome: l.tag === "—" ? l.descricao : `${l.tag} · ${l.descricao}`, apoio: l.grupo?.ambiente ?? l.local, grupo: l.grupo?.local,
    celulas: l.celulas.map((c) => c && { sigla: c.codigo, data: c.data, tom: tomDe.get(c.codigo) ?? TONS[0] }),
  })));
  legenda(d, m.servicos.map((s) => ({ sigla: s.codigo, rotulo: s.nome, tom: tomDe.get(s.codigo) ?? TONS[0] })));
  for (const o of m.observacoes) d.paragrafo(o, { tamanho: 8.25, cor: C.apoio, entrelinha: 11, depois: 2 });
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

const TITULO_CUMPRIMENTO = "Planejado × executado";

/** B4: planejado × executado, por equipamento e por mês, com o percentual cumprido e as pendências */
function cumprimento(d: Desenho, m: ModeloDocumento, numero: number) {
  const c = m.cumprimento;
  if (!c) {
    d.titulo(`${numero}. ${TITULO_CUMPRIMENTO}`);
    d.paragrafo("O plano ainda não gerou ordens de serviço: o acompanhamento começa quando ele for publicado.", { cor: C.apoio });
    return;
  }
  // DOC-80: sem a fórmula do "Cumprido"
  if (!c.meses.length) {
    d.titulo(`${numero}. ${TITULO_CUMPRIMENTO}`);
    d.paragrafo(c.resumo, { tamanho: 9, cor: C.apoio, depois: 6 });
  } else {
    grade(d, c.meses, c.linhas.map((l) => ({
      nome: l.tag === "—" ? l.descricao : `${l.tag} · ${l.descricao}`, percentual: l.percentual, grupo: l.grupo?.local,
      celulas: l.celulas.map((x) => x && { sigla: x.sigla, data: x.data, tom: TOM_SITUACAO[x.situacao], href: x.href }),
    })), { total: { titulo: "Cumprido no mês", meses: c.totalMes, geral: c.percentual }, secao: { titulo: `${numero}. ${TITULO_CUMPRIMENTO}`, texto: c.resumo } });
    legenda(d, LEGENDA_SITUACAO.map(([s, sigla, rotulo]) => ({ sigla, rotulo, tom: TOM_SITUACAO[s] }))); // DOC-80: sem a frase que explica o link da manutenção realizada (o link continua)
  }

  if (c.execucoes.length) {
    d.tabela(
      [{ titulo: "Mês", largura: 40 }, { titulo: "Data de execução", largura: 64 }, { titulo: "Ordem de serviço", largura: 58 }, { titulo: "Serviço", largura: d.util - 432 },
        { titulo: "Equipamentos", largura: 76, direita: true }, { titulo: "Executado por", largura: 90 }, { titulo: "Aprovado por", largura: 104 }],
      c.execucoes.map((x) => [x.mes, x.data, x.os, x.servico, String(x.equipamentos), x.executadoPor, x.aprovadoPor]),
      { secao: "Registro das execuções", links: c.execucoes.map((x) => [null, null, x.osHref]) },
    );
  }

  if (!c.pendencias.length) { d.titulo("Pendências"); d.paragrafo("Nenhuma pendência: todas as manutenções que já venceram foram realizadas.", { cor: C.apoio }); return; }
  const pendencias = agruparPendencias(c.pendencias);
  d.tabela(
    [{ titulo: "Data prevista", largura: 62 }, { titulo: "Equipamento", largura: 176, negrito: true }, { titulo: "Serviço", largura: 110 }, { titulo: "Ordem de serviço", largura: 62 }, { titulo: "Situação", largura: d.util - 410 }],
    pendencias.map((p) => [p.data, p.equipamento, p.servico, p.os, p.situacao]),
    { secao: "Pendências", links: pendencias.map((p) => [null, null, null, p.osHref]) },
  );
}

/** DOC-81: o mínimo de itens da lista de atividades que passa para a folha seguinte */
export const ITENS_NA_QUEBRA = 3;

function planejamento(d: Desenho, m: ModeloDocumento, numero: number) {
  // O tipo com as primeiras atividades
  const comeco = (p: ModeloDocumento["planejamento"][number]) => 28 + (p.servicos.length ? d.linhas(`Periodicidade: ${p.servicos.join(", ")}.`, d.util - 8, 9).length * 13 + 4 : 0) + Math.min(ITENS_NA_QUEBRA, p.atividades.length || 1) * 16;
  d.titulo(`${numero}. Planejamento das atividades`, m.planejamento.length ? 2 + comeco(m.planejamento[0]) : undefined);
  if (!m.planejamento.length) {
    d.paragrafo("Nenhum equipamento ativo no plano.", { cor: C.apoio });
    return;
  }
  d.espaco(2); // DOC-80: sem o parágrafo que explica a seção
  for (const p of m.planejamento) {
    d.garantir(comeco(p));
    d.caixa(MARGEM, d.y, d.util, 20, C.acentoClaro);
    d.escrever(d.caber(p.tipo, d.util - 130, 9.5, d.negrito), MARGEM + 8, d.y + 5.5, { tamanho: 9.5, fonte: d.negrito, cor: cor(acento.hover) });
    const n = p.equipamentos === 1 ? "1 equipamento" : `${p.equipamentos} equipamentos`;
    d.escrever(n, d.largura - MARGEM - 8 - d.normal.widthOfTextAtSize(n, 8.25), d.y + 6, { tamanho: 8.25, cor: cor(acento.hover) });
    d.y += 20; d.espaco(8);
    if (p.servicos.length) d.paragrafo(`Periodicidade: ${p.servicos.join(", ")}.`, { tamanho: 9, x: MARGEM + 8, depois: 4 });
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
      d.espaco(4);
      d.garantir(30);
      d.paragrafo(`Formulário "${f.nome}", em ${f.servico}`, { tamanho: 9, fonte: d.negrito, x: MARGEM + 8, depois: 1 });
      if (f.campos.length) d.paragrafo(f.campos.join(" · "), { tamanho: 8.25, cor: C.apoio, x: MARGEM + 8, depois: 2 });
    }
    d.espaco(12);
  }
}

/** O livro de ocorrências: o que foi achado na manutenção, com a gravidade e a situação de cada uma */
function ocorrencias(d: Desenho, m: ModeloDocumento, numero: number) {
  d.titulo(`${numero}. Ocorrências`);
  if (!m.ocorrencias.length) {
    d.paragrafo("Nenhuma ocorrência registrada neste plano até a emissão deste documento.", { cor: C.apoio });
    return;
  }
  d.paragrafo(`Não conformidades encontradas na manutenção dos equipamentos do plano. ${m.resumoOcorrencias}.`, { tamanho: 9, cor: C.apoio, depois: 6 });
  const texto = (o: ModeloDocumento["ocorrencias"][number]) => (o.resolucao ? `${o.descricao}\nResolução: ${o.resolucao}` : o.descricao);
  // A coluna "OS" só quando alguma ocorrência veio de uma OS (a registrada à mão não tem); o número abre o relatório dela
  if (m.ocorrencias.some((o) => o.os)) {
    d.tabela(
      [{ titulo: "Data", largura: 62 }, { titulo: "Equipamento", largura: 108, negrito: true }, { titulo: "Descrição", largura: d.util - 370 }, { titulo: "Ordem de serviço", largura: 60 }, { titulo: "Gravidade", largura: 62 }, { titulo: "Situação", largura: 78 }],
      m.ocorrencias.map((o) => [o.data, o.equipamento, texto(o), o.os ?? "—", o.gravidade, o.situacao]),
      { links: m.ocorrencias.map((o) => [null, null, null, o.osHref]) },
    );
    return;
  }
  d.tabela(
    [{ titulo: "Data", largura: 62 }, { titulo: "Equipamento", largura: 118, negrito: true }, { titulo: "Descrição", largura: d.util - 320 }, { titulo: "Gravidade", largura: 62 }, { titulo: "Situação", largura: 78 }],
    m.ocorrencias.map((o) => [o.data, o.equipamento, texto(o), o.gravidade, o.situacao]),
  );
}

/** O último laudo da qualidade do ar de cada local do plano (RE 09/2003 da Anvisa) */
function laudos(d: Desenho, m: ModeloDocumento, numero: number) {
  if (!m.laudos.length) return;
  d.titulo(`${numero}. Qualidade do ar interior`);
  // DOC-81: sem nenhum laudo, uma linha (não uma tabela de travessões)
  if (m.laudos.every((l) => l.coleta === "—" && l.validade === "—")) {
    d.paragrafo("Nenhum laudo registrado.", { cor: C.apoio });
    return;
  }
  d.paragrafo("Último laudo da análise da qualidade do ar interior de cada local do plano (Resolução RE nº 09/2003 da Anvisa), com a situação na data de emissão deste documento.", { tamanho: 9, cor: C.apoio, depois: 6 });
  d.tabela(
    // O laboratório leva embaixo os valores medidos: fica com a coluna mais larga
    [{ titulo: "Local", largura: 92, negrito: true }, { titulo: "Coleta", largura: 58 }, { titulo: "Laboratório", largura: d.util - 348 }, { titulo: "Validade", largura: 58 },
      { titulo: "Resultado", largura: 62 }, { titulo: "Situação", largura: 78 }],
    // D-25: os valores medidos (com o limite da RE 9) descem abaixo do laboratório e da observação
    m.laudos.map((l) => [l.local, l.coleta, [l.laboratorio, l.observacao, l.valores].filter(Boolean).join("\n"), l.validade, l.resultado, l.situacao]),
  );
}

/** A relação dos ambientes climatizados (Portaria GM/MS 3.523/1998, anexo I, item 4): sem ambiente, a seção não sai */
export const TITULO_AMBIENTES = "Relação dos ambientes climatizados";

function ambientes(d: Desenho, m: ModeloDocumento, numero: number) {
  const a = m.ambientes;
  if (!a) return;
  const numeros = { direita: true } as const;
  const larguras = [106, 80, 82, 48, 62, 62];
  d.tabela(
    [{ titulo: "Ambiente", largura: larguras[0], negrito: true }, { titulo: "Equipamentos", largura: larguras[1] },
      { titulo: "Capacidade instalada (BTU/h)", largura: larguras[2], ...numeros }, { titulo: "Área (m²)", largura: larguras[3], ...numeros },
      { titulo: "Ocupantes fixos", largura: larguras[4], ...numeros }, { titulo: "Ocupantes flutuantes", largura: larguras[5], ...numeros },
      { titulo: "Carga térmica (BTU/h)", largura: d.util - larguras.reduce((s, x) => s + x, 0), ...numeros }],
    [
      ...a.linhas.map((l) => [l.ambiente, l.equipamentos, l.capacidade, l.area, l.fixos, l.flutuantes, l.carga]),
      ["Total", "", "", a.total.area, a.total.fixos, a.total.flutuantes, ""],
    ],
    { secao: `${numero}. ${TITULO_AMBIENTES}`, estilo: (l) => (l === a.linhas.length ? { negrito: true, fundo: C.acentoClaro } : undefined), junto: (l) => l === a.linhas.length - 1, grupo: (l) => (a.linhas[l] ?? a.linhas[a.linhas.length - 1]).local },
  );
  if (a.estimada) d.paragrafo("* Área estimada.", { tamanho: 8.25, cor: C.apoio, depois: 4 });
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
function recomendacoes(d: Desenho, m: ModeloDocumento, numero: number, assinatura: PDFImage | null) {
  const quem = assinantes(m, assinatura), itens = m.recomendacoes.map((r) => `•  ${r}`);
  // A seção inteira na mesma folha (é a que se imprime e se cola perto do equipamento), com as assinaturas: a folha
  // final nunca tem só as assinaturas
  d.manterJunto(23 + itens.reduce((t, r) => t + d.linhas(r, d.util, 9.5).length * 13.5 + 4, 0) + (assinatura ? 72 : 58) + Math.max(...quem.map((q) => d.linhas(q.nome, 240, 9, d.negrito).length + d.linhas(q.apoio, 240, 9).length)) * 12);
  d.titulo(`${numero}. Recomendações em falha e emergência`);
  for (const r of itens) d.paragrafo(r, { tamanho: 9.5, entrelinha: 13.5, depois: 4 });
  d.espaco(12);
  d.assinaturas(quem);
}

/** O responsável técnico, com o registro e a ART, e o responsável pelo estabelecimento, com a assinatura feita no sistema */
function assinantes(m: ModeloDocumento, assinatura?: PDFImage | null) {
  const [nome, ...demais] = linhasAssinaturaRt(m);
  const cliente = m.identificacao[0]?.campos[0]?.valor;
  return [
    { nome, apoio: demais.join("\n") },
    { nome: "Responsável pelo estabelecimento", apoio: [m.assinaturaCliente ? null : m.responsavelLocal, cliente, ...(m.assinaturaCliente?.linhas ?? [])].filter(Boolean).join("\n"), imagem: assinatura },
  ];
}

/** A ART numa página do documento, quando o arquivo é imagem */
function paginaDaArt(d: Desenho, m: ModeloDocumento, imagem: PDFImage) {
  d.comecarAnexos();
  d.novaPagina();
  d.titulo(m.art.numero ? `Anexo: ${rotuloArt(m.art.numero)}` : "Anexo: ART");
  const alturaLivre = d.fim - d.y;
  const escala = Math.min(d.util / imagem.width, alturaLivre / imagem.height, 1.5);
  const w = imagem.width * escala, h = imagem.height * escala;
  d.pagina.drawImage(imagem, { x: MARGEM + (d.util - w) / 2, y: d.altura - d.y - h, width: w, height: h });
  d.y += h;
}

function avisoArtFora(d: Desenho, m: ModeloDocumento, motivo: "GRANDE" | "ILEGIVEL") {
  d.comecarAnexos();
  d.novaPagina();
  d.titulo(m.art.numero ? `Anexo: ${rotuloArt(m.art.numero)}` : "Anexo: ART");
  d.paragrafo(motivo === "GRANDE"
    ? "O arquivo da Anotação de Responsabilidade Técnica é grande demais para ser incluído neste documento. Ele acompanha o plano em arquivo separado."
    : "O arquivo da Anotação de Responsabilidade Técnica não pôde ser incluído neste documento. Ele acompanha o plano em arquivo separado.", { cor: C.apoio });
}

/** `semArt`: o motivo de o arquivo da ART ficar de fora desta vez (null = tenta incluir) */
type DocumentoDesenhado = { d: Desenho; salvar: () => Promise<Omit<DocumentoPdf, "nomeArquivo">> };
async function desenhar(m: ModeloDocumento, art: ArquivoArt | null, semArt: "GRANDE" | "ILEGIVEL" | null, ajustes: AjustesFolhas): Promise<DocumentoDesenhado> {
  const doc = await PDFDocument.create();
  doc.setTitle(nomeComPmoc(m.nome)); doc.setAuthor(m.empresa.nome); doc.setSubject("Plano de Manutenção, Operação e Controle");
  doc.setCreator("Frivo"); doc.setProducer("Frivo"); doc.setLanguage("pt-BR");
  const padrao = await documentoPadrao(doc, { ...m.empresa.timbre, logo: m.empresa.logo }, nomeComPmoc(m.nome), m.geradoEm, ajustes), { d } = padrao;
  capa(padrao, m);

  d.titulo("1. Apresentação e base normativa");
  for (const p of m.texto) d.paragrafo(p, { tamanho: 9.5, depois: 7 });
  const assinaturaCliente = await embutirLogo(doc, m.assinaturaCliente?.imagem ?? null);

  if (m.equipamentos.length) {
    d.tabela(
      [{ titulo: "TAG", largura: 62, negrito: true }, { titulo: "Equipamento", largura: 142 }, { titulo: "Tipo", largura: 96 }, { titulo: "Capacidade", largura: 76 }, { titulo: m.equipamentos[0].grupo ? "Ambiente" : "Local e ambiente", largura: d.util - 376 }],
      m.equipamentos.map((e) => [e.tag, e.descricao, e.tipo, e.capacidade, e.grupo?.ambiente ?? e.local]),
      { secao: "2. Equipamentos cobertos", grupo: (l) => m.equipamentos[l].grupo?.local },
    );
  } else { d.titulo("2. Equipamentos cobertos"); d.paragrafo("Nenhum equipamento ativo neste plano.", { cor: C.apoio }); }
  if (m.inativos > 0) d.paragrafo(`${m.inativos === 1 ? "1 equipamento do plano está inativo" : `${m.inativos} equipamentos do plano estão inativos`} no cadastro e não entra${m.inativos === 1 ? "" : "m"} no cronograma.`, { tamanho: 8.25, cor: C.apoio, depois: 4 });

  // A relação dos ambientes entra depois dos equipamentos, só quando há ambiente; as seções seguintes andam um número
  let numero = 3;
  if (m.ambientes) ambientes(d, m, numero++);
  cronograma(d, m, numero++);
  cumprimento(d, m, numero++);
  planejamento(d, m, numero++);
  ocorrencias(d, m, numero++);
  laudos(d, m, numero++);
  recomendacoes(d, m, numero, assinaturaCliente);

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
    catch { return desenhar(m, art, "ILEGIVEL", ajustes); } // o PDF da ART não pôde ser copiado: sai o aviso no lugar
  }
  return { d, salvar: async () => ({ bytes: await doc.save(), paginas: doc.getPageCount(), art: entrou, artFora: fora }) };
}

/**
 * Gera o PDF do documento. Com o arquivo da ART, tenta anexá-lo; se o resultado passar de
 * `limite` (ou o arquivo não puder ser lido), o documento sai sem o anexo e diz isso numa página.
 */
export async function gerarPdfDocumento(m: ModeloDocumento, art: ArquivoArt | null = null, limite = TAMANHO_MAX_DOCUMENTO): Promise<DocumentoPdf> {
  let r = await comUltimaFolhaCheia((ajustes) => desenhar(m, art, null, ajustes));
  if (art && r.bytes.length > limite) r = await comUltimaFolhaCheia((ajustes) => desenhar(m, art, "GRANDE", ajustes));
  return { ...r, nomeArquivo: m.nomeArquivo };
}
