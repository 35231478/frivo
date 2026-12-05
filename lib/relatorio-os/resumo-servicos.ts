/**
 * RESUMO DOS SERVIÇOS POR EQUIPAMENTO — UMA função só (leva campo 05/12, "Detalhe do T4", aprovado pelo Edione).
 * PURA (sem Prisma, sem React): recebe os dados JÁ CARREGADOS e devolve as linhas e o texto. Usada:
 *  - no app do técnico, no "Concluir atividade" (lib/tecnico/conclusao-os › resumoAutomatico), montada NO APARELHO
 *    com o que está gravado nele (retrato + fila): funciona sem sinal;
 *  - no relatório da OS do escritório (R4): o R4 deve chamar ESTA função (não montar outro texto), passando os
 *    equipamentos da atividade no formato `EquipamentoNoResumo`.
 *
 * FORMATO do texto (uma linha por item, nesta ordem):
 *   15 equipamentos atendidos · 2 com atenção · 1 parado · 1 não atendido        ← totais (só o que existe)
 *   Sala 101, Bloco A: Split Hi-Wall 12.000 BTU/h LG. Atenção: filtro muito sujo; dreno entupido, desobstruir.
 *   Sala 7, Bloco B: Cassete 36.000 BTU/h Daikin. Parado: compressor queimado.
 *   Recepção, Bloco A: Split 9.000 BTU/h Elgin. Normal.
 *   Sala 3, Bloco C: Split 12.000 BTU/h LG. Não atendido: sala trancada.
 *  - cada linha: ONDE (sala/ambiente + setor) primeiro, depois O QUE (tipo, capacidade e marca), a SITUAÇÃO (Normal /
 *    Atenção / Parado) e o que foi encontrado e o que precisa: o texto do técnico nos itens em atenção (a observação,
 *    sem o prefixo "Atenção em" e sem repetir o nome do item; sem observação, o nome do item é o que há), as medições
 *    fora da faixa e a observação do equipamento;
 *  - ordem: com problema primeiro (parado e atenção), depois os normais — cada bloco agrupado por setor (setores em
 *    ordem alfabética, sem setor por último; dentro do setor, a ordem recebida) —, por fim os não atendidos com o motivo;
 *  - sem sala, o nome do equipamento fica no lugar dela ("Split Sala 3, Bloco A: Split 12.000 BTU/h LG. Normal.";
 *    sem setor também: "Split Sala 3. Normal."); a sala igual ao setor não se repete.
 *  - `limite` (caracteres; padrão o do resumo da conclusão no servidor): se o texto passar, os normais viram uma linha
 *    por setor ("Bloco A: 12 equipamentos normais."); se ainda passar, as últimas linhas saem e fica "… e mais N.".
 */
import { formatarCapacidade } from "@/lib/equipamento-descricao";

export type SituacaoEquipamento = "NORMAL" | "ATENCAO" | "PARADO" | "NAO_ATENDIDO";
export const ROTULO_SITUACAO_EQUIPAMENTO: Record<SituacaoEquipamento, string> = {
  NORMAL: "Normal", ATENCAO: "Atenção", PARADO: "Parado", NAO_ATENDIDO: "Não atendido",
};

/** O que a função precisa de cada equipamento (o app e o relatório montam a partir do que já carregaram) */
export interface EquipamentoNoResumo {
  id: string;
  /** O nome do equipamento (nomeDoEquipamento): a linha começa por ele quando não há sala nem setor */
  nome: string;
  /** Sala/ambiente (localização) e setor */
  ambiente?: string | null; setor?: string | null;
  /** Tipo ("Split Hi-Wall"), capacidade como cadastrada ("12000" vira "12.000 BTU/h") e marca */
  tipo?: string | null; capacidade?: string | null; marca?: string | null;
  /** Atendido nesta atividade (o técnico marcou feito) */
  atendido: boolean;
  /** O equipamento ficou parado (não funciona); ausente = não */
  parado?: boolean;
  /** Itens do checklist em ATENÇÃO: o nome do item e o texto do técnico */
  atencoes?: readonly { item: string; observacao?: string | null }[];
  /** Medições fora da faixa, já em texto ("Pressão de sucção 95 psi — abaixo do esperado (115–140 psi)") */
  foraDaFaixa?: readonly string[];
  /** A observação do equipamento (no não atendido, o motivo) */
  observacao?: string | null;
}

