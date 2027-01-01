/**
 * RELATÓRIO DA ATIVIDADE em PDF, no servidor (pdf-lib: a mesma maquinaria do documento do PMOC; cabe numa função da
 * Vercel). O mesmo conteúdo da página pública: equipamentos atendidos com o checklist e as medições (com a faixa
 * esperada e o "fora do esperado"), fotos antes/depois, serviços extras, fotos do serviço, materiais usados, a
 * execução e as assinaturas (técnico e cliente, quando o cliente já confirmou).
 *
 * Fotos (teste de campo 05/12, PR R1): cada uma é reduzida no servidor (lib/pdf/fotos-pdf › reduzirFoto: 800 px,
 * ~60 KB, orientação do celular aplicada) antes de entrar. As de cada equipamento saem em faixas ("Antes do
 * serviço", "Depois do serviço", demais), a foto inteira e proporcional, a linha de fotos nunca partida entre
 * páginas e o título do equipamento nunca sozinho no fim da folha. Teto por QUANTIDADE (`maxFotos`) e, na entrega
 * direta sem armazenamento, também em BYTES das fotos reduzidas (`maxBytesFotos`). Passou do teto: divisão justa
 * (todo equipamento leva pelo menos uma de antes e uma de depois) e o aviso em destaque no topo da primeira página,
 * com quantas ficaram de fora. Nunca corta calado. A foto que não abre fica de fora e entra na mesma conta.
 *
 * R4 (teste de campo 05/12): com o `conteudo` (lib/relatorio-os/conteudo-atividade, o mesmo da página), o título é o
 * do tipo de serviço, a capa traz o documento rotulado (CPF ou CNPJ), a localização e só as horas reais; depois vêm o
 * resumo no topo, as seções do modelo (vistoria, higienização), a conclusão e, no fim, a verificação (código, endereço
 * clicável e o QR em vetor que abre o original).
 *
 * Revisão do relatório ao cliente (REL-4453), o mesmo da página: o tempo em serviço (lib/relatorio-os/horas: só o total parado, nunca o motivo); a tabela do resumo
 * NUMERADA, com o checklist igual em todos numa linha só ("Em todos os 32"); o equipamento com o número, a sala, as
 * exceções do checklist e as fotos (sem repetir a identificação, a situação, o que precisa e as observações, que já
 * estão na tabela); as fotos 3 por linha, em pé preenchendo a célula 3:4 (encostadas embaixo, onde fica a marca
 * d'água) e sem fundo cinza nas laterais; e a "Execução técnica" com o serviço, a equipe e quem acompanhou.
 */
import { formatarDocumento } from "@/lib/documento";
import { PDFDocument, StandardFonts, clip, endPath, popGraphicsState, pushGraphicsState, rectangle, type PDFImage, type RGB } from "pdf-lib";
import QRCode from "qrcode";
import { formatarData, formatarInstante, formatarMoeda } from "@/lib/utils";
import { textoFaixa } from "@/lib/checklist/faixas";
import { ROTULO_STATUS } from "@/lib/execucao/pendencias";
import { C, Desenho, MARGEM, TOPO_CONTEUDO, cor } from "@/lib/pdf/desenho";
import { status } from "@/lib/ui/tokens";
import { LADO_MINIATURA_PDF, desenharMiniatura, embutirMiniatura } from "@/lib/pdf/miniatura-equipamento";
import { embutirFoto } from "@/lib/pdf/imagem";
import { bytesDeDataUrl, escolherNoTeto, reduzirParaPdf, type LerBytesFoto } from "@/lib/pdf/fotos-pdf";
import { TITULO_FOTOS_GERAIS, emLinhas, faixasDeFotos, faixasLadoALado, legendaNaFaixa, type FaixaFotos } from "@/lib/relatorio-os/fotos";
import type { AdicionalRelatorio, AssinaturaColetada, BlocoEquipamento, FotoRelatorio, GrupoChecklist, RelatorioOsDados } from "@/lib/relatorio-os/dados";
import type { SecoesLigadas } from "@/lib/relatorio-os/config";
import { alturaResponsavelTecnico, desenharResponsavelTecnico } from "@/lib/pdf/responsavel-tecnico";
import { linhasContrato, responsavelTecnico, type ContratoDaOs } from "@/lib/relatorio-os/responsavel-tecnico";
import type { PmocDaOs } from "@/lib/pmoc-rt-relatorio";
import type { ExecutorRelatorio } from "@/lib/relatorio-os/executado-por";
import { identificacaoEquipamento, resumoTemEncontrado, tituloDoEquipamento, type ConteudoAtividade, type LinhaResumo } from "@/lib/relatorio-os/conteudo-atividade";
import { ROTULO_TEMPO_EM_SERVICO, textoHora, textoTempoEmServico } from "@/lib/relatorio-os/horas";
import { rotuloComum, textoItensComuns } from "@/lib/relatorio-os/checklist-comum";
import { ROTULO_SITUACAO, type SituacaoEquipamento } from "@/lib/relatorio-os/situacao";
import { textoDoTecnico } from "@/lib/relatorio-os/texto-atividade";
import { CAMPOS_PRODUTO_APLICADO } from "@/lib/relatorio-os/modelos";
import type { PessoaQueAtendeu } from "@/lib/relatorio-os/quem-atendeu";
import { alturaQuemAtendeu, desenharQuemAtendeu, type QuemAtendeuPdf } from "@/lib/pdf/quem-atendeu";
import type { AssinaturaRt } from "@/lib/relatorio-os/revisao-rt";

/** Teto de fotos do PDF guardado no armazenamento: a visita grande do teste de campo (99 fotos) cabe com folga */
export const MAX_FOTOS_PDF = 400;
/** Teto das fotos REDUZIDAS quando o PDF vai direto na resposta (sem armazenamento: a resposta vai até 4,5 MB) */
export const MAX_BYTES_FOTOS = 3_500_000;

export interface DadosRelatorioAtividadePdf {
  empresa: { nome: string; nomeFantasia?: string | null; cnpj?: string | null; telefone?: string | null; email?: string | null };
  os: {
    numero: string; criadoEm: Date | string; dataConclusao?: Date | string | null; cliente: { nome: string; nomeFantasia?: string | null }; unidade?: { nome: string } | null;
    /** R15: o contrato e o plano PMOC da OS (com a ART e o RT), na capa como na página */
    contrato?: ContratoDaOs | null; pmoc?: PmocDaOs | null;
  };
  atividade: {
    titulo: string; tipoOs?: { nome: string } | null; tecnico?: { nome: string } | null; tecnicosEquipe?: { tecnico: { nome: string } }[];
    /** R18: quando concluiu (o "Responsável técnico" sem o "Executado por") */
    concluidaEm?: Date | string | null;
    dataAgendada?: Date | string | null; duracaoMin?: number | null; observacao?: string | null; relatorioTexto?: string | null; resumo?: string | null;
    /** O veículo da visita (seção "Equipe, técnicos e veículo") */
    veiculo?: string | null;
  };
  equipamentos: BlocoEquipamento[];
  adicionais: AdicionalRelatorio[];
  fotosServico: FotoRelatorio[];
  /** As respostas do formulário da atividade (sem equipamento), como na página (24/12: faltavam no PDF) */
  formulario?: GrupoChecklist[];
  materiais: { descricao: string; quantidade: number; unidade: string; equipamento: string | null }[];
  aceite: { nome: string | null; assinatura: string | null; confirmadoEm: Date | string | null; noLocal: boolean } | null;
  /** R1 "Executado por" (assinatura congelada). R18: dá o "Responsável técnico" quando a OS não tem RT */
  executadoPor?: ExecutorRelatorio[];
  /**
   * R4: o conteúdo já decidido, o MESMO da página do link (lib/relatorio-os/conteudo-atividade, sem os blocos: os
   * equipamentos já vêm como o documento mostra). Ausente: o PDF de antes (título "Relatório de atividade")
   */
  conteudo?: ConteudoAtividade | null;
  /** O modelo exige responsável técnico: a revisão assinada por ele fecha o documento */
  revisaoRt?: AssinaturaRt | null;
  /** R4: o código de verificação e o endereço completo do original (o link do relatório), que vira o QR */
  verificacao?: { codigo: string; url: string | null } | null;
  /**
   * Anotação 07/12: "Quem atendeu" (foto, nome e função de cada presente), no lugar da linha "Equipe". `fotos`: a foto
   * de perfil redonda (data URL PNG) de quem tem uma; `equipe`: o nome da equipe da atividade
   */
  quemAtendeu?: { pessoas: PessoaQueAtendeu[]; fotos: Record<string, string>; equipe: string | null; fotoEquipe?: string | null } | null;
  /** As seções ligadas em Configurações › Impressão da OS (lib/relatorio-os/config). Ausente: todas ligadas */
  secoes?: SecoesLigadas | null;
  /** O formulário da atividade (respostas e fotos que não são de um equipamento) */
  geral?: { checklist: GrupoChecklist[]; fotos: FotoRelatorio[] } | null;
  /** As assinaturas colhidas nos formulários da visita */
  assinaturasColetadas?: AssinaturaNoPdf[];
  numero: string;
  geradoEm: Date;
}

