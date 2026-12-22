/**
 * Frivo IA no app: o "Antes de começar" da OS, montado por regras a partir dos registros do banco (nada inventado).
 * No máximo 3 linhas, uma por assunto, nesta ordem:
 *  1. cliente: reclamação aberta (Ocorrências) ou chamado aberto do cliente em outra OS do local;
 *  2. pendente: ocorrência aberta (parado, impedimento, atenção), equipamento que ficou parado ou em atenção na última
 *     visita, visita desta atividade encerrada como "Não concluída", recado da última visita;
 *  3. medição: item fora da faixa ou marcado em atenção na última visita de um equipamento da OS;
 *  4. visita: havendo o "Atendimento anterior", é ele (a data e o título, sem repetir o resumo; o toque abre o cartão);
 *     sem ele, a última visita concluída no local (data e o que foi feito).
 * Sem nenhum fato, sem bloco. O texto livre perde telefone, e-mail e valor em reais (perfil técnico).
 * Fase 4: cada linha leva onde conferir o registro (`conferir`: a OS e a visita, ou Ocorrências do local).
 * Servidor: lib/tecnico/antes-de-comecar-server.ts. Tela: components/tecnico/antes-de-comecar.tsx.
 */
import { dataCurta } from "@/lib/tecnico/continuidade";

export type AssuntoAntes = "cliente" | "pendente" | "medicao" | "visita";

export interface LinhaAntes {
  assunto: AssuntoAntes;
  /** O texto da linha: "Reclamação aberta em 10/12: ar não gela" (o que vem antes do primeiro ": " é o rótulo) */
  texto: string;
  /** Só na linha da última visita: a atividade (a tela abre o "Atendimento anterior" quando é a mesma) */
  atividadeId?: string;
  /**
   * PR2: o texto livre que não coube (cortado com "…"), inteiro até MAX_LIVRE_IA, com o rótulo e o sufixo da linha. É o
   * único texto que vai ao modelo, para ele escrever curto. Ausente = a linha já cabe e fica como está
   */
  longo?: { rotulo: string; texto: string; sufixo: string };
  /** PR2: o texto livre foi encurtado pelo modelo (só na resposta da rota; a tela não marca nada) */
  curtoIa?: true;
  /**
   * Fase 4: onde conferir o registro da linha ("OS-4401, visita de 10/12", "Ocorrências do local, OS-4401"). A tela
   * mostra "Onde ver: …" embaixo. Com "(mais N)", é o do primeiro. Ausente = o fato não tem OS ligada
   */
  conferir?: string;
}

/** O que o retrato do app leva (ausente = retrato antigo ou módulo desligado; sem linhas o servidor manda null) */
export interface AntesDeComecarRetrato { linhas: LinhaAntes[] }

export const MAX_LINHAS_ANTES = 3;
/** Até onde o texto livre vai numa linha (o resto vira "…", no fim de uma palavra) */
export const MAX_TEXTO_LIVRE = 90;
/** Até onde o texto livre longo vai ao modelo (o resto não entra no pedido) */
export const MAX_LIVRE_IA = 600;

export type TipoOcorrenciaPendente = "PARADO" | "IMPEDIMENTO" | "ATENCAO";

/** Os fatos que o servidor achou (todas as datas em ISO) */
export interface FatosAntes {
  /** `os`: o número da OS onde o fato foi registrado (o caminho para conferir; ausente = sem OS ligada) */
  reclamacoes: { descricao: string; data: string; os?: string | null }[];
  chamados: { numero: string; descricao: string; abertoEm: string; os?: string | null }[];
  ocorrencias: { tipo: TipoOcorrenciaPendente; descricao: string; data: string; equipamento: string | null; os?: string | null }[];
  /** Os equipamentos da última visita no local que ficaram parados, em atenção ou com uma necessidade anotada */
  situacoes: { equipamento: string; situacao: "PARADO" | "COM_RESTRICAO" | null; necessidade: string | null; data: string; os?: string | null }[];
  naoConcluida: { motivo: string; observacao: string | null; data: string } | null;
  /** O recado da última visita no local (só quando não é a do "Atendimento anterior", que já mostra o recado) */
  recado: { texto: string; data: string; os?: string | null } | null;
  medicoes: { equipamento: string; item: string; valor: number | null; unidade: string | null; foraDaFaixa: boolean; data: string; os?: string | null }[];
  ultimaVisita: { atividadeId: string; data: string; titulo: string; resumo: string | null; os?: string | null } | null;
}

