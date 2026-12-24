/**
 * Frivo IA no celular do técnico, a parte PURA (roda no aparelho e no servidor):
 *  - responderDoAparelho: a pergunta do dia a dia (próxima visita, OS do dia, o que levar, endereço) respondida só com
 *    as listas que já estão guardadas no celular. Sem sinal, sem modelo e sem custo. Sobrou uma palavra que a regra não
 *    conhece (um cliente, um equipamento)? Devolve null e a pergunta segue para o servidor: a regra nunca chuta.
 *  - respostaCurta: o que cabe na tela e na voz; o resto fica em "Ver tudo".
 *  - textoDoModeloPode: elétrico, gás e pressão nunca saem com texto do modelo (só o trecho do manual).
 */
import { chaveDiaBR, horaBR } from "@/lib/fuso";
import { normalizarFala, numeroOsDaFala, periodoDaFala, semAcento } from "@/lib/ia/entender";
import { assuntoPerigoso } from "@/lib/manuais/regras";
import { oQueLevarNoDia, quantidadeComUnidade, type MaterialPrevisto } from "@/lib/tecnico/o-que-levar";

/* ───────── o formato da resposta ───────── */

/** Uma linha da resposta. `href` é sempre do próprio app (/tecnico?...) */
export interface LinhaCampo { rotulo: string; detalhe?: string; href?: string }
/** Trecho literal do manual da empresa (nunca escrito pelo modelo) */
export interface TrechoCampo { texto: string; fonte: string; href: string }

export interface RespostaCampo {
  resposta: string;
  linhas: LinhaCampo[];
  trechos?: TrechoCampo[];
  /** Avisos fixos (perigo, texto suspeito, número sem registro) */
  avisos?: string[];
  /** Respondido com o que está no celular: quando as listas foram baixadas (ms) */
  doAparelhoDe?: number | null;
}

export const hrefDaVisita = (atividadeId: string) => `/tecnico?ver=os&a=${encodeURIComponent(atividadeId)}`;

/** Até quantos caracteres a resposta mostra antes do "Ver tudo" */
export const MAX_RESPOSTA_CURTA = 220;

/** O começo da resposta, em frase inteira; `cortada` = há mais para ver */
export function respostaCurta(texto: string, max = MAX_RESPOSTA_CURTA): { curta: string; cortada: boolean } {
  const t = texto.trim();
  if (t.length <= max) return { curta: t, cortada: false };
  const corte = t.slice(0, max);
  const fim = Math.max(corte.lastIndexOf(". "), corte.lastIndexOf(".\n"), corte.lastIndexOf("\n"));
  return { curta: fim > max / 3 ? corte.slice(0, fim + 1).trim() : `${corte.replace(/\s+\S*$/, "")}…`, cortada: true };
}

/* ───────── elétrico, gás e pressão ───────── */

export const MSG_SO_MANUAL = "Sem trecho no manual sobre elétrica, fluido refrigerante ou pressão. Confira com o fabricante ou o responsável técnico.";
export const MSG_DO_MANUAL = "Trecho do manual abaixo, como o fabricante escreveu.";
export const MSG_SO_REGISTROS = "Registros abaixo. Elétrica, fluido refrigerante e pressão: siga só o manual do fabricante.";

const MEDIDA = /\b\d+(?:[.,]\d+)?\s?(?:psi|bar|kgf|v|volts?|amperes?|w|uf|mca|kpa|mmhg|microns?|g|gramas?|kg)\b/g;
const limpo = (s: string) => semAcento(s.toLowerCase()).replace(/\s+/g, " ");

/**
 * O texto do modelo pode aparecer? Pergunta sobre elétrico, gás ou pressão: nunca. Nas outras, só não aparece quando
 * a resposta traz um desses assuntos, ou uma medida, que não veio dos registros consultados.
 */
export function textoDoModeloPode(pergunta: string, resposta: string, dados: unknown[]): boolean {
  if (assuntoPerigoso(pergunta)) return false;
  const texto = limpo(resposta), fonte = limpo(JSON.stringify(dados));
  if (!assuntoPerigoso(resposta) && !texto.match(MEDIDA)) return true;
  if ((texto.match(MEDIDA) ?? []).some((m) => !fonte.replace(/\s/g, "").includes(m.replace(/\s/g, "")))) return false;
  return texto.split(/[^a-z0-9-]+/).filter((p) => p && assuntoPerigoso(p)).every((p) => fonte.includes(p));
}

/* ───────── sem dado que não é do app ───────── */

