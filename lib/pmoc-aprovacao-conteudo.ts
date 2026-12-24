/**
 * D-29 — o registro do mês mudou DEPOIS da aprovação do RT? Regras puras.
 *
 * Ao aprovar, o conteúdo do mês é guardado (`ConteudoDoMes`). Ao abrir o PDF ou a tela, o de agora é comparado com ele:
 * mudou, sai "Alterado depois da aprovação em DD/MM" com o que mudou, até o RT aprovar de novo.
 *
 * O que conta: a situação, a data, o técnico e a observação de cada equipamento nas OS do mês, as respostas dos
 * formulários dessas OS e as ocorrências do mês. O que NÃO conta: o tempo passar (Prevista vira Atrasada sozinha), o
 * cadastro ser renomeado e a ocorrência ser resolvida (é o andamento normal, com a data dela no próprio registro).
 */
import { dataBR } from "@/lib/pmoc";
import { LABELS_GRAVIDADE, type GravidadeOcorrencia } from "@/lib/pmoc-ocorrencias";

export interface LinhaAprovada {
  /** item do cronograma | equipamento (único no mês) */
  k: string; eq: string; osId: string | null; os: string | null;
  /** "AAAA-MM-DD" */
  dia: string; situacao: string; tecnicoId: string | null; tecnico: string | null; observacao: string | null;
}
export interface OcorrenciaAprovada { id: string; dia: string; eq: string; descricao: string; gravidade: string }
export interface ConteudoDoMes {
  v: 1;
  linhas: LinhaAprovada[];
  /** A marca das respostas dos formulários de cada OS (osId → resumo do conteúdo) */
  respostas: Record<string, string>;
  ocorrencias: OcorrenciaAprovada[];
}

/** O JSON do banco, lido com segurança (null = aprovação de antes desta regra: não dá para comparar) */
export function conteudoDoBanco(v: unknown): ConteudoDoMes | null {
  const c = v as Partial<ConteudoDoMes> | null;
  return c && typeof c === "object" && c.v === 1 && Array.isArray(c.linhas) && Array.isArray(c.ocorrencias) && !!c.respostas && typeof c.respostas === "object" ? (c as ConteudoDoMes) : null;
}

/** Só o que é dos equipamentos dados (o relatório de um local). A ocorrência sem equipamento vai em todos, como no documento */
export const soDosEquipamentos = (c: ConteudoDoMes, ids: ReadonlySet<string>, equipamentoDaOcorrencia: ReadonlyMap<string, string | null>): ConteudoDoMes => ({
  ...c, linhas: c.linhas.filter((l) => ids.has(l.k.split("|")[1])),
  ocorrencias: c.ocorrencias.filter((o) => { const e = equipamentoDaOcorrencia.get(o.id); return e === null || (!!e && ids.has(e)); }),
});

const ABERTAS = ["Prevista", "Atrasada"];
const mesmaSituacao = (a: string, b: string) => a === b || (ABERTAS.includes(a) && ABERTAS.includes(b));
const txt = (v: string | null | undefined) => (v ?? "").trim();

export interface ComparacaoDoMes {
  /** Uma frase por alteração, já agrupada por OS ("OS-1636, 17 equipamentos: Atrasada → Realizada") */
  mudancas: string[];
  /** As OS que mudaram e as ocorrências que mudaram (para achar quando foi) */
  osIds: string[]; ocorrenciaIds: string[];
}