export const SEM_FATOS: FatosAntes = { reclamacoes: [], chamados: [], ocorrencias: [], situacoes: [], naoConcluida: null, recado: null, medicoes: [], ultimaVisita: null };

const EMAIL = /[\w.+-]+@[\w-]+(?:\.[\w-]+)+/g;
// Telefone com separador ("(11) 97777-6666", "11 3333 4444", "+55 11 97777-6666") ou só os 10 ou 11 dígitos
const TELEFONE = /(?:\+?55[\s-]?)?(?:\(\d{2}\)|\b\d{2})[\s-]?9?\d{4}[\s-]\d{4}\b|\b\d{10,11}\b/g;
const REAIS = /R\$\s?\d[\d.]*(?:,\d{1,2})?/gi;

/** O texto livre sem telefone, e-mail e valor em reais, numa linha só e sem sobras de pontuação */
export function limparTexto(t: string | null | undefined): string {
  return (t ?? "")
    .replace(EMAIL, " ").replace(TELEFONE, " ").replace(REAIS, " ")
    .replace(/\s+/g, " ")
    .replace(/\s+([,.;:)])/g, "$1")
    .replace(/([(:])\s*[,.;:]+/g, "$1")
    .replace(/\(\s*\)/g, "")
    .replace(/(?:[,;:]\s*){2,}/g, ", ")
    .replace(/^[\s,.;:–-]+|[\s,;:–-]+$/g, "")
    .trim();
}

/** Corta no fim de uma palavra, com "…" (o texto curto fica como está) */
export function curto(t: string, max = MAX_TEXTO_LIVRE): string {
  if (t.length <= max) return t;
  const corte = t.slice(0, max);
  const espaco = corte.lastIndexOf(" ");
  return `${(espaco > max * 0.6 ? corte.slice(0, espaco) : corte).replace(/[\s,.;:–-]+$/, "")}…`;
}

/** O rótulo da linha e o texto livre inteiro (já limpo; vazio = nada a dizer) */
interface Peca { rotulo: string; livre: string; conferir?: string }
const peca = (rotulo: string, t: string | null | undefined, conferir?: string | null): Peca => ({ rotulo, livre: limparTexto(t), ...(conferir && { conferir }) });
/** Fase 4: onde conferir. Ocorrência: a tela de Ocorrências do local (e a OS, se tem); o resto: a OS e a visita */
const naOcorrencia = (os: string | null | undefined) => `Ocorrências do local${os ? `, ${os}` : ""}`;
const naVisita = (os: string | null | undefined, data: string, oQue = "visita") => (os ? `${os}, ${oQue} de ${dataCurta(data)}` : null);
/** " (mais 2)" quando há mais do mesmo assunto */
const mais = (n: number) => (n > 0 ? ` (mais ${n})` : "");

/**
 * A linha da peça: "Rótulo: texto" (o texto livre cortado em MAX_TEXTO_LIVRE), ou só o rótulo sem texto. O texto que
 * precisou ser cortado vai também inteiro em `longo` (até MAX_LIVRE_IA): é o único que o modelo pode encurtar (PR2)
 */
function linhaDa(assunto: AssuntoAntes, p: Peca, sufixo = "", extra: Pick<LinhaAntes, "atividadeId"> = {}): LinhaAntes {
  const texto = (p.livre ? `${p.rotulo}: ${curto(p.livre)}` : p.rotulo) + sufixo;
  return {
    assunto, texto, ...extra, ...(p.livre.length > MAX_TEXTO_LIVRE && { longo: { rotulo: p.rotulo, texto: p.livre.slice(0, MAX_LIVRE_IA), sufixo } }),
    ...(p.conferir && { conferir: p.conferir }),
  };
}

const numero = (v: number) => v.toLocaleString("pt-BR", { maximumFractionDigits: 2 });