/** Telefone, e-mail, CPF/CNPJ e valor escritos no meio de um texto livre: o app não mostra */
export function semContatoNemValor(texto: string): string {
  return texto
    .replace(/[\w.+-]+@[\w-]+(?:\.[\w-]+)+/g, "[e-mail]")
    .replace(/\b\d{2}\.?\d{3}\.?\d{3}\/?\d{4}-?\d{2}\b|\b\d{3}\.\d{3}\.\d{3}-?\d{2}\b/g, "[documento]")
    .replace(/R\$\s?-?[\d.]+(?:,\d{1,2})?/g, "[valor]")
    .replace(/(?<![\d-])(?:\+?55\s?)?(?:\(\d{2}\)\s?|\d{2}\s)?9?\d{4}[-\s]\d{4}(?!\d)|(?<!\d)\d{2}9\d{8}(?!\d)/g, "[telefone]");
}

/* ───────── a resposta do aparelho ───────── */

/** O que a regra lê de cada OS guardada no celular (é o cartão do app, já sem o que a empresa esconde) */
export interface VisitaGuardada {
  atividadeId: string; osId: string; osNumero: string; titulo: string; tipoOs?: { nome: string } | null;
  status: string; hora: string | null; dia: string | null;
  cliente: string; unidade: string | null; endereco: string; materiais?: MaterialPrevisto[];
  /** Começada em outro dia e ainda aberta (o grupo "Parado" do Meu dia) */ deAntes?: boolean;
}

export interface GuardadoNoCelular {
  visitas: VisitaGuardada[];
  /** Até que dia (AAAA-MM-DD) as listas guardadas vão; de hoje até ele a regra responde, fora disso não */
  ateDia: string;
  /** Quando a lista de hoje e a dos próximos dias foram baixadas (ms) */
  hojeEm: number | null; agendaEm: number | null;
  /** A empresa usa "O que levar" no app */
  oQueLevar: boolean;
}

/**
 * Junta o que o app já tem: a lista do Meu dia e a Agenda. null = não há nada de hoje no celular (lista de outro dia, sem
 * a Agenda guardada): a regra não afirma nada. O servidor monta com as mesmas listas, lidas na hora.
 */
export function juntarListas(o: {
  hoje: string; oQueLevar: boolean;
  meuDia?: { dia: string | null; atividades: VisitaGuardada[]; anteriores: VisitaGuardada[]; em: number | null } | null;
  agenda?: { ate: string; dias: { dia: string; atividades: VisitaGuardada[] }[]; anteriores: VisitaGuardada[]; em: number | null } | null;
}): GuardadoNoCelular | null {
  const { hoje, agenda } = o;
  const agendaVale = !!agenda && agenda.ate >= hoje;
  const doDia = o.meuDia?.dia === hoje ? o.meuDia : null;
  if (!doDia && !agendaVale) return null;
  const parada = (v: VisitaGuardada) => ({ ...v, deAntes: true });
  const daAgenda = agendaVale ? agenda.dias : [];
  const deHoje = doDia ? [...doDia.anteriores.map(parada), ...doDia.atividades]
    : [...agenda!.anteriores.filter((v) => v.dia !== hoje).map(parada), ...daAgenda.filter((d) => d.dia === hoje).flatMap((d) => d.atividades)];
  const porId = new Map<string, VisitaGuardada>();
  for (const v of [...deHoje, ...daAgenda.filter((d) => d.dia > hoje).flatMap((d) => d.atividades)]) if (!porId.has(v.atividadeId)) porId.set(v.atividadeId, v);
  const agendaEm = agendaVale ? agenda.em : null;
  return { visitas: [...porId.values()], ateDia: agendaVale ? agenda.ate : hoje, hojeEm: doDia ? doDia.em : agendaEm, agendaEm, oQueLevar: o.oQueLevar };
}

const pad = (n: number) => String(n).padStart(2, "0");
const diaMes = (k: string) => k.split("-").reverse().slice(0, 2).join("/");
const SEMANA = ["domingo", "segunda", "terça", "quarta", "quinta", "sexta", "sábado"];
const somar = (k: string, n: number) => {
  const [a, m, d] = k.split("-").map(Number);
  const x = new Date(Date.UTC(a, m - 1, d + n));
  return `${x.getUTCFullYear()}-${pad(x.getUTCMonth() + 1)}-${pad(x.getUTCDate())}`;
};
/** "Hoje", "Amanhã" ou "Sexta, 02/01" */
function nomeDoDia(dia: string, hoje: string): string {
  if (dia === hoje) return "Hoje";
  if (dia === somar(hoje, 1)) return "Amanhã";
  const [a, m, d] = dia.split("-").map(Number);
  const s = SEMANA[new Date(Date.UTC(a, m - 1, d)).getUTCDay()];
  return `${s.charAt(0).toUpperCase()}${s.slice(1)}, ${diaMes(dia)}`;
}

