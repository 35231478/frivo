/**
 * PMOC — o plano de manutenção que nasce do CONTRATO (regras puras: tela e servidor, sem banco).
 *
 * A OS periódica vem só do plano (anotação do dono, 30/11). Para o contrato não ficar sem plano, a proposta aprovada
 * convertida em contrato (e a aba "Planos de manutenção" do contrato) cria um plano em RASCUNHO por local coberto, já
 * preenchido: o cliente, o local, o contrato ligado, a vigência e a frequência do contrato (que vieram da proposta), o
 * RT e a ART do contrato e os equipamentos ativos do local. A pessoa só confere e publica — publicar continua com as
 * travas de sempre (RT, ART, equipamento, um plano vigente por equipamento).
 */
import type { Periodicidade } from "@prisma/client";
import type { AssinaturaDoPlano } from "@/lib/pmoc-assinatura";
import { umAnoDepois, type Vigencia } from "@/lib/pmoc-renovacao";

/**
 * "A cada N meses" do cronograma a partir da periodicidade do contrato. O plano vai de 1 em 1 mês no mínimo: a
 * periodicidade semanal e a quinzenal viram a mensal (o cronograma não tem visita mais curta que o mês).
 */
export const INTERVALO_DA_PERIODICIDADE: Record<Periodicidade, number> = {
  SEMANAL: 1, QUINZENAL: 1, MENSAL: 1, BIMESTRAL: 2, TRIMESTRAL: 3, SEMESTRAL: 6, ANUAL: 12,
};
export const intervaloDaPeriodicidade = (p: Periodicidade | null | undefined): number => (p ? INTERVALO_DA_PERIODICIDADE[p] ?? 1 : 1);

/**
 * A vigência do rascunho: começa no início do contrato (ou hoje, quando o contrato já começou) e vale um ano — o
 * PMOC é anual e segue pela renovação. Contrato que termina antes de um ano: o plano termina junto. Contrato que já
 * terminou (ou termina no próprio dia do início): um ano a partir do início, e a pessoa ajusta.
 */
export function vigenciaDoRascunho(contrato: { dataInicio: string; dataFim: string | null }, hoje: string): Vigencia {
  const dataInicio = contrato.dataInicio > hoje ? contrato.dataInicio : hoje;
  const umAno = umAnoDepois(dataInicio);
  const dataExpiracao = contrato.dataFim && contrato.dataFim > dataInicio && contrato.dataFim < umAno ? contrato.dataFim : umAno;
  return { dataInicio, dataExpiracao };
}

/** O dia de execução do item (1 a 28): o da proposta ou da recorrência antiga; sem ele, o dia do início do plano */
export function diaDoRascunho(dia: number | null | undefined, dataInicio: string): number {
  const d = dia && dia >= 1 ? dia : Number(dataInicio.slice(8, 10));
  return Math.min(Math.max(1, Math.trunc(d)), 28);
}

const normalizar = (t: string) => t.normalize("NFD").replace(/[̀-ͯ]/g, "").toLocaleLowerCase("pt-BR");

/**
 * O tipo de OS do item do cronograma: o que a recorrência antiga do local usava (se ainda ativo); senão, o tipo ativo
 * cujo nome fala de preventiva ou PMOC. Nenhum: null — o rascunho nasce sem cronograma e a pessoa monta o item.
 */
export function tipoOsDoRascunho(tipos: { id: string; nome: string; ativo: boolean }[], preferido?: string | null): string | null {
  const ativos = tipos.filter((t) => t.ativo);
  if (preferido && ativos.some((t) => t.id === preferido)) return preferido;
  const porNome = (re: RegExp) => ativos.filter((t) => re.test(normalizar(t.nome))).sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR"))[0];
  return (porNome(/\bpmoc\b/) ?? porNome(/preventiv/))?.id ?? null;
}

/** "PMOC 2027 — Loja Centro" (até 150 caracteres, o limite do nome do plano) */
export function nomeDoRascunho(local: string, dataInicio: string): string {
  return `PMOC ${dataInicio.slice(0, 4)} — ${local.trim() || "Local"}`.slice(0, 150);
}

/** "PMOC 2026 — Loja 01" na linha da Loja 01 vira "PMOC 2026". O nome que não termina com o local fica inteiro */
export function nomeSemOLocal(nome: string, local: string): string {
  const fim = ` — ${local.trim()}`;
  return local.trim() && nome.trim().endsWith(fim) ? nome.trim().slice(0, -fim.length).trim() || nome : nome;
}

/** Um local coberto pelo contrato: com ou sem plano ligado a este contrato */
export interface LocalDoContrato {
  unidadeId: string;
  nome: string;
  /** O plano ATIVO ligado a este contrato neste local (o mais recente); null = o local está sem plano */
  plano: PlanoDoLocal | null;
}