function linhaCliente(f: FatosAntes): LinhaAntes | null {
  const total = f.reclamacoes.length + f.chamados.length;
  const r = f.reclamacoes[0];
  if (r) return linhaDa("cliente", peca(`Reclamação aberta em ${dataCurta(r.data)}`, r.descricao, naOcorrencia(r.os)), mais(total - 1));
  const c = f.chamados[0];
  if (c) return linhaDa("cliente", peca(`Chamado ${c.numero} aberto em ${dataCurta(c.abertoEm)}`, c.descricao, c.os), mais(total - 1));
  return null;
}

const ORDEM_OCORRENCIA: Record<TipoOcorrenciaPendente, number> = { PARADO: 0, IMPEDIMENTO: 1, ATENCAO: 2 };

function pecaOcorrencia(o: FatosAntes["ocorrencias"][number]): Peca {
  const d = dataCurta(o.data);
  if (o.tipo === "IMPEDIMENTO") return peca(`Impedimento em ${d}`, o.descricao, naOcorrencia(o.os));
  const estado = o.tipo === "PARADO" ? "parado" : "em atenção";
  return peca(o.equipamento ? `${o.equipamento} ${estado} desde ${d}` : `${o.tipo === "PARADO" ? "Equipamento parado" : "Atenção"} desde ${d}`, o.descricao, naOcorrencia(o.os));
}

function pecaSituacao(s: FatosAntes["situacoes"][number]): Peca {
  const d = dataCurta(s.data);
  const rotulo = s.situacao === "PARADO" ? `${s.equipamento} ficou parado em ${d}`
    : s.situacao === "COM_RESTRICAO" ? `${s.equipamento} ficou em atenção em ${d}` : `${s.equipamento}, ${d}`;
  return peca(rotulo, s.necessidade, naVisita(s.os, s.data));
}

function linhaPendente(f: FatosAntes): LinhaAntes | null {
  const ocorrencias = [...f.ocorrencias].sort((a, b) => ORDEM_OCORRENCIA[a.tipo] - ORDEM_OCORRENCIA[b.tipo]);
  // A situação sem estado e sem necessidade não diz nada
  const situacoes = f.situacoes.filter((s) => s.situacao || limparTexto(s.necessidade))
    .sort((a, b) => (a.situacao === "PARADO" ? 0 : a.situacao ? 1 : 2) - (b.situacao === "PARADO" ? 0 : b.situacao ? 1 : 2));
  const pecas = [
    ...ocorrencias.map(pecaOcorrencia),
    ...situacoes.map(pecaSituacao),
    ...(f.naoConcluida ? [peca(`Visita de ${dataCurta(f.naoConcluida.data)} não concluída`, [f.naoConcluida.motivo, f.naoConcluida.observacao].filter(Boolean).join(", "))] : []),
    ...(f.recado && limparTexto(f.recado.texto) ? [peca(`Recado de ${dataCurta(f.recado.data)}`, f.recado.texto, naVisita(f.recado.os, f.recado.data))] : []),
  ];
  return pecas.length ? linhaDa("pendente", pecas[0], mais(pecas.length - 1)) : null;
}

function linhaMedicao(f: FatosAntes): LinhaAntes | null {
  // Fora da faixa (com o número) antes do marcado em atenção
  const ms = [...f.medicoes].sort((a, b) => Number(b.foraDaFaixa) - Number(a.foraDaFaixa));
  const m = ms[0];
  if (!m) return null;
  const leitura = m.foraDaFaixa
    ? `${m.item}${m.valor != null ? ` ${numero(m.valor)}${m.unidade ? ` ${m.unidade}` : ""}` : ""} fora da faixa`
    : `${m.item} em atenção`;
  // Sem texto livre: o nome do item e o número vêm do cadastro (o modelo não mexe)
  const conferir = naVisita(m.os, m.data, "checklist");
  return { assunto: "medicao", texto: `${m.equipamento}, ${dataCurta(m.data)}: ${leitura}${mais(ms.length - 1)}`, ...(conferir && { conferir }) };
}