export type AssinaturaNoPdf = Pick<AssinaturaColetada, "rotulo" | "url"> & Partial<Pick<AssinaturaColetada, "nome" | "data">>;

/** A seção sai? Sem as seções na entrada, todas saem */
const ve = (x: Pick<DadosRelatorioAtividadePdf, "secoes">, s: keyof SecoesLigadas) => x.secoes?.[s] ?? true;

/**
 * A visita só com o que está ligado, ANTES de contar e escolher as fotos: a foto de seção desligada não ocupa o teto nem
 * entra no aviso das que ficaram de fora. As mesmas regras da página (components/relatorio/relatorio-os-documento).
 */
function conformeSecoes(x: DadosRelatorioAtividadePdf): DadosRelatorioAtividadePdf {
  if (!x.secoes) return x;
  const comFotos = ve(x, "fotos"), comChecklist = ve(x, "equipamentos");
  const fotos = (f: FotoRelatorio[]) => (comFotos ? f : []);
  return {
    ...x,
    equipamentos: comChecklist || comFotos
      ? x.equipamentos.map((b) => ({ ...b, fotos: fotos(b.fotos), ...(!comChecklist && { checklist: [], checklistTipo: [], observacoes: [] }) }))
      : [],
    adicionais: ve(x, "adicionais") ? x.adicionais.map((a) => ({ ...a, fotos: fotos(a.fotos) })) : [],
    fotosServico: fotos(x.fotosServico),
    geral: ve(x, "checklistGeral") && x.geral ? { checklist: x.geral.checklist, fotos: fotos(x.geral.fotos) } : null,
    assinaturasColetadas: ve(x, "assinaturas") ? x.assinaturasColetadas : [],
    quemAtendeu: ve(x, "equipe") ? x.quemAtendeu : null,
  };
}

/** O que é da OS inteira, já conforme as seções: vazio não sai */
export interface GeralDaOsNoPdf {
  previsto: string | null;
  totais: { servicos: number; produtos: number; total: number } | null;
  /** As que não são de uma visita (a aprovação do cliente) */
  assinaturas: AssinaturaNoPdf[];
}

/** Do relatório da OS (os dados da página) para o PDF, conforme as seções ligadas. Quem nunca salvou a tela segue sem os previstos e as assinaturas, como o PDF sempre saiu */
export function geralDaOsNoPdf(d: Pick<RelatorioOsDados, "previstoVinculado" | "totais" | "secoes" | "assinaturas">, secoes: SecoesLigadas | null | undefined, telaSalva = true): GeralDaOsNoPdf {
  const x = { secoes };
  const dasVisitas = new Set(d.secoes.flatMap((s) => s.assinaturas.map((a) => a.url)));
  return {
    previsto: telaSalva && ve(x, "previstoVinculado") ? d.previstoVinculado?.aviso ?? null : null,
    totais: ve(x, "totais") ? d.totais ?? null : null,
    assinaturas: telaSalva && ve(x, "assinaturas") ? d.assinaturas.coletadas.filter((a) => !dasVisitas.has(a.url)) : [],
  };
}

export interface OpcoesPdfAtividade {
  /** Teto de fotos (padrão MAX_FOTOS_PDF) */
  maxFotos?: number;
  /** Teto em bytes das fotos reduzidas (só na entrega direta); sem ele, só a quantidade conta */
  maxBytesFotos?: number;
  /** Os bytes originais da foto (padrão: o data URL da `url`) */
  lerFoto?: LerBytesFoto<FotoRelatorio>;
  /** Fotos já reduzidas (gerar de novo com outro teto não reduz outra vez) */
  reduzidas?: Map<FotoRelatorio, Uint8Array | null>;
}

/** A conta das fotos: quantas havia, quantas entraram, quantas ficaram de fora (teto ou não abriram) e quantas não abriram */
export interface ContagemFotos { total: number; noPdf: number; foraDoPdf: number; naoAbriram: number }

const num = (n: number, casas = 3) => n.toLocaleString("pt-BR", { maximumFractionDigits: casas });
/** A fonte padrão do PDF não tem o Δ: "ΔT" vira "delta T" */
export const semDelta = (t: string) => t.replace(/Δ/g, "delta ");

/** O resultado de um item do checklist como vai na tabela */
export function resultadoItem(it: BlocoEquipamento["checklistTipo"][number]["itens"][number]): string {
  if (it.status) return ROTULO_STATUS[it.status];
  if (!it.medicao) return "-";
  const base = `${num(it.medicao.valor)}${it.medicao.unidade ? ` ${it.medicao.unidade}` : ""}`;
  const faixa = it.medicao.faixa ? textoFaixa(it.medicao.faixa, it.medicao.unidade) : null;
  if (!faixa) return base;
  return it.medicao.fora ? `${base} - FORA DO ESPERADO (${faixa})` : `${base} (esperado ${faixa})`;
}