export interface PlanoDoLocal {
  id: string; nome: string;
  status?: "RASCUNHO" | "PUBLICADO";
  equipamentos?: number;
  /** O que falta para publicar o rascunho, já contando o RT e a ART que o contrato tem (lib/pmoc › pendenciasPublicacao) */
  falta?: string[];
  /** Rascunho renovado, ainda sem ART: a que o contrato tem. `alcanca` = o término cobre a nova vigência; senão, a pessoa confirma */
  artDoContrato?: { id: string; numero: string; termino: string | null; alcanca: boolean };
  /** Rascunho sem técnico nem equipe no plano, e o contrato também sem a Equipe da preventiva: as OS nasceriam sem ninguém */
  semExecutor?: boolean;
  /** A assinatura do cliente no sistema (lib/pmoc-assinatura) */
  assinatura?: AssinaturaDoPlano;
}

/** Os três passos da proposta convertida até o plano assinado: o que ainda falta em cada um */
export function andamentoDosPlanos(locais: LocalDoContrato[]) {
  const planos = locais.flatMap((l) => (l.plano ? [l.plano] : []));
  const rascunhos = planos.filter((p) => p.status === "RASCUNHO");
  const publicados = planos.filter((p) => p.status === "PUBLICADO");
  return {
    rascunhos, publicados,
    /** Falta a ART ou o RT em algum rascunho: a tela pede uma vez, para todos */
    /** A ART do contrato que ninguém confirmou para a vigência renovada: a tela oferece usar de novo */
    artAConfirmar: rascunhos.find((p) => p.artDoContrato && !p.artDoContrato.alcanca)?.artDoContrato ?? null,
    faltaArt: rascunhos.some((p) => p.falta?.some((f) => f.includes("ART"))),
    faltaRt: rascunhos.some((p) => p.falta?.some((f) => f.includes("Responsável Técnico"))),
    /** Opcional: algum rascunho geraria OS sem ninguém. A tela oferece escolher uma vez, para todos */
    semExecutor: rascunhos.some((p) => p.semExecutor),
    /** Publicados sem a assinatura do cliente (ou alterados depois dela) */
    semAssinatura: publicados.filter((p) => p.assinatura && p.assinatura.situacao !== "ASSINADO"),
  };
}

/** O que ainda falta depois do que a pessoa já escolheu na tela (a ART e o RT vão para os planos só ao publicar) */
export const faltaDepoisDaEscolha = (falta: string[] | undefined, escolhido: { art?: boolean; rt?: boolean } = {}) =>
  (falta ?? []).filter((f) => !(escolhido.art && f.includes("ART")) && !(escolhido.rt && f === "nome do Responsável Técnico"));

export const locaisSemPlano = (locais: LocalDoContrato[]) => locais.filter((l) => !l.plano);

/** O que o servidor devolve depois de criar os rascunhos */
export interface ResultadoRascunhos {
  criados: { id: string; nome: string; local: string; equipamentos: number; comCronograma: boolean }[];
  /** Os locais que já tinham plano ligado a este contrato (nada foi criado para eles) */
  jaTinham: { id: string; nome: string; local: string }[];
}

/** A frase do resultado: "2 planos criados em rascunho" / "Todos os locais já têm plano" */
export function resumoDosRascunhos(r: ResultadoRascunhos): string {
  const n = r.criados.length;
  if (!n) return r.jaTinham.length ? "Todos os locais do contrato já têm plano de manutenção." : "O contrato não tem local para o plano.";
  return `${n === 1 ? "1 plano de manutenção criado" : `${n} planos de manutenção criados`} em rascunho. Confira e publique.`;
}

/**
 * Os planos que terminam antes do contrato (o último de cada local: o plano renovado cobre o anterior). Depois da
 * renovação do contrato, o plano antigo continua com a vigência de antes e as OS param no fim dele: a aba avisa.
 * Datas em "AAAA-MM-DD". Contrato sem fim: nada a avisar.
 */
export function planosQueTerminamAntes<T extends { id: string; unidadeId: string | null; dataExpiracao: string }>(planos: readonly T[], contratoFim: string | null): T[] {
  if (!contratoFim) return [];
  const ultimo = new Map<string, T>();
  for (const p of planos) {
    const chave = p.unidadeId ?? p.id;
    const atual = ultimo.get(chave);
    if (!atual || p.dataExpiracao > atual.dataExpiracao) ultimo.set(chave, p);
  }
  return [...ultimo.values()].filter((p) => p.dataExpiracao < contratoFim);
}
