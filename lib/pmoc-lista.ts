/**
 * A LISTA DE PMOC (como a do Field, com o que o Frivo tem a mais: a situação do mês, o RT, a ART e o laudo). Regras
 * puras: o que cada coluna diz. A situação do mês sai do planejado × executado (lib/pmoc-cumprimento); a da ART, do
 * cadastro de ARTs (lib/arts/art); a do laudo, do laudo atual do local (lib/pmoc-laudos).
 */
import { numeroArt } from "@/lib/arts/rotulo";
import { chaveDoAlvo, ROTULO_SEM_USO } from "@/lib/arts/sem-uso";
import { ROTULO_SITUACAO_ART, itemQueCobre, situacaoDoTermino, textoDias } from "@/lib/arts/art";
import { dataBR } from "@/lib/pmoc";
import { ROTULO_SITUACAO, type ContagemCumprimento, type SituacaoExecucao } from "@/lib/pmoc-cumprimento";
import { LABEL_RESULTADO, situacaoLaudo, type ResultadoLaudo } from "@/lib/pmoc-laudos";
import { tituloCompetencia } from "@/lib/pmoc-relatorio-mensal";

/** ok, a olhar, vencido ou neutro: os tons da casa (components/ui/status-pill) */
export type TomDaColuna = "ok" | "atencao" | "atrasado" | "previsto";
export interface ColunaComTom { texto: string; tom: TomDaColuna; titulo: string }

const plural = (n: number, um: string, varios: string) => `${n} ${n === 1 ? um : varios}`;

/**
 * A situação do mês é a do que mais pede ação nele: atrasada, não realizada, prevista e, com tudo feito, realizada.
 * null: o plano não tem manutenção neste mês.
 */
export function situacaoDoMesDoPlano(mes: string, c: ContagemCumprimento | null | undefined): (ColunaComTom & { situacao: SituacaoExecucao }) | null {
  const total = c ? c.devidas + c.previstas : 0;
  if (!c || !total) return null;
  const situacao: SituacaoExecucao = c.atrasadas ? "ATRASADA" : c.naoRealizadas ? "NAO_REALIZADA" : c.previstas ? "PREVISTA" : "REALIZADA";
  const tom: TomDaColuna = situacao === "ATRASADA" ? "atrasado" : situacao === "NAO_REALIZADA" ? "atencao" : situacao === "PREVISTA" ? "previsto" : "ok";
  const partes = [
    `${c.realizadas} de ${plural(total, "manutenção realizada", "manutenções realizadas")}`,
    c.atrasadas && plural(c.atrasadas, "atrasada", "atrasadas"),
    c.naoRealizadas && plural(c.naoRealizadas, "não realizada", "não realizadas"),
    c.previstas && plural(c.previstas, "prevista", "previstas"),
  ].filter(Boolean);
  return { situacao, texto: ROTULO_SITUACAO[situacao], tom, titulo: `${tituloCompetencia(mes)}: ${partes.join(", ")}` };
}

export interface ArtDoPlano {
  tipo: string; clienteId: string; termino: Date | string | null; encerradaEm: Date | string | null;
  itens: { id?: string; clienteId: string | null; unidadeId: string | null; contratoId: string | null; termino: Date | string | null; encerradoEm: Date | string | null }[];
}

/**
 * A ART do plano: o número e, quando ela está no cadastro, o término. Na múltipla vale o item que cobre o
 * plano (lib/arts/art › itemQueCobre), o aberto antes do encerrado. A ART em `semUso` (lib/arts/sem-uso) não avisa vencimento. `aviso` diz em texto o que a cor diz (vencendo, vencida, encerrada). null: o plano está sem ART.
 */
export function artDoPlano(
  p: { artId?: string | null; artNumero: string | null; clienteId: string; unidadeId: string; contratoId: string | null; art: ArtDoPlano | null }, diasAviso: number, agora = new Date(), semUso?: { has(chave: string): boolean },
): (ColunaComTom & { aviso: string | null }) | null {
  const numero = numeroArt(p.artNumero ?? "");
  if (!numero) return null;
  if (!p.art) return { texto: numero, aviso: null, tom: "previsto", titulo: `ART ${numero}` };
  const { art } = p, cobre = (aberto: boolean) => itemQueCobre({ clienteId: art.clienteId, itens: art.itens.filter((i) => !i.encerradoEm === aberto) }, p);
  const item = art.tipo === "MULTIPLA" ? cobre(true) ?? cobre(false) : null;
  const termino = item?.termino ?? p.art.termino;
  const { situacao, dias } = situacaoDoTermino(termino, !!p.art.encerradaEm || !!item?.encerradoEm, diasAviso, agora);
  if (situacao !== "ENCERRADA" && p.artId && semUso?.has(chaveDoAlvo({ artId: p.artId, itemId: item?.id ?? null }))) return { texto: numero, aviso: null, tom: "previsto", titulo: `ART ${numero}: ${ROTULO_SEM_USO.toLowerCase()}` };
  const tom: TomDaColuna = situacao === "VENCIDA" ? "atrasado" : situacao === "VENCENDO" || situacao === "ENCERRADA" ? "atencao" : "previsto";
  const quando = situacao === "ENCERRADA" ? "encerrada" : termino ? `término em ${dataBR(termino)}, ${textoDias(dias)}` : "sem término";
  return { texto: numero, aviso: tom === "previsto" ? null : ROTULO_SITUACAO_ART[situacao].toLowerCase(), tom, titulo: `ART ${numero}: ${quando}` };
}

/** O laudo atual da qualidade do ar do local. Vencido vem antes do resultado: laudo vencido não vale mais. null: sem laudo */
export function laudoDoPlano(l: { validade: Date | string; resultado: string } | null | undefined, diasAviso: number, agora = new Date()): ColunaComTom | null {
  if (!l) return null;
  const { situacao } = situacaoLaudo(l.validade, agora, diasAviso);
  const resultado = LABEL_RESULTADO[l.resultado as ResultadoLaudo] ?? l.resultado;
  const titulo = `Laudo da qualidade do ar: ${resultado.toLowerCase()}, ${situacao === "VENCIDO" ? "venceu" : "vale até"} ${situacao === "VENCIDO" ? "em " : ""}${dataBR(l.validade)}`;
  if (situacao === "VENCIDO") return { texto: "Vencido", tom: "atrasado", titulo };
  if (l.resultado === "NAO_CONFORME") return { texto: resultado, tom: "atrasado", titulo };
  return situacao === "VENCENDO" ? { texto: "Vencendo", tom: "atencao", titulo } : { texto: "Vigente", tom: "ok", titulo };
}

/** "Matriz · Av. Exemplo, 100, Centro, Goiânia/GO" (a parte que falta no cadastro não deixa vírgula solta) */
export function localizacaoDoPlano(u: { nome: string; logradouro?: string | null; numero?: string | null; bairro?: string | null; cidade?: string | null; estado?: string | null }): string {
  const txt = (v?: string | null) => (v ?? "").trim();
  const endereco = [txt(u.logradouro), txt(u.logradouro) && txt(u.numero), txt(u.bairro), [txt(u.cidade), txt(u.estado)].filter(Boolean).join("/")].filter(Boolean).join(", ");
  return [txt(u.nome), endereco].filter(Boolean).join(" · ");
}