function linhaVisita(f: FatosAntes, anteriorId: string | null): LinhaAntes | null {
  const v = f.ultimaVisita;
  if (!v) return null;
  const rotulo = `Última visita em ${dataCurta(v.data)}`;
  // A mesma do "Atendimento anterior": só o que foi (o resumo está no cartão, que o toque abre)
  return linhaDa("visita", peca(rotulo, v.atividadeId === anteriorId ? v.titulo : v.resumo || v.titulo, v.os), "", { atividadeId: v.atividadeId });
}

/** As linhas do bloco, na ordem dos assuntos, no máximo 3. `anteriorId`: a atividade do "Atendimento anterior" */
export function montarLinhas(f: FatosAntes, anteriorId: string | null): LinhaAntes[] {
  return [linhaCliente(f), linhaPendente(f), linhaMedicao(f), linhaVisita(f, anteriorId)]
    .filter((l): l is LinhaAntes => !!l)
    .slice(0, MAX_LINHAS_ANTES);
}

/* ───────── PR2: o modelo só encurta o texto livre longo ───────── */

/** As linhas com texto livre cortado: só elas vão ao modelo */
export const linhasLongas = (linhas: readonly LinhaAntes[]) => linhas.filter((l) => !!l.longo);

/**
 * A marca das linhas (FNV-1a de 32 bits, igual no servidor e no aparelho): o texto curto guardado no aparelho só vale
 * para as MESMAS linhas (algo mudou no local, a marca muda e o aparelho pede de novo)
 */
export function marcaDasLinhas(linhas: readonly LinhaAntes[]): string {
  const s = JSON.stringify(linhas.map((l) => [l.assunto, l.texto, l.atividadeId ?? "", l.longo?.texto ?? ""]));
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193); }
  return (h >>> 0).toString(36);
}

/**
 * O texto curto que o modelo devolveu para um item, conferido: uma linha, sem telefone, e-mail nem valor, sem
 * exclamação nem tratamento ("você"), sem aspas em volta e cabendo na linha. Fora disso: null (fica o texto da regra).
 */
export function curtoValido(t: string | null | undefined): string | null {
  const limpo = limparTexto((t ?? "").replace(/\s*\n[\s\S]*$/, "").replace(/^["'“”«»\s]+|["'“”«»\s]+$/g, "")).replace(/[.;,]+$/, "");
  if (limpo.length < 3 || limpo.length > MAX_TEXTO_LIVRE) return null;
  // (o \b do JavaScript não conhece letra acentuada: "você" precisa da fronteira por letra)
  if (/[!?]|(?<!\p{L})voc[eê](?!\p{L})|\p{Extended_Pictographic}|<\/?dados>|(?<!\p{L})IA(?!\p{L})/iu.test(limpo)) return null;
  return limpo;
}

/** As linhas com os textos curtos no lugar do texto cortado (na ordem de `linhasLongas`; null = fica o da regra) */
export function aplicarCurtos(linhas: readonly LinhaAntes[], curtos: readonly (string | null)[]): LinhaAntes[] {
  let i = 0;
  return linhas.map((l) => {
    if (!l.longo) return l;
    const c = curtoValido(curtos[i++]);
    if (!c) return l;
    const { longo, ...resto } = l;
    return { ...resto, texto: `${longo.rotulo}: ${c}${longo.sufixo}`, curtoIa: true };
  });
}

/** O rótulo (antes do primeiro ": ") e o resto, para a tela pôr o rótulo em negrito */
export function partesDaLinha(texto: string): { rotulo: string; resto: string | null } {
  const i = texto.indexOf(": ");
  return i < 0 ? { rotulo: texto, resto: null } : { rotulo: texto.slice(0, i), resto: texto.slice(i + 2) };
}

/** O bloco aparece antes de iniciar e com a OS em andamento (concluída ou cancelada, não) */
export const antesNaTela = (status: string) => status === "AGENDADA" || status === "EM_ANDAMENTO";

/** O evento que a linha da última visita dispara para abrir o "Atendimento anterior" (components/tecnico/continuidade) */
export const EVENTO_ABRIR_ANTERIOR = "frivo:abrir-atendimento-anterior";