export interface LinhaResumoServicos {
  equipamentoId: string | null;
  situacao: SituacaoEquipamento;
  setor: string | null;
  texto: string;
}

export interface ResumoServicos {
  /** "15 equipamentos atendidos · 2 com atenção" (vazio sem equipamento) */
  totais: string;
  /** As linhas dos equipamentos, na ordem do texto */
  linhas: LinhaResumoServicos[];
  /** Totais + linhas, uma por linha (\n) */
  texto: string;
  contagem: { total: number; atendidos: number; atencao: number; parados: number; naoAtendidos: number };
}

/** O teto do resumo da conclusão no servidor (lib/execucao/acoes › concluir) */
export const LIMITE_RESUMO = 4000;

const limpo = (v: string | null | undefined) => (v ?? "").replace(/\s+/g, " ").trim();
const plural = (n: number, um: string, varios: string) => `${n} ${n === 1 ? um : varios}`;
const semPontoFinal = (t: string) => t.replace(/[.;:\s]+$/, "");
const chave = (t: string) => limpo(t).normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
const porSetor = (a: string | null, b: string | null) =>
  a === b ? 0 : a === null ? 1 : b === null ? -1 : a.localeCompare(b, "pt-BR", { numeric: true, sensitivity: "base" });

/** "Sala 101, Bloco A" (sem sala, o nome do equipamento no lugar dela) e "Split Hi-Wall 12.000 BTU/h LG" */
function ondeEOQue(e: EquipamentoNoResumo): { onde: string; oque: string } {
  const setor = limpo(e.setor);
  const amb = limpo(e.ambiente);
  // A sala igual ao setor (cadastro só com o setor) não se repete
  const sala = amb && chave(amb) !== chave(setor) ? amb : "";
  const oque = [limpo(e.tipo), formatarCapacidade(e.capacidade), limpo(e.marca)].filter(Boolean).join(" ");
  const nome = limpo(e.nome) || "Equipamento";
  if (sala) return { onde: [sala, setor].filter(Boolean).join(", "), oque: oque || nome };
  // Sem sala, o nome identifica o equipamento ("Split Sala 1, Bloco A"); o "o quê" só entra se acrescenta (o nome
  // costuma já ser tipo + marca + capacidade)
  return { onde: [nome, setor].filter(Boolean).join(", "), oque: oque && !chave(nome).includes(chave(oque)) ? oque : "" };
}

/** O que foi encontrado e o que precisa: o texto do técnico, sem prefixo e sem o nome do item repetido */
function detalhes(e: EquipamentoNoResumo): string[] {
  const vistos = new Set<string>();
  const out: string[] = [];
  const add = (t: string | null | undefined) => {
    const s = semPontoFinal(limpo(t));
    if (!s || vistos.has(chave(s))) return;
    vistos.add(chave(s)); out.push(s);
  };
  for (const a of e.atencoes ?? []) {
    const obs = limpo(a.observacao);
    // Com o texto do técnico, só ele (o nome do item não se repete); sem texto, o nome do item é o que há
    add(obs ? obs.replace(new RegExp(`^${limpo(a.item).replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\s*[:\\-–—]\\s*`, "i"), "") : a.item);
  }
  for (const f of e.foraDaFaixa ?? []) add(f);
  add(e.observacao);
  return out;
}

function situacaoDe(e: EquipamentoNoResumo): SituacaoEquipamento {
  if (!e.atendido) return "NAO_ATENDIDO";
  if (e.parado) return "PARADO";
  if ((e.atencoes?.length ?? 0) > 0 || (e.foraDaFaixa?.length ?? 0) > 0) return "ATENCAO";
  return "NORMAL";
}