/** As palavras que a regra conhece. Qualquer outra (o nome de um cliente, um equipamento) manda a pergunta ao servidor */
const CONHECIDAS = new Set((
  "a o as os e em de da do das dos na no nas nos um uma "
  + "para por com que qual quais quantos quantas onde aonde quando "
  + "eu me meu minha meus minhas "
  + "tem tenho ter vou ir vai devo preciso precisa posso esta estao ta e ver mostra mostrar lista "
  + "listar fala falar diz dizer sao ainda agora so la ai "
  + "proxima proximo proximas proximos primeira primeiro seguinte depois visita visitas servico servicos atendimento atendimentos agenda agendada agendadas marcada marcadas marcado "
  + "ordem ordens hora horas horario endereco enderecos fica rota local lugar cliente quem "
  + "levar levo carregar separar peca pecas material materiais falta faltam faltando pegar "
  + "numero dia fazer trabalho trabalhos pendente pendentes todas todos"
).split(" "));

const LEVAR = /\b(levar|levo|carregar|separar|pecas?|materiais|material)\b/;
const ENDERECO = /\b(enderecos?|onde fica|rota|onde e|aonde e)\b/;
const PROXIMA = /\b(proxim[ao]|primeir[ao]|seguinte|para onde|aonde (?:eu )?(?:vou|tenho))\b/;
const AGENDA = /\b(visitas?|servicos?|atendimentos?|agenda|trabalhos?|os|ordens|tenho|fazer|cliente)\b/;
const SO_ABERTAS = /\b(pendentes?|falta[mn]?|faltando|fazer)\b/;

const ENCERRADA = new Set(["CONCLUIDA", "CANCELADA"]);
const osDe = (n: string) => n.replace(/^os-?/i, "").replace(/^0+/, "");
const minuto = (v: VisitaGuardada) => (v.hora ? v.hora : "99:99");
const ordenar = (l: VisitaGuardada[]) => [...l].sort((a, b) => (a.dia ?? "").localeCompare(b.dia ?? "") || minuto(a).localeCompare(minuto(b)) || a.osNumero.localeCompare(b.osNumero, "pt-BR", { numeric: true }));
const lugar = (v: VisitaGuardada) => [v.cliente, v.unidade].filter(Boolean).join(", ") || v.titulo;

const linhaDaVisita = (v: VisitaGuardada, comDia: boolean): LinhaCampo => ({
  rotulo: [comDia && v.dia ? diaMes(v.dia) : null, v.hora ?? "Sem horário", lugar(v)].filter(Boolean).join(" · "),
  detalhe: [v.osNumero, v.tipoOs?.nome ?? v.titulo].filter(Boolean).join(" · "),
  href: hrefDaVisita(v.atividadeId),
});

/**
 * Responde com as listas do celular, ou null (a pergunta segue para o servidor, ou fica guardada até o sinal voltar).
 * `atividadeId` = a OS aberta no app: "o que levar" e "endereço", sem dia na pergunta, são os dela.
 */