/** Nome do arquivo baixado: "Relatório REL-12 - OS-1301.pdf" */
/** DOC-70: sem relatório registrado o número é o da OS, e ele não se repete ("Relatório OS-1180", não "… OS-1180 - OS-1180") */
export const tituloArquivoRelatorio = (numero: string, osNumero: string) => (numero === osNumero ? `Relatório ${numero}` : `Relatório ${numero} - ${osNumero}`);
export const nomeArquivoRelatorio = (numero: string, osNumero: string) => `${tituloArquivoRelatorio(numero, osNumero)}.pdf`.replace(/[\\/:*?"<>|]/g, "-");

/* ───────── Fotos: reduzir, escolher (teto + divisão justa) e embutir ───────── */

type FotoPdf = FotoRelatorio & { img: PDFImage };

/** Os grupos da divisão justa: cada equipamento, cada serviço extra, as fotos do serviço e as do formulário da atividade */
const gruposDeFotos = (x: DadosRelatorioAtividadePdf) => [...x.equipamentos.map((b) => b.fotos), ...x.adicionais.map((a) => a.fotos), x.fotosServico, x.geral?.fotos ?? []];

async function prepararFotos(doc: PDFDocument, grupos: FotoRelatorio[][], op: OpcoesPdfAtividade): Promise<{ grupos: FotoPdf[][]; contagem: ContagemFotos }> {
  const reduzidas = op.reduzidas ?? new Map<FotoRelatorio, Uint8Array | null>();
  const faltam = [...new Set(grupos.flat())].filter((f) => !reduzidas.has(f));
  const novas = await reduzirParaPdf(faltam, op.lerFoto ?? ((f) => bytesDeDataUrl(f.url)));
  faltam.forEach((f, i) => reduzidas.set(f, novas[i]));

  const abertas = grupos.map((g) => g.filter((f) => reduzidas.get(f)));
  const total = grupos.reduce((s, g) => s + g.length, 0);
  // Entrega direta: o teto é também o tamanho da resposta (diminui a quantidade até as fotos reduzidas caberem)
  const escolha = escolherNoTeto(abertas, (f) => reduzidas.get(f)!.length, op.maxFotos ?? MAX_FOTOS_PDF, op.maxBytesFotos);

  let noPdf = 0;
  const prontos: FotoPdf[][] = [];
  for (const g of escolha.grupos) {
    const linha: FotoPdf[] = [];
    for (const f of g) {
      const img = await doc.embedJpg(reduzidas.get(f)!).catch(() => null);
      if (img) { linha.push({ ...f, img }); noPdf++; }
    }
    prontos.push(linha);
  }
  return { grupos: prontos, contagem: { total, noPdf, foraDoPdf: total - noPdf, naoAbriram: total - abertas.flat().length } };
}

/** O aviso em destaque no topo da primeira página quando alguma foto ficou de fora (nunca corta calado) */
export function textoAvisoFotos(c: ContagemFotos): [string, string] | null {
  if (c.foraDoPdf <= 0) return null;
  return [
    c.foraDoPdf === 1 ? "1 foto ficou de fora deste PDF." : `${c.foraDoPdf} fotos ficaram de fora deste PDF.`,
    `O PDF traz ${c.noPdf} de ${c.total}. Todas as fotos estão no link do relatório.`,
  ];
}

function avisoFotos(d: Desenho, c: ContagemFotos) {
  const aviso = textoAvisoFotos(c);
  if (!aviso) return;
  const altura = 40;
  d.caixa(MARGEM, d.y, d.util, altura, C.atrasadoClaro, C.atrasado);
  d.escrever(d.caber(aviso[0], d.util - 20, 11, d.negrito), MARGEM + 10, d.y + 8, { tamanho: 11, fonte: d.negrito, cor: C.atrasado });
  d.escrever(d.caber(aviso[1], d.util - 20, 9), MARGEM + 10, d.y + 24, { tamanho: 9, cor: C.texto });
  d.y += altura + 14;
}

/* ───────── Grade de fotos ───────── */

/** 3 por linha, como no Field e na página; a grade pequena (as fotos gerais da OS, até 60) leva 6, como na página */
const POR_LINHA = 3, POR_LINHA_PEQUENA = 6, VAO = 8, ALTURA_TITULO_FAIXA = 16;
/** O título de seção (Desenho.secao), o tamanho do relato e quantas linhas do fim dele descem junto com o fecho */
const ALTURA_SECAO = 36, TAM_TEXTO = 9.5, LINHAS_COM_O_FECHO = 2;
/** A linha do técnico e a do cliente (com a assinatura colhida, a altura dela acima da linha) */
const alturaAssinaturas = (assinatura: unknown) => (assinatura ? 116 : 110);
/**
 * A altura máxima da foto em pé (24/12): três fileiras com os títulos das faixas cabem na folha. Com o 3:4 inteiro a
 * terceira passava por poucos pontos e cada folha saía com um terço em branco (18 equipamentos: 76 folhas).
 */
export const ALTURA_MAX_FOTO = 211;
const larguraFoto = (d: Desenho, n = POR_LINHA) => (d.util - VAO * (n - 1)) / n;

/**
 * A CÉLULA de cada foto na grade: a largura da coluna. Em pé, o retrato 3:4 preenchido, até ALTURA_MAX_FOTO (o que passa é
 * cortada em cima: a marca d'água fica embaixo); deitada, inteira na proporção dela. Sem moldura nem fundo.
 */
export function tamanhoNaGrade(largura: number, img: { width: number; height: number }): { w: number; h: number } {
  return { w: largura, h: img.height >= img.width ? Math.min(largura * (4 / 3), ALTURA_MAX_FOTO) : (largura * img.height) / img.width };
}

/** A foto dentro da célula: cobre a célula (encostada embaixo) e o que sobra é recortado */
function desenharNaCelula(d: Desenho, img: PDFImage, x: number, yTopo: number, w: number, h: number) {
  const esc = Math.max(w / img.width, h / img.height);
  const iw = img.width * esc, ih = img.height * esc;
  const base = d.altura - yTopo - h;
  d.pagina.pushOperators(pushGraphicsState(), rectangle(x, base, w, h), clip(), endPath());
  d.pagina.drawImage(img, { x: x + (w - iw) / 2, y: base, width: iw, height: ih });
  d.pagina.pushOperators(popGraphicsState());
}
const LEGENDA = 10, RESPIRO = 8;

/** A altura de uma linha de fotos: a da foto mais alta mais a legenda (as fotos saem alinhadas pelo topo) */
export function alturaLinha(largura: number, linha: { img: { width: number; height: number }; legenda: string | null; linhas?: number }[]): number {
  return Math.max(...linha.map((f) => tamanhoNaGrade(largura, f.img).h + (f.legenda ? 4 + LEGENDA * (f.linhas ?? 1) : 0))) + RESPIRO;
}
/** A legenda inteira, quebrada na largura da foto (até 4 linhas; acima disso, a última termina em reticências) */
const MAX_LINHAS_LEGENDA = 4;
function linhasDaLegenda(d: Desenho, f: FotoPdf, largura: number): string[] {
  const legenda = legendaNaFaixa(f);
  if (!legenda) return [];
  const todas = d.linhas(legenda.replace(/\s+/g, " "), largura, 7.5);
  if (todas.length <= MAX_LINHAS_LEGENDA) return todas;
  return [...todas.slice(0, MAX_LINHAS_LEGENDA - 1), d.caber(todas.slice(MAX_LINHAS_LEGENDA - 1).join(" "), largura, 7.5)];
}
const alturaDaLinha = (d: Desenho, linha: FotoPdf[], n = POR_LINHA) =>
  alturaLinha(larguraFoto(d, n), linha.map((f) => ({ img: f.img, legenda: legendaNaFaixa(f), linhas: linhasDaLegenda(d, f, larguraFoto(d, n)).length })));
const alturaPrimeiraLinha = (d: Desenho, fotos: FotoPdf[], n = POR_LINHA) => (fotos.length ? alturaDaLinha(d, fotos.slice(0, n), n) : 0);

/**
 * Fotos em linhas de `n` (3; 6 na grade pequena), cada linha inteira na mesma folha. Todas ALINHADAS PELO TOPO (ponta
 * do R1): a deitada ao lado de uma em pé não fica com um vão em branco em cima; a moldura e a legenda acompanham cada foto.
 */
function gradeFotos(d: Desenho, fotos: FotoPdf[], n = POR_LINHA) {
  for (const linha of emLinhas(fotos, n)) {
    const total = alturaDaLinha(d, linha, n);
    d.garantir(total);
    fotosNaAltura(d, linha, d.y, n);
    d.y += total;
  }
}
/** As fotos de uma linha, na altura `y`, a partir da coluna `coluna` */
function fotosNaAltura(d: Desenho, fotos: FotoPdf[], y: number, n = POR_LINHA, coluna = 0) {
  const l = larguraFoto(d, n);
  fotos.forEach((f, k) => {
    const esq = MARGEM + (coluna + k) * (l + VAO);
    const { w, h } = tamanhoNaGrade(l, f.img);
    desenharNaCelula(d, f.img, esq, y, w, h);
    linhasDaLegenda(d, f, l).forEach((t, i) => d.escrever(t, esq, y + h + 4 + i * LEGENDA, { tamanho: 7.5, cor: C.apoio }));
  });
}

const TAM_TITULO_FAIXA = 9.5, LINHA_TITULO_FAIXA = 12;
/** A quantidade ao lado do título, mais leve: "(3)" */
const contagemDaFaixa = (f: FaixaFotos) => `(${f.fotos.length})`;
/** O título da faixa quebrado nas colunas que ela ocupa, com a quantidade na última linha (nunca cortado) */
function linhasDoTitulo(d: Desenho, f: FaixaFotos, colunas: number): string[] {
  const largura = larguraFoto(d) * colunas + VAO * (colunas - 1) - d.normal.widthOfTextAtSize(contagemDaFaixa(f), TAM_TITULO_FAIXA) - 4;
  return d.linhas(f.titulo, largura, TAM_TITULO_FAIXA, d.negrito);
}
/** Quantas das 3 colunas a faixa ocupa: sozinha na linha, todas; ao lado de outra, uma por foto */
const colunasDaFaixa = (f: FaixaFotos, linha: FaixaFotos[]) => (linha.length > 1 ? f.fotos.length : POR_LINHA);
const alturaDosTitulos = (d: Desenho, linha: FaixaFotos[]) =>
  ALTURA_TITULO_FAIXA + LINHA_TITULO_FAIXA * (Math.max(1, ...linha.map((f) => linhasDoTitulo(d, f, colunasDaFaixa(f, linha)).length)) - 1);
const fotosDaLinha = (linha: FaixaFotos[]) => linha.flatMap((f) => f.fotos as FotoPdf[]);
/** Os títulos e a primeira linha de fotos: o que não se separa */
const alturaInicioDaLinha = (d: Desenho, linha: FaixaFotos[]) => alturaDosTitulos(d, linha) + alturaPrimeiraLinha(d, fotosDaLinha(linha));

/**
 * As fotos do equipamento em faixas: "Antes do serviço (3)", "Depois do serviço (3)" e as demais; o título nunca
 * sozinho. Faixas curtas (uma ou duas fotos) dividem a linha, cada uma com o seu título em cima das suas fotos.
 */
function faixasEquipamento(d: Desenho, fotos: FotoPdf[]) {
  for (const linha of faixasLadoALado(faixasDeFotos(fotos), POR_LINHA)) {
    const juntas = linha.length > 1, titulos = alturaDosTitulos(d, linha);
    d.garantir(alturaInicioDaLinha(d, linha));
    let coluna = 0;
    for (const faixa of linha) {
      const esq = MARGEM + coluna * (larguraFoto(d) + VAO), colunas = colunasDaFaixa(faixa, linha);
      const titulo = linhasDoTitulo(d, faixa, colunas);
      titulo.forEach((t, i) => d.escrever(t, esq, d.y + i * LINHA_TITULO_FAIXA, { tamanho: TAM_TITULO_FAIXA, fonte: d.negrito }));
      const fim = titulo[titulo.length - 1] ?? "";
      d.escrever(contagemDaFaixa(faixa), esq + d.negrito.widthOfTextAtSize(d.limpo(fim), TAM_TITULO_FAIXA) + 4, d.y + Math.max(0, titulo.length - 1) * LINHA_TITULO_FAIXA, { tamanho: TAM_TITULO_FAIXA, cor: C.apoio });
      // Lado a lado, as fotos entram logo depois do título delas (a ordem de leitura do arquivo)
      if (juntas) fotosNaAltura(d, faixa.fotos as FotoPdf[], d.y + titulos, POR_LINHA, coluna);
      coluna += colunas;
    }
    d.y += titulos;
    if (juntas) d.y += alturaPrimeiraLinha(d, fotosDaLinha(linha));
    else gradeFotos(d, linha[0].fotos as FotoPdf[]);
  }
}

/* ───────── Seções ───────── */

/** O título do documento: pelo tipo de serviço (R4); sem o conteúdo, o de antes */
const tituloPdf = (x: DadosRelatorioAtividadePdf) => x.conteudo?.titulo ?? "Relatório de atividade";

/**
 * DOC-72: quantas colunas na grade da capa: 3 ou 4, a que deixa menos vagas na última linha; no empate, 4 (com 10
 * campos, 3 colunas deixavam um campo sozinho numa 4ª linha; 4 colunas fecham em 4 + 4 + 2)
 */
export function colunasDaCapa(n: number): 3 | 4 {
  const vagas = (c: number) => (c - (n % c)) % c;
  return vagas(3) < vagas(4) ? 3 : 4;
}

/** R4: os campos da capa. Cliente com o documento rotulado (CPF ou CNPJ), o LOCAL atendido e só as horas reais */
function camposCapa(x: DadosRelatorioAtividadePdf, c: ConteudoAtividade): { rotulo: string; valor: string }[] {
  const h = c.horas;
  const todos = [
    { rotulo: "Cliente", valor: x.os.cliente.nomeFantasia || x.os.cliente.nome },
    ...(c.documento.valor ? [{ rotulo: c.documento.rotulo, valor: c.documento.valor }] : []),
    { rotulo: "OS", valor: x.os.numero },
    ...(c.localizacao.nome || c.localizacao.endereco ? [{ rotulo: "Local", valor: [c.localizacao.nome, c.localizacao.endereco].filter(Boolean).join("\n") }] : []),
    ...(c.localizacao.responsavel ? [{ rotulo: "Contato responsável", valor: c.localizacao.responsavel }] : []),
    ...(h.dia ? [{ rotulo: "Data", valor: formatarData(h.dia) }] : []),
    ...(h.chegada ? [{ rotulo: "Chegada", valor: textoHora(h.chegada, h.dia) }] : []),
    ...(h.inicio ? [{ rotulo: "Início", valor: textoHora(h.inicio, h.dia) }] : []),
    ...(h.fim ? [{ rotulo: "Fim", valor: textoHora(h.fim, h.dia) }] : []),
    ...(textoTempoEmServico(h) ? [{ rotulo: ROTULO_TEMPO_EM_SERVICO, valor: textoTempoEmServico(h)! }] : []),
  ];
  // As seções desligadas não saem. A data da visita sai sempre, como no cabeçalho da página; "Horários e duração" esconde as horas
  const fora = new Set([
    ...(ve(x, "clienteLocal") ? [] : ["Cliente", c.documento.rotulo, "Local", "Contato responsável"]),
    ...(ve(x, "tempos") ? [] : ["Chegada", "Início", "Fim", ROTULO_TEMPO_EM_SERVICO]),
  ]);
  return todos.filter((f) => !fora.has(f.rotulo));
}

function capa(d: Desenho, x: DadosRelatorioAtividadePdf, n: string = x.numero) {
  d.escrever(d.caber(tituloPdf(x).toLocaleUpperCase("pt-BR"), d.util - 110, 16, d.negrito), MARGEM, d.y, { tamanho: 16, fonte: d.negrito });
  d.escrever(n, d.largura - MARGEM - d.negrito.widthOfTextAtSize(d.limpo(n), 12), d.y + 2, { tamanho: 12, fonte: d.negrito, cor: C.acento });
  d.y += 26;
  const e = x.empresa;
  d.paragrafo([e.nomeFantasia || e.nome, e.cnpj && `CNPJ ${formatarDocumento(e.cnpj)}`, e.telefone, e.email].filter(Boolean).join(" · "), { tamanho: 9, cor: C.apoio, depois: 10 });
  if (x.conteudo) {
    // R15: o contrato (e o plano PMOC, a ART e o RT) junto dos dados da visita, como na página
    // DOC-72: 3 ou 4 colunas, a que deixa a última linha mais cheia (em 3, com 10 campos, o "Fim" sobrava sozinho)
    const campos = [...camposCapa(x, x.conteudo), ...(ve(x, "clienteLocal") ? linhasContrato(x.os) : [])];
    d.campos(campos, { colunas: colunasDaCapa(campos.length) });
    return;
  }
  d.campos([
    { rotulo: "Cliente", valor: x.os.cliente.nomeFantasia || x.os.cliente.nome },
    { rotulo: "OS", valor: x.os.numero },
    { rotulo: "Local", valor: x.os.unidade?.nome ?? "-" },
    { rotulo: "Abertura", valor: formatarData(x.os.criadoEm) },
    { rotulo: "Conclusão", valor: x.os.dataConclusao ? formatarData(x.os.dataConclusao) : "-" },
    { rotulo: "Atividade", valor: [x.atividade.titulo, x.atividade.tipoOs?.nome].filter(Boolean).join(" · ") },
  ], { colunas: 3 });
}

const TAM_TABELA = 8.5;
/** O que vem logo depois do cabeçalho do equipamento: a altura que precisa caber junto com o título */
function alturaPrimeiroConteudo(d: Desenho, b: BlocoEquipamento, fotos: FotoPdf[], enxuto: boolean): number {
  if (b.checklistTipo.length || b.checklist.length) return 18 + TAM_TABELA * 1.35 * 2 + 7;
  if (!enxuto && b.observacoes.length) return 9 * 1.45;
  const [primeira] = faixasLadoALado(faixasDeFotos(fotos), POR_LINHA);
  return primeira ? alturaInicioDaLinha(d, primeira) : 0;
}

/** A cor da etiqueta da situação no cabeçalho (só o texto e a borda: discreta) */
const COR_SITUACAO_PDF: Record<SituacaoEquipamento, RGB> = { FUNCIONANDO: C.ok, COM_RESTRICAO: cor(status.atencao.texto), PARADO: C.atrasado };
const TAM_TITULO_EQ = 11.5, TAM_IDENT = 8.5, VAO_MINIATURA = 10, ESPACO_ENTRE_EQ = 14;

/**
 * O cabeçalho do equipamento (R4, pedido do Edione): a miniatura (foto do cadastro ou ícone do tipo) à esquerda; a
 * SALA como título, o setor menor ao lado e a situação como etiqueta discreta à direita; embaixo, a identificação
 * (tipo, capacidade, marca, modelo, TAG ou número de série, QR) e o que precisa. A unidade não se repete (está na capa).
 */
function cabecalhoEquipamento(d: Desenho, b: BlocoEquipamento, capa: PDFImage | null, medir = false): number {
  if (numeroDe.has(b)) return cabecalhoEnxuto(d, b, capa, numeroDe.get(b)!, medir);
  const xt = MARGEM + LADO_MINIATURA_PDF + VAO_MINIATURA, largura = d.util - LADO_MINIATURA_PDF - VAO_MINIATURA;
  const ident = d.linhas(semDelta(identificacaoEquipamento(b, { qr: true })), largura, TAM_IDENT);
  const precisa = b.necessidade ? d.linhas(`Precisa: ${b.necessidade}`, largura, TAM_IDENT, d.negrito) : [];
  const altura = Math.max(LADO_MINIATURA_PDF, 16 + (ident.length + precisa.length) * TAM_IDENT * 1.45) + 8;
  if (medir) return altura;

  const topo = d.y;
  desenharMiniatura(d, capa, b.icone, MARGEM, topo, LADO_MINIATURA_PDF);
  // A etiqueta da situação, à direita da linha do título
  let direita = MARGEM + d.util;
  if (b.situacao) {
    const t = ROTULO_SITUACAO[b.situacao], w = d.negrito.widthOfTextAtSize(t, 7.5) + 10;
    direita -= w;
    d.caixa(direita, topo + 1, w, 13, C.branco, COR_SITUACAO_PDF[b.situacao]);
    d.escrever(t, direita + 5, topo + 3.5, { tamanho: 7.5, fonte: d.negrito, cor: COR_SITUACAO_PDF[b.situacao] });
    direita -= 8;
  }
  const setor = b.local.principal ? b.local.complemento : null;
  const titulo = d.caber(tituloDoEquipamento(b), (direita - xt) * (setor ? 0.7 : 1), TAM_TITULO_EQ, d.negrito);
  d.escrever(titulo, xt, topo, { tamanho: TAM_TITULO_EQ, fonte: d.negrito });
  if (setor) {
    const xs = xt + d.negrito.widthOfTextAtSize(d.limpo(titulo), TAM_TITULO_EQ) + 6;
    d.escrever(d.caber(setor, Math.max(0, direita - xs), 8.5), xs, topo + 2.5, { tamanho: 8.5, cor: C.apoio });
  }
  d.y = topo + 16;
  d.paragrafo(ident.join("\n"), { tamanho: TAM_IDENT, cor: C.apoio, x: xt, largura, depois: 0 });
  if (precisa.length) d.paragrafo(precisa.join("\n"), { tamanho: TAM_IDENT, fonte: d.negrito, x: xt, largura, depois: 0 });
  d.y = topo + altura;
  return altura;
}

/** Com o conteúdo, o número de cada equipamento (o da tabela do resumo): o cabeçalho enxuto */
const numeroDe = new WeakMap<BlocoEquipamento, number>();
const LADO_NUMERO = 20;

/**
 * Revisão do relatório ao cliente: o cabeçalho ENXUTO (com o conteúdo). A tabela do resumo já diz a identificação, a
 * situação, o que foi encontrado e o que precisa; aqui só o número da tabela, a miniatura, a sala e o setor.
 */
function cabecalhoEnxuto(d: Desenho, b: BlocoEquipamento, capa: PDFImage | null, numero: number, medir: boolean): number {
  const altura = LADO_MINIATURA_PDF + 8;
  if (medir) return altura;
  const topo = d.y;
  const t = String(numero);
  d.caixa(MARGEM, topo + (LADO_MINIATURA_PDF - LADO_NUMERO) / 2, LADO_NUMERO, LADO_NUMERO, C.fundo, C.borda);
  d.escrever(t, MARGEM + (LADO_NUMERO - d.negrito.widthOfTextAtSize(t, 9)) / 2, topo + (LADO_MINIATURA_PDF - LADO_NUMERO) / 2 + 5.5, { tamanho: 9, fonte: d.negrito });
  const xm = MARGEM + LADO_NUMERO + 8;
  desenharMiniatura(d, capa, b.icone, xm, topo, LADO_MINIATURA_PDF);
  const xt = xm + LADO_MINIATURA_PDF + VAO_MINIATURA, largura = MARGEM + d.util - xt;
  const setor = b.local.principal ? b.local.complemento : null;
  const yTitulo = topo + (LADO_MINIATURA_PDF - TAM_TITULO_EQ) / 2 - 1;
  const titulo = d.caber(tituloDoEquipamento(b), largura * (setor ? 0.7 : 1), TAM_TITULO_EQ, d.negrito);
  d.escrever(titulo, xt, yTitulo, { tamanho: TAM_TITULO_EQ, fonte: d.negrito });
  if (setor) {
    const xs = xt + d.negrito.widthOfTextAtSize(d.limpo(titulo), TAM_TITULO_EQ) + 6;
    d.escrever(d.caber(setor, Math.max(0, MARGEM + d.util - xs), 8.5), xs, yTitulo + 2.5, { tamanho: 8.5, cor: C.apoio });
  }
  d.y = topo + altura;
  return altura;
}

const tabelaDoFormulario = (d: Desenho, g: GrupoChecklist) =>
  d.tabela([{ titulo: g.formulario, largura: d.util * 0.58 }, { titulo: "Resposta", largura: d.util * 0.42 }], g.itens.map((it) => [it.label, it.valor || "-"]), { tamanho: TAM_TABELA });

/** O destino do link da tabela do resumo: o mesmo equipamento em duas visitas tem um em cada (o número da parte do PDF) */
const parteDe = new WeakMap<DadosRelatorioAtividadePdf, number>();
const ancoraNoPdf = (x: DadosRelatorioAtividadePdf, id: string) => `eq-${parteDe.get(x) ?? 0}-${id}`;

function equipamentos(d: Desenho, x: DadosRelatorioAtividadePdf, fotos: FotoPdf[][], capas: (PDFImage | null)[], n: number) {
  const c = x.conteudo;
  // O cabeçalho enxuto conta com a tabela do resumo; sem ela, o bloco diz a identificação, a situação e o que precisa
  const enxuto = !!c && comTabela(x);
  if (c && enxuto) x.equipamentos.forEach((b, i) => numeroDe.set(b, c.numeros[b.id] ?? i + 1));
  // O título da seção nunca sozinho no fim da folha: desce junto com o cabeçalho e o começo do primeiro equipamento
  const primeiro = x.equipamentos[0];
  if (primeiro) d.garantir(ALTURA_SECAO + cabecalhoEquipamento(d, primeiro, capas[0], true) + alturaPrimeiroConteudo(d, primeiro, fotos[0], enxuto));
  d.secao(n, `Equipamentos atendidos (${x.equipamentos.length})`);
  // O checklist igual em todos saiu dos blocos: sem o resumo, sai aqui
  if (c?.checklistComum && !enxuto && ve(x, "equipamentos")) d.paragrafo(textoComum(c.checklistComum), { tamanho: 9.5, depois: 6 });
  x.equipamentos.forEach((b, i) => {
    // O cabeçalho do equipamento nunca fica sozinho no fim da folha: desce junto com o primeiro conteúdo. Entre um
    // equipamento e o outro, espaço e uma linha (sem caixa)
    const separador = i > 0 ? ESPACO_ENTRE_EQ : 0;
    d.garantir(separador + cabecalhoEquipamento(d, b, capas[i], true) + alturaPrimeiroConteudo(d, b, fotos[i], enxuto));
    if (i > 0 && d.y > TOPO_CONTEUDO + 1) {
      d.y += 2;
      d.reta(MARGEM, d.y, MARGEM + d.util, d.y, C.borda, 1);
      d.y += ESPACO_ENTRE_EQ - 2;
    }
    d.destino(ancoraNoPdf(x, b.id));
    cabecalhoEquipamento(d, b, capas[i]);
    for (const g of b.checklistTipo) {
      d.tabela([{ titulo: "Item", largura: d.util * 0.58 }, { titulo: "Resultado", largura: d.util * 0.42, negrito: true }],
        g.itens.map((it) => [semDelta(it.observacao ? `${it.texto}\nObs.: ${it.observacao}` : it.texto), resultadoItem(it)]), { tamanho: TAM_TABELA });
    }
    for (const g of b.checklist) tabelaDoFormulario(d, g);
    // Com o conteúdo, a observação do técnico já está na tabela do resumo ("Encontrado e o que precisa")
    if (!enxuto) for (const o of b.observacoes) d.paragrafo(`Observação: ${o}`, { tamanho: 9, depois: 4 });
    faixasEquipamento(d, fotos[i]);
    d.y += 8;
  });
}

/* ───────── R4: resumo no topo, seções do modelo, conclusão e verificação ───────── */

/** A célula "Encontrado e o que precisa": o texto do técnico, uma linha por achado, e o que o equipamento precisa */
export const celulaEncontrado = (l: LinhaResumo) => semDelta([...l.encontrado, ...(l.precisa ? [`Precisa: ${l.precisa}`] : [])].join("\n"));

/** A tabela do resumo, um equipamento por linha: precisa do resumo e dos equipamentos ligados */
const comTabela = (x: DadosRelatorioAtividadePdf) => ve(x, "resultado") && ve(x, "equipamentos");
const textoComum = (c: NonNullable<ConteudoAtividade["checklistComum"]>) => `${rotuloComum(c)}: ${semDelta(textoItensComuns(c))}`;

/**
 * O RESUMO NO TOPO (o mesmo da página): a linha de totais (sem zeros), o escopo, o checklist igual em todos ("Em todos
 * os 32") e a tabela NUMERADA com uma linha por equipamento (com defeito primeiro; com mais de um setor, uma tabela por
 * setor, com o nome dele em cima). O número é o do equipamento mais abaixo; com mais de um, a sala leva a ele no toque
 */
function resumoTopo(d: Desenho, x: DadosRelatorioAtividadePdf, c: ConteudoAtividade, n: number, resumoOs: string | null): boolean {
  if (!ve(x, "resultado")) return false;
  const tabela = comTabela(x);
  if (!(resumoOs || c.contagem || c.escopo || (tabela && (c.checklistComum || c.linhas.length)))) return false;
  d.secao(n, "Resumo");
  if (resumoOs) d.paragrafo(semDelta(resumoOs), { tamanho: 10, depois: 6 });
  if (c.contagem) d.paragrafo(c.contagem, { tamanho: 10.5, fonte: d.negrito, depois: 2 });
  if (c.escopo) d.paragrafo(c.escopo, { tamanho: 9, cor: C.apoio, depois: 2 });
  if (tabela && c.checklistComum) d.paragrafo(textoComum(c.checklistComum), { tamanho: 9.5, depois: 2 });
  d.y += 6;
  if (!tabela) return true;
  const sit = c.mostrarSituacao;
  const agrupado = c.grupos.some((g) => g.setor);
  // DOC-72: sem a coluna "Encontrado e o que precisa" quando nenhuma linha tem texto
  const comEncontrado = resumoTemEncontrado(c.linhas);
  const pesos = [0.22, 0.95, 1.25, ...(sit ? [0.55] : []), ...(comEncontrado ? [1.6] : [])];
  const soma = pesos.reduce((s, p) => s + p, 0);
  const titulos = ["Nº", "Sala / ambiente", "Equipamento", ...(sit ? ["Situação"] : []), ...(comEncontrado ? ["Encontrado e o que precisa"] : [])];
  const colunas = titulos.map((t, i) => ({ titulo: t, largura: (d.util * pesos[i]) / soma, negrito: i <= 1 }));
  for (const g of c.grupos) {
    if (agrupado) {
      // O nome do setor desce junto com o cabeçalho e a primeira linha da tabela
      d.garantir(16 + 18 + TAM_TABELA * 1.35 * 3);
      d.paragrafo((g.setor ?? "Sem setor informado").toLocaleUpperCase("pt-BR"), { tamanho: 8.5, fonte: d.negrito, cor: C.apoio, depois: 3 });
    }
    d.tabela(colunas, g.linhas.map((l) => [
      String(c.numeros[l.id] ?? ""),
      // R16: o QR do equipamento embaixo da sala (dois "Auditório" no mesmo bloco se distinguem por ele)
      [l.sala ?? "Ambiente não informado", !agrupado && l.setor, l.qr].filter(Boolean).join("\n"),
      semDelta(l.equipamento),
      ...(sit ? [l.situacao ? ROTULO_SITUACAO[l.situacao] : ""] : []),
      ...(comEncontrado ? [celulaEncontrado(l)] : []),
    ]), { tamanho: TAM_TABELA, ...(c.linhas.length > 1 && { links: g.linhas.map((l) => [null, `#${ancoraNoPdf(x, l.id)}`]) }) });
  }
  return true;
}

/** No fim da "Execução técnica": só a observação geral do técnico (o que o app monta já está no resumo) */
const ROTULO_OBSERVACAO = "Observação do técnico";

/** R12: o "Produto aplicado" (nome, fabricante, registro Anvisa) e o método, como na página */
function higienizacao(d: Desenho, c: ConteudoAtividade, n: number): boolean {
  const h = c.higienizacao;
  if (!h) return false;
  d.secao(n, "Produto aplicado");
  const campos = CAMPOS_PRODUTO_APLICADO.filter((x) => h[x.campo]).map((x) => ({ rotulo: x.rotulo, valor: h[x.campo]! }));
  if (campos.length) d.campos(campos, { colunas: 3 });
  if (h.metodo) {
    d.paragrafo("Método", { tamanho: 9, fonte: d.negrito, cor: C.apoio, depois: 2 });
    d.paragrafo(h.metodo, { tamanho: 9.5, depois: 6 });
  }
  return true;
}

/** A conclusão e o próximo passo: os do escritório; em branco, os automáticos das situações (R13) */
function conclusao(d: Desenho, c: ConteudoAtividade, n: number): boolean {
  if (!c.conclusao) return false;
  d.secao(n, "Conclusão");
  if (c.conclusao.texto) d.paragrafo(c.conclusao.texto, { tamanho: 9.5, depois: 6 });
  if (c.conclusao.proximoPasso) d.paragrafo(`Próximo passo: ${c.conclusao.proximoPasso}`, { tamanho: 9.5, fonte: d.negrito, depois: 6 });
  return true;
}

/** Os módulos do QR (null quando o texto não cabe num QR) */
function modulosQr(texto: string): { size: number; get(l: number, c: number): number } | null {
  try { return QRCode.create(texto, { errorCorrectionLevel: "M" }).modules; } catch { return null; }
}

/**
 * O bloco de verificação: o QR que abre o original (o link do relatório), o código e o endereço clicável. O QR é
 * desenhado em vetor (quadradinhos), nítido em qualquer impressão e sem entrar na conta das fotos.
 */
function verificacaoPdf(d: Desenho, v: NonNullable<DadosRelatorioAtividadePdf["verificacao"]>) {
  const qr = v.url ? modulosQr(v.url) : null;
  const lado = qr ? 72 : 0;
  const esq = MARGEM + (qr ? lado + 14 : 0), largura = d.util - (esq - MARGEM);
  d.garantir(Math.max(lado, 54) + 16);
  d.y += 8;
  const topo = d.y;
  if (qr) {
    const m = lado / qr.size;
    for (let l = 0; l < qr.size; l++) for (let c = 0; c < qr.size; c++) if (qr.get(l, c)) d.caixa(MARGEM + c * m, topo + l * m, m + 0.05, m + 0.05, C.texto);
    if (v.url) d.link(MARGEM, topo, lado, lado, v.url);
  }
  d.escrever("Confira o original", esq, topo + 2, { tamanho: 9, fonte: d.negrito });
  d.escrever(`Código de verificação ${v.codigo}`, esq, topo + 16, { tamanho: 10, fonte: d.negrito, cor: C.acento });
  if (v.url) {
    const t = d.caber(v.url, largura, 7.5);
    d.escrever(t, esq, topo + 32, { tamanho: 7.5, cor: C.acento });
    d.link(esq, topo + 30, Math.min(largura, d.normal.widthOfTextAtSize(t, 7.5)), 11, v.url);
    d.escrever(qr ? "Leia o QR ou abra o endereço: o relatório original tem o mesmo código." : "Abra o endereço: o relatório original tem o mesmo código.", esq, topo + 44, { tamanho: 7.5, cor: C.apoio });
  }
  d.y = topo + Math.max(lado, 54) + 8;
}

/** O relatório da atividade em PDF (uma visita). */
export async function gerarRelatorioAtividadePdf(x: DadosRelatorioAtividadePdf, op: OpcoesPdfAtividade = {}): Promise<{ bytes: Uint8Array; nomeArquivo: string; fotos: ContagemFotos }> {
  return gerarRelatorioPdf([x], { numero: x.numero, aceite: x.aceite, verificacao: x.verificacao ?? null }, op);
}

/** Relatório único (e): o que vale para a OS inteira, uma vez no fim (o aceite é um por OS; o QR abre o relatório da OS) */
export interface FechoRelatorioOs {
  numero: string;
  /** O número de cada parte na OS e o total de atividades, como nas seções da página ("Atividade 2 de 3") */
  secoes?: { numeros: number[]; total: number };
  aceite: DadosRelatorioAtividadePdf["aceite"];
  verificacao: DadosRelatorioAtividadePdf["verificacao"];
  /** O Resumo da OS, no alto da primeira visita, como na página (24/12: faltava no PDF) */
  resumoOs?: string | null;
  /** Os equipamentos da OS que não foram atendidos, depois da última visita, como na página (24/12: faltavam no PDF) */
  naoAtendidos?: string[];
  /** O que foi pedido (a "Descrição do serviço" da página), no alto da primeira visita */
  descricao?: string | null;
  /** As observações da OS e do relatório, depois da última visita */
  observacoes?: string[];
  /** Os previstos (no topo), os valores e as assinaturas da OS (no fim), conforme as seções */
  geral?: GeralDaOsNoPdf | null;
}

/**
 * Relatório único (e): o PDF do relatório da OS, um só. Cada atividade concluída é uma seção (a partir de uma folha
 * nova), com a capa dela (data, horas, local), os equipamentos, as fotos, os materiais e a execução técnica com o
 * responsável daquela visita. O aceite do cliente (um por OS, confirma o relatório inteiro) e a verificação saem uma
 * vez, no fim. O teto de fotos vale para o PDF inteiro.
 */
export async function gerarRelatorioOsPdf(partes: DadosRelatorioAtividadePdf[], fecho: FechoRelatorioOs, op: OpcoesPdfAtividade = {}): Promise<{ bytes: Uint8Array; nomeArquivo: string; fotos: ContagemFotos }> {
  if (!partes.length) throw new Error("O relatório da OS ainda não tem atividade concluída.");
  return gerarRelatorioPdf(partes, fecho, op);
}

/** O título da faixa de cada seção no PDF da OS: "Atividade 2 de 3 · Coordenação · 20/12/2026" */
export function tituloDaVisita(x: DadosRelatorioAtividadePdf, numero: number, total: number): string {
  const dia = x.conteudo?.horas.dia ?? x.atividade.concluidaEm ?? null;
  return [`Atividade ${numero} de ${total}`, x.atividade.titulo || x.atividade.tipoOs?.nome, dia ? formatarData(dia) : null].filter(Boolean).join(" · ");
}

async function gerarRelatorioPdf(entradas: DadosRelatorioAtividadePdf[], fechoOs: FechoRelatorioOs, op: OpcoesPdfAtividade): Promise<{ bytes: Uint8Array; nomeArquivo: string; fotos: ContagemFotos }> {
  const xs = entradas.map(conformeSecoes);
  const x0 = xs[0];
  const varias = xs.length > 1;
  const pdf = await PDFDocument.create();
  pdf.setTitle(tituloArquivoRelatorio(fechoOs.numero, x0.os.numero));
  pdf.setProducer("Frivo");
  const normal = await pdf.embedFont(StandardFonts.Helvetica);
  const negrito = await pdf.embedFont(StandardFonts.HelveticaBold);
  const d = new Desenho(pdf, normal, negrito, {
    empresa: x0.empresa.nomeFantasia || x0.empresa.nome, titulo: varias ? `Relatório ${fechoOs.numero}` : `${tituloPdf(x0)} ${x0.numero}`, geradoEm: formatarData(x0.geradoEm, "dd/MM/yyyy 'às' HH:mm"),
  });
  // As fotos são escolhidas ANTES de desenhar, de todas as visitas juntas (o teto é do PDF): o aviso do que ficou de
  // fora vai no topo da primeira página
  const gruposDe = xs.map(gruposDeFotos);
  const { grupos: todos, contagem } = await prepararFotos(pdf, gruposDe.flat(), op);
  // R4: a miniatura do cabeçalho de cada equipamento (a foto do cadastro; sem ela, o ícone do tipo). Fora da conta das fotos
  const lerCapa = op.lerFoto ?? ((f: FotoRelatorio) => bytesDeDataUrl(f.url));
  d.novaPagina();
  avisoFotos(d, contagem);
  let ini = 0;
  for (let i = 0; i < xs.length; i++) {
    const x = xs[i];
    parteDe.set(x, i);
    const grupos = todos.slice(ini, ini + gruposDe[i].length);
    ini += gruposDe[i].length;
    const ultima = i === xs.length - 1;
    if (i > 0) d.novaPagina();
    if (varias || (fechoOs.secoes?.total ?? 1) > 1) d.paragrafo(tituloDaVisita(x, fechoOs.secoes?.numeros[i] ?? i + 1, fechoOs.secoes?.total ?? xs.length), { tamanho: 9, cor: C.apoio, depois: 6 });
    await visita(pdf, d, x, grupos, lerCapa, ultima ? fechoOs.aceite : null, ultima ? fechoOs.verificacao ?? null : null, varias ? fechoOs.numero : x.numero,
      {
        previsto: i === 0 ? fechoOs.geral?.previsto ?? null : null, fim: ultima ? fechoOs.geral ?? null : null,
        resumo: i === 0 ? fechoOs.resumoOs?.trim() || null : null, descricao: i === 0 ? fechoOs.descricao?.trim() || null : null,
        naoAtendidos: ultima ? fechoOs.naoAtendidos ?? [] : [], observacoes: ultima ? fechoOs.observacoes ?? [] : [],
      });
  }

  d.rodapes(d.paginas.length);
  d.ligarDestinos();
  return { bytes: await pdf.save(), nomeArquivo: nomeArquivoRelatorio(fechoOs.numero, x0.os.numero), fotos: contagem };
}

/** Os valores da OS inteira (já conforme as seções). Devolve o próximo número de seção */
function geralDaOs(d: Desenho, g: GeralDaOsNoPdf, n: number): number {
  if (g.totais) {
    d.secao(n++, "Valores da OS");
    d.campos([{ rotulo: "Serviços", valor: formatarMoeda(g.totais.servicos) }, { rotulo: "Produtos", valor: formatarMoeda(g.totais.produtos) }, { rotulo: "Total", valor: formatarMoeda(g.totais.total) }], { colunas: 3 });
  }
  return n;
}

const ALTURA_COLHIDA = 42;
/** As assinaturas colhidas nos formulários e a aprovação do cliente, 3 por linha, com o nome do campo embaixo */
async function assinaturasColhidas(pdf: PDFDocument, d: Desenho, todas: AssinaturaNoPdf[], n: number): Promise<number> {
  const prontas = (await Promise.all(todas.map(async (a) => ({ a, img: await embutirFoto(pdf, a.url) })))).filter((p) => p.img);
  if (!prontas.length) return n;
  const largura = larguraFoto(d), altura = ALTURA_COLHIDA + 40;
  d.garantir(ALTURA_SECAO + altura);
  d.secao(n, "Assinaturas");
  for (const linha of emLinhas(prontas, POR_LINHA)) {
    d.garantir(altura);
    linha.forEach(({ a, img }, k) => {
      const x = MARGEM + k * (largura + VAO), esc = Math.min(largura / img!.width, ALTURA_COLHIDA / img!.height);
      d.pagina.drawImage(img!, { x, y: d.altura - d.y - ALTURA_COLHIDA, width: img!.width * esc, height: img!.height * esc });
      const textos = [a.nome, a.rotulo, a.data && formatarData(a.data, "dd/MM/yyyy 'às' HH:mm")].filter((t): t is string => !!t);
      textos.forEach((t, i) => d.escrever(d.caber(t, largura, 8), x, d.y + ALTURA_COLHIDA + 4 + i * 11, { tamanho: 8, ...(i > 0 && { cor: C.apoio }) }));
    });
    d.y += altura;
  }
  return n + 1;
}

/**
 * Uma visita: a capa, o resumo e as seções do modelo, os equipamentos, os serviços extras, as fotos do serviço, os
 * materiais e a execução técnica com o fecho (o responsável técnico; o cliente e a verificação só quando vierem)
 */
async function visita(
  pdf: PDFDocument, d: Desenho, x: DadosRelatorioAtividadePdf, grupos: FotoPdf[][], lerCapa: LerBytesFoto<FotoRelatorio>,
  aceite: DadosRelatorioAtividadePdf["aceite"], verificacao: DadosRelatorioAtividadePdf["verificacao"] | null, numero: string,
  /** O que é da OS e não da visita */
  daOs: { previsto: string | null; fim: GeralDaOsNoPdf | null; resumo: string | null; descricao: string | null; naoAtendidos: string[]; observacoes: string[] },
) {
  const c = x.conteudo ?? null;
  const nEq = x.equipamentos.length, nAd = x.adicionais.length;
  const fotosEq = grupos.slice(0, nEq), fotosAd = grupos.slice(nEq, nEq + nAd), fotosServico = grupos[nEq + nAd], fotosGeral = grupos[nEq + nAd + 1];
  const capas = await Promise.all(x.equipamentos.map(async (b) => embutirMiniatura(pdf, b.fotoCadastro ? await lerCapa(b.fotoCadastro) : null)));

  capa(d, x, numero);
  if (daOs.descricao) {
    d.paragrafo("Descrição do serviço", { tamanho: 9, fonte: d.negrito, cor: C.apoio, depois: 2 });
    d.paragrafo(semDelta(daOs.descricao), { tamanho: 9.5, depois: 6 });
  }
  if (daOs.previsto) d.paragrafo(`Equipamentos: ${daOs.previsto}`, { tamanho: 9.5, fonte: d.negrito, cor: cor(status.atencao.texto), depois: 8 });
  let n = 1;
  // R4: o resumo no topo e as seções do modelo (vistoria, higienização) antes dos equipamentos, como na página
  if (c) {
    if (resumoTopo(d, x, c, n, daOs.resumo)) n++;
    if (higienizacao(d, c, n)) n++;
  }
  // OS sem equipamento (visita técnica, levantamento): sem a seção vazia, como na página
  if (x.equipamentos.length && (ve(x, "equipamentos") || ve(x, "fotos"))) equipamentos(d, x, fotosEq, capas, n++);

  if (x.adicionais.length) {
    const textoDe = (a: AdicionalRelatorio) => `${a.descricao}${a.equipamento ? ` · ${a.equipamento}` : ""}`;
    const altura = (i: number) => d.linhas(textoDe(x.adicionais[i]), d.util, 9.5).length * 9.5 * 1.45 + 4 + alturaPrimeiraLinha(d, fotosAd[i]);
    // O título da seção desce junto com o primeiro serviço
    d.garantir(ALTURA_SECAO + altura(0));
    d.secao(n++, "Serviço extra pedido na visita");
    x.adicionais.forEach((a, i) => {
      const texto = textoDe(a);
      d.garantir(altura(i));
      d.paragrafo(texto, { tamanho: 9.5, depois: 4 });
      gradeFotos(d, fotosAd[i]);
    });
  }
  if (x.formulario?.length) {
    d.garantir(ALTURA_SECAO + 18 + TAM_TABELA * 1.35 * 2 + 7);
    d.secao(n++, "Formulário da atividade");
    for (const g of x.formulario) tabelaDoFormulario(d, g);
  }
  if (fotosServico.length) {
    // O título da seção desce junto com a primeira linha de fotos
    d.garantir(36 + alturaPrimeiraLinha(d, fotosServico, POR_LINHA_PEQUENA));
    d.secao(n++, `${TITULO_FOTOS_GERAIS} (${fotosServico.length})`);
    gradeFotos(d, fotosServico, POR_LINHA_PEQUENA);
  }
  // As respostas e as fotos que não são de um equipamento, como na seção da atividade na página
  const respostas = x.geral?.checklist ?? [];
  if (respostas.length || fotosGeral.length) {
    if (!respostas.length) d.garantir(ALTURA_SECAO + alturaPrimeiraLinha(d, fotosGeral));
    d.secao(n++, "Formulário da atividade");
    for (const g of respostas) d.tabela([{ titulo: g.formulario, largura: d.util * 0.58 }, { titulo: "Resposta", largura: d.util * 0.42 }], g.itens.map((it) => [semDelta(it.label), semDelta(it.valor) || "-"]), { tamanho: TAM_TABELA });
    gradeFotos(d, fotosGeral);
  }
  if (x.materiais.length) {
    d.secao(n++, "Materiais usados");
    d.tabela([{ titulo: "Material", largura: d.util * 0.5 }, { titulo: "Equipamento", largura: d.util * 0.3 }, { titulo: "Quantidade", largura: d.util * 0.2, direita: true }],
      x.materiais.map((m) => [m.descricao, m.equipamento ?? "-", `${num(m.quantidade)} ${m.unidade}`]), { tamanho: 9 });
  }

  if (daOs.naoAtendidos.length) {
    d.garantir(ALTURA_SECAO + 9.5 * 1.45);
    d.secao(n++, `Equipamentos não atendidos (${daOs.naoAtendidos.length})`);
    for (const e of daOs.naoAtendidos) d.paragrafo(e, { tamanho: 9.5, depois: 2 });
    d.y += 8;
  }

  if (daOs.observacoes.length) {
    d.garantir(ALTURA_SECAO + 9.5 * 1.45);
    d.secao(n++, "Observações");
    for (const o of daOs.observacoes) d.paragrafo(semDelta(o), { tamanho: 9.5, depois: 4 });
  }

  if (c && conclusao(d, c, n)) n++;
  if (daOs.fim) n = geralDaOs(d, daOs.fim, n);
  n = await assinaturasColhidas(pdf, d, [...(x.assinaturasColetadas ?? []), ...(daOs.fim?.assinaturas ?? [])], n);
  const a = x.atividade;
  const equipe = (a.tecnicosEquipe ?? []).map((t) => t.tecnico.nome);
  // R4: com o conteúdo, as horas reais já estão na capa (nada de "Agendada para" como se fosse a hora feita) e o
  // relato, no resumo; sem ele, como antes. Revisão do relatório ao cliente: com o conteúdo, o serviço executado, a
  // equipe (nomes) e quem acompanhou no local, como na página
  const ex = c?.execucao;
  // Anotação 07/12: com as pessoas, o bloco "Quem atendeu" (foto, nome e função) no lugar da linha "Equipe"
  const pessoas = c ? x.quemAtendeu?.pessoas ?? [] : [];
  const comFoto = !!c?.fotoQuemAtendeu;
  const fotosPessoas = new Map<string, PDFImage>();
  if (comFoto) {
    await Promise.all(pessoas.map(async (p) => {
      const img = await embutirFoto(pdf, x.quemAtendeu?.fotos[p.tecnicoId] ?? null);
      if (img) fotosPessoas.set(p.tecnicoId, img);
    }));
  }
  const fotoEquipe = comFoto && pessoas.length ? await embutirFoto(pdf, x.quemAtendeu?.fotoEquipe ?? null) : null;
  const quem: QuemAtendeuPdf | null = pessoas.length ? { pessoas, equipe: x.quemAtendeu?.equipe ?? null, comFoto, fotos: fotosPessoas, fotoEquipe } : null;
  const campos = c ? [
    ...(ex?.servico ? [{ rotulo: "Serviço", valor: ex.servico }] : []),
    ...(ex?.equipe && !quem && ve(x, "equipe") ? [{ rotulo: "Equipe", valor: ex.equipe }] : []),
    ...(a.veiculo && ve(x, "equipe") ? [{ rotulo: "Veículo", valor: a.veiculo }] : []),
    ...(c.acompanhante ? [{ rotulo: "Acompanhou no local", valor: [c.acompanhante.nome, c.acompanhante.funcao].filter(Boolean).join(", ") }] : []),
  ] : [
    { rotulo: "Técnico", valor: a.tecnico?.nome ?? "-" },
    ...(equipe.length ? [{ rotulo: "Equipe", valor: equipe.join(", ") }] : []),
    // Sem o conteúdo: o agendado e a duração prevista só quando existem (nada de "-")
    ...(!c && a.dataAgendada ? [{ rotulo: "Agendada para", valor: formatarInstante(a.dataAgendada, "dd/MM/yyyy 'às' HH:mm") }] : []),
    ...(!c && a.duracaoMin ? [{ rotulo: "Duração prevista", valor: `${Math.floor(a.duracaoMin / 60)}h${String(a.duracaoMin % 60).padStart(2, "0")}` }] : []),
  ];
  // Com o conteúdo, só a observação geral do técnico (com o rótulo); sem ele, o texto de antes
  // O texto do técnico acompanha "Conclusão e próximo passo", como na página
  const texto = c ? (c.observacao && ve(x, "conclusao") ? `${ROTULO_OBSERVACAO}\n${c.observacao}` : "") : (textoDoTecnico(a) ?? (a.resumo ?? "").trim());
  const linhasTexto = texto ? d.linhas(texto, d.util, TAM_TEXTO) : [];
  // R18: o fecho é o "Responsável técnico" (a assinatura desenhada só a capturada) e, ao lado, o cliente quando já
  // confirmou; o código de verificação vem logo depois, com o QR
  const executores = x.executadoPor ?? [];
  // Sem "Assinaturas", o fecho fica só com quem executou ("Executado por"), sem o RT do contrato; sem as duas, não sai
  const comAssinaturas = ve(x, "assinaturas");
  const responsavel = responsavelTecnico({
    revisao: x.revisaoRt,
    contrato: comAssinaturas ? x.os.contrato : null, pmoc: comAssinaturas ? x.os.pmoc : null, executores, tecnico: comAssinaturas ? a.tecnico : null, concluidaEm: a.concluidaEm,
  });
  const [assinaturaResp, assinaturaCliente] = await Promise.all([embutirFoto(pdf, responsavel?.assinatura ?? null), aceite?.assinatura ? embutirFoto(pdf, aceite.assinatura) : null]);
  const meia = (d.util - 30) / 2;
  // O fecho nunca cai sozinho na última folha: a seção "Execução técnica" desce junto quando cabe numa folha; com
  // um relato longo, as últimas linhas dele descem junto
  const fecho = 12 + Math.max(alturaResponsavelTecnico(responsavel, assinaturaResp), aceite ? alturaAssinaturas(assinaturaCliente) : 0) + (verificacao ? 70 : 0);
  const alturaTexto = (nLinhas: number) => (nLinhas ? nLinhas * TAM_TEXTO * 1.45 + 6 : 0);
  d.manterJunto(ALTURA_SECAO + d.alturaCampos(campos, { colunas: 2 }) + alturaQuemAtendeu(d, quem) + alturaTexto(linhasTexto.length) + fecho);

  d.secao(n++, "Execução técnica");
  d.campos(campos, { colunas: 2 });
  desenharQuemAtendeu(d, quem);
  if (linhasTexto.length) {
    const cauda = linhasTexto.slice(-LINHAS_COM_O_FECHO);
    const corpo = linhasTexto.slice(0, linhasTexto.length - cauda.length);
    if (corpo.length) d.paragrafo(corpo.join("\n"), { tamanho: TAM_TEXTO });
    d.manterJunto(alturaTexto(cauda.length) + fecho);
    d.paragrafo(cauda.join("\n"), { tamanho: TAM_TEXTO, depois: 6 });
  }

  d.garantir(fecho - (verificacao ? 70 : 0));
  d.y += 12;
  const topoFecho = d.y;
  desenharResponsavelTecnico(d, responsavel, assinaturaResp, aceite ? meia : d.util);
  const fimResp = d.y;
  // O cliente (quando já confirmou, com a assinatura colhida no local), na metade direita
  if (aceite) {
    const xi = MARGEM + meia + 30;
    d.y = topoFecho + (assinaturaCliente ? 46 : 30);
    if (assinaturaCliente) {
      const esc = Math.min(meia / assinaturaCliente.width, 42 / assinaturaCliente.height);
      d.pagina.drawImage(assinaturaCliente, { x: xi + (meia - assinaturaCliente.width * esc) / 2, y: d.altura - d.y - 4, width: assinaturaCliente.width * esc, height: assinaturaCliente.height * esc });
    }
    d.y += 8;
    d.reta(xi, d.y, xi + meia, d.y, C.texto);
    d.escrever(d.caber(aceite.nome ?? "Cliente", meia, 9), xi, d.y + 4, { tamanho: 9 });
    const quando = aceite.confirmadoEm ? ` em ${formatarData(aceite.confirmadoEm, "dd/MM/yyyy 'às' HH:mm")}` : "";
    d.escrever(d.caber(`Cliente · ${aceite.noLocal ? "assinou no local" : "confirmou pelo link"}${quando}`, meia, 8), xi, d.y + 16, { tamanho: 8, cor: C.apoio });
    d.y += 30;
  }
  d.y = Math.max(d.y, fimResp);

  if (verificacao) verificacaoPdf(d, verificacao);
}