export function compararConteudo(antes: ConteudoDoMes, agora: ConteudoDoMes): ComparacaoDoMes {
  const porOs = new Map<string, { os: string; texto: string; eqs: string[] }>();
  const osIds = new Set<string>(), ocorrenciaIds = new Set<string>();
  const anotar = (l: LinhaAprovada, texto: string, outra?: LinhaAprovada) => {
    for (const id of [l.osId, outra?.osId]) if (id) osIds.add(id);
    const os = l.os ?? outra?.os ?? "Sem OS", k = `${os}|${texto}`;
    if (!porOs.has(k)) porOs.set(k, { os, texto, eqs: [] });
    porOs.get(k)!.eqs.push(l.eq);
  };

  const de = new Map(antes.linhas.map((l) => [l.k, l]));
  const vistos = new Set<string>();
  for (const l of agora.linhas) {
    vistos.add(l.k);
    const a = de.get(l.k);
    if (!a) { anotar(l, "incluído no mês"); continue; }
    if (!mesmaSituacao(a.situacao, l.situacao)) anotar(l, `${a.situacao} → ${l.situacao}`, a);
    if (a.dia !== l.dia) anotar(l, `data de ${dataBR(a.dia)} para ${dataBR(l.dia)}`, a);
    // O técnico só aparece no registro quando a manutenção foi realizada
    if (a.situacao === "Realizada" && l.situacao === "Realizada" && a.tecnicoId !== l.tecnicoId) anotar(l, `técnico ${a.tecnico ?? "não informado"} → ${l.tecnico ?? "não informado"}`, a);
    if (txt(a.observacao) !== txt(l.observacao)) anotar(l, "observação do técnico alterada", a);
  }
  for (const a of antes.linhas) if (!vistos.has(a.k)) anotar(a, "retirado do mês");

  const mudancas = [...porOs.values()].map((g) => `${g.os}, ${g.eqs.length === 1 ? g.eqs[0] : `${g.eqs.length} equipamentos`}: ${g.texto}`);

  const numero = new Map([...antes.linhas, ...agora.linhas].flatMap((l) => (l.osId ? [[l.osId, l.os ?? "OS"] as const] : [])));
  for (const id of new Set([...Object.keys(antes.respostas), ...Object.keys(agora.respostas)])) {
    // A OS que entrou ou saiu do mês já está dita acima
    if (antes.respostas[id] === agora.respostas[id] || !antes.linhas.some((l) => l.osId === id) || !agora.linhas.some((l) => l.osId === id)) continue;
    osIds.add(id);
    mudancas.push(`${numero.get(id)}: respostas do formulário alteradas`);
  }

  const nome = (o: OcorrenciaAprovada) => `Ocorrência de ${dataBR(o.dia)}, ${o.eq}`;
  const rotulo = (g: string) => LABELS_GRAVIDADE[g as GravidadeOcorrencia] ?? g;
  const deOc = new Map(antes.ocorrencias.map((o) => [o.id, o]));
  for (const o of agora.ocorrencias) {
    const a = deOc.get(o.id);
    deOc.delete(o.id);
    const partes = !a ? ["registrada"] : [
      a.gravidade !== o.gravidade ? `gravidade ${rotulo(a.gravidade)} → ${rotulo(o.gravidade)}` : "",
      a.dia !== o.dia ? `data de ${dataBR(a.dia)} para ${dataBR(o.dia)}` : "",
      txt(a.descricao) !== txt(o.descricao) ? "descrição alterada" : "",
    ].filter(Boolean);
    if (partes.length) { ocorrenciaIds.add(o.id); mudancas.push(`${nome(o)}: ${partes.join("; ")}`); }
  }
  for (const a of deOc.values()) { ocorrenciaIds.add(a.id); mudancas.push(`${nome(a)}: excluída ou movida de mês`); }

  return { mudancas, osIds: [...osIds], ocorrenciaIds: [...ocorrenciaIds] };
}

/** "Alterado depois da aprovação em 05/03." (sem a data quando ela não foi registrada) */
export function tituloDaAlteracao(em: string | null): string {
  return em ? `Alterado depois da aprovação em ${dataBR(em).slice(0, 5)}.` : "Alterado depois da aprovação.";
}

/** As primeiras alterações e quantas ficaram de fora ("E mais 4 alterações.") */
export function listaDeMudancas(mudancas: string[], limite: number): string[] {
  if (mudancas.length <= limite) return mudancas;
  const resto = mudancas.length - limite;
  return [...mudancas.slice(0, limite), `E mais ${resto} ${resto === 1 ? "alteração" : "alterações"}.`];
}

export interface AlteracaoDoMes { titulo: string; mudancas: string[] }