export function responderDoAparelho(pergunta: string, g: GuardadoNoCelular, agora: Date, atividadeId?: string | null): RespostaCampo | null {
  const norm = normalizarFala(pergunta);
  if (!norm || assuntoPerigoso(pergunta)) return null;
  const hoje = chaveDiaBR(agora);
  const numero = numeroOsDaFala(norm);
  const periodo = periodoDaFala(norm, agora);
  // Sobrou alguma palavra fora do vocabulário (sem contar o período e o nº da OS)? A regra não responde
  let resto = periodo ? norm.replace(periodo.expressao.replace(/^ate /, ""), " ") : norm;
  if (numero) resto = resto.replace(/\bos[\s-]*(?:numero\s*)?-?\s*[\d-]+/, " os ");
  resto = resto.replace(/\s+/g, " ").trim();
  if (resto.split(" ").some((p) => p && p !== "ate" && !CONHECIDAS.has(p))) return null;
  // Dia com duas leituras, ou "quando" sem ser a próxima: a regra não escolhe
  if (periodo?.ambiguo || (/\bquando\b/.test(resto) && !PROXIMA.test(resto))) return null;

  // A hora da lista usada: a de hoje, ou a mais velha das duas quando a resposta passa de hoje
  const soHoje = periodo ? periodo.ate === hoje : !PROXIMA.test(resto) && !ENDERECO.test(resto);
  const lidaEm = (hojeSo: boolean) => {
    const horas = [g.hojeEm, ...(hojeSo ? [] : [g.agendaEm])].filter((x): x is number => x != null);
    return { doAparelhoDe: horas.length ? Math.min(...horas) : null };
  };
  const base = lidaEm(soHoje);
  const abertas = ordenar(g.visitas.filter((v) => !ENCERRADA.has(v.status)));

  // Uma OS só: a citada pelo número ou a que está aberta no app
  const daOs = numero ? ordenar(g.visitas.filter((v) => osDe(v.osNumero) === osDe(numero)))
    : atividadeId && !periodo && !PROXIMA.test(resto) ? g.visitas.filter((v) => v.atividadeId === atividadeId) : null;
  if (numero && !daOs!.length) return null;

  if (LEVAR.test(resto)) {
    if (!g.oQueLevar) return null;
    if (daOs?.length) return { ...base, ...levar([daOs[0]], daOs[0].osNumero) };
    const p = periodo ?? { de: hoje, ate: hoje };
    if (p.de < hoje || p.ate > g.ateDia) return null;
    return { ...base, ...materiaisDoPeriodo(g.visitas, p, hoje) };
  }

  if (ENDERECO.test(resto)) {
    const p = periodo;
    if (p && (p.de < hoje || p.ate > g.ateDia)) return null;
    const v = daOs?.[0] ?? abertas.filter((x) => x.status !== "EM_ANDAMENTO").find((x) => !p || noPeriodo(x, p, hoje));
    if (!v) return null;
    // Endereço escondido pela empresa ou sem cadastro: não dá para dizer qual dos dois
    return { ...lidaEm(v.dia === hoje || !!v.deAntes), resposta: v.endereco ? `${v.osNumero}: ${v.endereco}.` : `${v.osNumero}: endereço não aparece no app.`, linhas: [linhaDaVisita(v, v.dia !== hoje)] };
  }

  if (daOs) return null; // outra pergunta sobre a OS: o servidor tem o texto dela
  const p = periodo;
  if (p && (p.de < hoje || p.ate > g.ateDia)) return null;

  if (PROXIMA.test(resto)) {
    const v = abertas.find((x) => x.status !== "EM_ANDAMENTO" && (x.dia ?? "") >= hoje && (!p || noPeriodo(x, p, hoje)));
    if (!v) return { ...base, resposta: `Nenhuma visita por fazer${p ? "" : ` até ${diaMes(g.ateDia)}`}.`, linhas: [] };
    const quando = `${nomeDoDia(v.dia!, hoje)}${v.hora ? `, às ${v.hora}` : ", sem horário"}`;
    return { ...lidaEm(v.dia === hoje), resposta: `${quando}: ${lugar(v)} (${v.osNumero}).`, linhas: [linhaDaVisita(v, false)] };
  }

  if (AGENDA.test(resto)) {
    const usado = p ?? { de: hoje, ate: hoje };
    return { ...base, ...visitasDoPeriodo(g.visitas, usado, hoje, SO_ABERTAS.test(resto)) };
  }
  return null;
}

/** `comParadas`: a OS começada em outro dia e ainda aberta conta em hoje (a soma do "O que levar hoje" é assim) */
const noPeriodo = (v: VisitaGuardada, p: { de: string; ate: string }, hoje: string, comParadas = false) =>
  (!!v.dia && v.dia >= p.de && v.dia <= p.ate && (!v.deAntes || p.ate < hoje || p.de > hoje)) || (comParadas && !!v.deAntes && p.de <= hoje && p.ate >= hoje);