function linhaDe(e: EquipamentoNoResumo): LinhaResumoServicos {
  const situacao = situacaoDe(e);
  const { onde, oque } = ondeEOQue(e);
  const det = situacao === "NAO_ATENDIDO" ? [semPontoFinal(limpo(e.observacao))].filter(Boolean) : detalhes(e);
  const cabeca = oque ? `${onde}: ${oque}.` : `${onde}.`;
  const texto = `${cabeca} ${ROTULO_SITUACAO_EQUIPAMENTO[situacao]}${det.length ? `: ${det.join("; ")}` : ""}.`;
  return { equipamentoId: e.id, situacao, setor: limpo(e.setor) || null, texto };
}

/** Estável: agrupa por setor (alfabético, sem setor por último), mantendo a ordem recebida dentro do setor */
function agrupar(linhas: LinhaResumoServicos[]): LinhaResumoServicos[] {
  return linhas.map((l, i) => ({ l, i })).sort((a, b) => porSetor(a.l.setor, b.l.setor) || a.i - b.i).map((x) => x.l);
}

/** A linha de totais: "15 equipamentos atendidos · 2 com atenção · 1 parado · 3 não atendidos" */
export function totaisDoResumo(c: ResumoServicos["contagem"]): string {
  if (!c.total) return "";
  const partes = [plural(c.atendidos, "equipamento atendido", "equipamentos atendidos")];
  if (c.atencao) partes.push(`${c.atencao} com atenção`);
  if (c.parados) partes.push(plural(c.parados, "parado", "parados"));
  if (c.naoAtendidos) partes.push(plural(c.naoAtendidos, "não atendido", "não atendidos"));
  return partes.join(" · ");
}

/**
 * O resumo dos serviços por equipamento (ver o formato no topo do arquivo). `limite`: o teto em caracteres do texto
 * inteiro (padrão: o do resumo da conclusão).
 */
export function resumoDosServicos(equipamentos: readonly EquipamentoNoResumo[], opcoes: { limite?: number } = {}): ResumoServicos {
  const limite = opcoes.limite ?? LIMITE_RESUMO;
  const todas = equipamentos.map(linhaDe);
  const contagem = {
    total: todas.length,
    atendidos: todas.filter((l) => l.situacao !== "NAO_ATENDIDO").length,
    atencao: todas.filter((l) => l.situacao === "ATENCAO").length,
    parados: todas.filter((l) => l.situacao === "PARADO").length,
    naoAtendidos: todas.filter((l) => l.situacao === "NAO_ATENDIDO").length,
  };
  const problemas = agrupar(todas.filter((l) => l.situacao === "PARADO" || l.situacao === "ATENCAO"));
  // Dentro do mesmo setor, o parado antes da atenção
  problemas.sort((a, b) => porSetor(a.setor, b.setor) || (a.situacao === b.situacao ? 0 : a.situacao === "PARADO" ? -1 : b.situacao === "PARADO" ? 1 : 0));
  const normais = agrupar(todas.filter((l) => l.situacao === "NORMAL"));
  const nao = todas.filter((l) => l.situacao === "NAO_ATENDIDO");
  const totais = totaisDoResumo(contagem);
  const montar = (linhas: LinhaResumoServicos[]) => ({ totais, linhas, texto: [totais, ...linhas.map((l) => l.texto)].filter(Boolean).join("\n"), contagem });

  let r = montar([...problemas, ...normais, ...nao]);
  if (r.texto.length <= limite) return r;
  // Longo demais: os normais viram uma linha por setor
  const setores = [...new Set(normais.map((l) => l.setor))];
  const normaisCurtos: LinhaResumoServicos[] = setores.map((s) => {
    const n = normais.filter((l) => l.setor === s).length;
    return { equipamentoId: null, situacao: "NORMAL", setor: s, texto: `${s ?? "Sem setor"}: ${plural(n, "equipamento normal", "equipamentos normais")}.` };
  });
  r = montar([...problemas, ...normaisCurtos, ...nao]);
  if (r.texto.length <= limite) return r;
  // Ainda longo: corta no fim e diz quantas linhas ficaram de fora
  const linhas = [...r.linhas];
  const fora: LinhaResumoServicos[] = [];
  const texto = () => [totais, ...linhas.map((l) => l.texto), `… e mais ${fora.length}.`].join("\n");
  while (linhas.length && texto().length > limite) fora.unshift(linhas.pop()!);
  return { totais, linhas, texto: texto(), contagem };
}