/** As visitas do período, com a contagem que a tela mostra: a parada de outro dia vem à parte, como no Meu dia */
export function visitasDoPeriodo(visitas: VisitaGuardada[], p: { de: string; ate: string }, hoje: string, soAbertas = false): { resposta: string; linhas: LinhaCampo[] } {
  const vale = (v: VisitaGuardada) => v.status !== "CANCELADA" && (!soAbertas || v.status !== "CONCLUIDA");
  const lista = ordenar(visitas.filter((v) => vale(v) && noPeriodo(v, p, hoje)));
  const paradas = p.de <= hoje && p.ate >= hoje ? ordenar(visitas.filter((v) => v.deAntes && !ENCERRADA.has(v.status))) : [];
  const um = p.de === p.ate, n = lista.length, feitas = lista.filter((v) => v.status === "CONCLUIDA").length;
  const rotulo = um ? nomeDoDia(p.de, hoje) : `${diaMes(p.de)} a ${diaMes(p.ate)}`;
  const partes = [
    n ? `${n} ${n === 1 ? "visita" : "visitas"}${soAbertas ? " por fazer" : ""}` : `nenhuma visita${soAbertas ? " por fazer" : ""}`,
    feitas ? `${feitas} ${feitas === 1 ? "concluída" : "concluídas"}` : null,
    paradas.length ? `${paradas.length} ${paradas.length === 1 ? "parada" : "paradas"} de outro dia` : null,
  ].filter(Boolean);
  return { resposta: `${rotulo}: ${partes.join(", ")}.`, linhas: [...paradas.map((v) => linhaDaVisita(v, true)), ...lista.map((v) => linhaDaVisita(v, !um))] };
}

/** Os materiais previstos do período, a mesma soma do "O que levar" */
export function materiaisDoPeriodo(visitas: VisitaGuardada[], p: { de: string; ate: string }, hoje: string): { resposta: string; linhas: LinhaCampo[] } {
  return levar(visitas.filter((v) => !ENCERRADA.has(v.status) && noPeriodo(v, p, hoje, true)), p.de === p.ate ? nomeDoDia(p.de, hoje) : `${diaMes(p.de)} a ${diaMes(p.ate)}`);
}

export function levar(visitas: VisitaGuardada[], rotulo: string): { resposta: string; linhas: LinhaCampo[] } {
  const { itens, os } = oQueLevarNoDia(visitas);
  if (!itens.length) return { resposta: `${rotulo}: nenhum material previsto.`, linhas: [] };
  const n = itens.length;
  return {
    resposta: `${rotulo}: ${n} ${n === 1 ? "material" : "materiais"}${os > 1 ? ` de ${os} OS` : ""}.`,
    linhas: itens.map((m) => ({ rotulo: m.descricao, detalhe: quantidadeComUnidade(m) })),
  };
}

/** "Do que está guardado no celular, às 07:40." (com o dia, quando não é de hoje) */
export function textoDoAparelho(baixadoEm: number | null | undefined, agora: Date): string {
  if (!baixadoEm) return "Do que está guardado no celular.";
  const dia = chaveDiaBR(new Date(baixadoEm));
  return `Do que está guardado no celular, ${dia === chaveDiaBR(agora) ? "" : `em ${diaMes(dia)} `}às ${horaBR(new Date(baixadoEm))}.`;
}

/* ───────── perguntas guardadas até o sinal voltar ───────── */

export interface PerguntaGuardada {
  id: string; pergunta: string; atividadeId: string | null;
  /** Quando foi feita (ISO): "amanhã" continua sendo o amanhã de quem perguntou */ em: string;
  resposta?: RespostaCampo | null;
  erro?: string | null;
  /** Quantas vezes saiu sozinha e não chegou (o celular dizia que havia sinal) */ tentativas?: number;
  /** A resposta já apareceu na folha: o cartão do Meu dia não avisa de novo */ lida?: boolean;
}
export const CHAVE_PERGUNTAS = "perguntas-ia";
export const MAX_PERGUNTAS_GUARDADAS = 10;
/** Depois disto a pergunta guardada não sai sozinha: o dia já é outro */
export const VALE_POR_MS = 12 * 3600_000;

export type EstadoPergunta = "aguardando" | "vencida" | "respondida" | "erro";
export const estadoDaPergunta = (p: PerguntaGuardada, agora: number): EstadoPergunta =>
  p.resposta ? "respondida" : p.erro ? "erro" : agora - Date.parse(p.em) > VALE_POR_MS ? "vencida" : "aguardando";

/** Junta a pergunta nova às guardadas (as mais novas primeiro, sem repetir a mesma ainda sem resposta) */
export function guardarPergunta(lista: PerguntaGuardada[], nova: PerguntaGuardada): PerguntaGuardada[] {
  const igual = (p: PerguntaGuardada) => p.id === nova.id || (!p.resposta && p.pergunta === nova.pergunta && p.atividadeId === nova.atividadeId);
  return [nova, ...lista.filter((p) => !igual(p))].slice(0, MAX_PERGUNTAS_GUARDADAS);
}
