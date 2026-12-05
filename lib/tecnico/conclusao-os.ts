/**
 * App do técnico — a TELA CONCLUIR. Regras puras (a tela só desenha):
 *  - o RESUMO AUTOMÁTICO da OS (o técnico confere e conclui, sem digitar);
 *  - os HORÁRIOS automáticos (início pelo "Cheguei"/1ª gravação, término na hora de concluir);
 *  - o RESUMO em números (atendidos, não atendidos, extras, materiais, fotos);
 *  - a PRÓXIMA PARADA do dia, depois de concluir.
 */
import { avaliarFaixa, avisoFaixa, faixaNaUnidade } from "@/lib/checklist/faixas";
import { horaBR } from "@/lib/fuso";
import type { CartaoTela, EquipamentoTela, ExecucaoTela } from "@/lib/tecnico/offline/tipos";
import { LIMITE_RESUMO, resumoDosServicos, type EquipamentoNoResumo } from "@/lib/relatorio-os/resumo-servicos";

const plural = (n: number, um: string, varios: string) => `${n} ${n === 1 ? um : varios}`;
const qtd = (n: number) => n.toLocaleString("pt-BR", { maximumFractionDigits: 3 });

/** Medições fora da faixa de um equipamento: "Pressão de sucção 95 psi — abaixo do esperado (115–140 psi)" */
export function foraDaFaixaDoEquipamento(e: EquipamentoTela): string[] {
  const linhas: string[] = [];
  for (const it of e.itens) {
    if (it.tipoResposta !== "MEDICAO") continue;
    const r = e.respostas[it.id];
    if (!r || r.valor === null || r.valor === undefined) continue;
    const unidade = r.unidade ?? it.unidade;
    const faixa = faixaNaUnidade({ valorMin: it.valorMin ?? null, valorMax: it.valorMax ?? null, unidade: it.unidade, grandeza: it.grandeza }, unidade);
    const aviso = avisoFaixa(avaliarFaixa(r.valor, faixa), faixa, unidade);
    if (aviso) linhas.push(`${it.texto} ${qtd(r.valor)}${unidade ? ` ${unidade}` : ""} — ${aviso.charAt(0).toLowerCase()}${aviso.slice(1)}`);
  }
  return linhas;
}

/** Um equipamento da OS como o resumo dos serviços lê (lib/relatorio-os/resumo-servicos): com o que está no aparelho */
export function equipamentoNoResumo(e: EquipamentoTela): EquipamentoNoResumo {
  const q = e.equipamento;
  return {
    // A sala é o `ambiente` do retrato; `local` (sala · setor, ou o setor no lugar da sala) só no retrato antigo, sem ele
    id: q.id, nome: q.titulo, ambiente: q.ambiente !== undefined ? q.ambiente : q.local, setor: q.setor ?? null,
    tipo: q.tipo?.nome ?? null, capacidade: q.capacidade ?? null, marca: q.marca ?? (q.fabricante || null),
    atendido: e.feito,
    atencoes: e.itens.filter((it) => e.respostas[it.id]?.status === "ATENCAO").map((it) => ({ item: it.texto, observacao: e.respostas[it.id]?.observacao ?? null })),
    foraDaFaixa: e.feito ? foraDaFaixaDoEquipamento(e) : [],
    observacao: e.observacao,
  };
}

/**
 * O resumo que o app escreve para o escritório, montado NO APARELHO (sem sinal também): o resumo dos serviços por
 * equipamento (a MESMA função do relatório da OS: totais, uma linha por equipamento com a situação, atenção primeiro,
 * agrupado por setor, não atendidos com o motivo) e, depois, os extras e os materiais. O técnico pode corrigir ou
 * completar antes de concluir; o que ele editou não é sobrescrito (a tela cuida disso).
 */
export function resumoAutomatico(x: Pick<ExecucaoTela, "equipamentos" | "adicionais" | "materiais" | "conclusao">): string {
  const fim: string[] = [];
  if (x.adicionais.length) fim.push(`${x.adicionais.length === 1 ? "Serviço extra" : "Serviços extras"}: ${x.adicionais.map((a) => a.descricao.trim()).filter(Boolean).join("; ")}.`);
  const materiais = x.materiais ?? [];
  if (materiais.length) fim.push(`Materiais: ${materiais.map((m) => `${qtd(m.quantidade)} ${m.unidade} ${m.descricao}`.trim()).join("; ")}.`);
  const resto = fim.join("\n");
  const inicio = x.equipamentos.length
    ? resumoDosServicos(x.equipamentos.map(equipamentoNoResumo), { limite: Math.max(500, LIMITE_RESUMO - resto.length - 1) }).texto
    : x.conclusao.dispensa ? "Serviço sem equipamento." : "";
  return [inicio, resto].filter(Boolean).join("\n");
}

/** Quantas linhas o texto ocupa no celular (~34 letras por linha) */
const linhasDoTexto = (texto: string) => texto.split("\n").reduce((s, l) => s + Math.max(1, Math.ceil(l.length / 34)), 0);
/**
 * Recolhido, o campo do resumo mostra até tantas linhas ("Ver tudo" abre o resto): cada equipamento ocupa 2 a 3
 * linhas no celular, então uma OS de até uns 4 equipamentos aparece inteira; com mais, recolhido.
 */
export const LINHAS_RESUMO_RECOLHIDO = 14;

/** Quantas linhas o campo precisa para mostrar o resumo e mais uma para completar, de 3 a 14 (recolhido) */
export function linhasDoResumo(texto: string): number {
  return Math.min(LINHAS_RESUMO_RECOLHIDO, Math.max(3, linhasDoTexto(texto) + 1));
}

/** Aberto ("Ver tudo"): o texto inteiro e mais uma linha */
export const linhasDoResumoAberto = (texto: string) => Math.max(3, linhasDoTexto(texto) + 1);

/** O resumo passa do recolhido? (mostra o "Ver tudo") */
export const resumoLongo = (texto: string) => linhasDoTexto(texto) + 1 > LINHAS_RESUMO_RECOLHIDO;

/**
 * O resumo que o TÉCNICO editou fica guardado no aparelho (por atividade) até concluir: reabrir o Concluir não o troca
 * pelo automático. Conveniência do aparelho (sem armazenamento = vale só enquanto a tela está aberta).
 */
export const RASCUNHO_RESUMO = "frivo:resumo-conclusao:";
export function lerRascunhoResumo(chave: string): string | null {
  try { return globalThis.localStorage?.getItem(chave) ?? null; } catch { return null; }
}
export function guardarRascunhoResumo(chave: string, texto: string | null): void {
  try { if (texto === null) globalThis.localStorage?.removeItem(chave); else globalThis.localStorage?.setItem(chave, texto); } catch { /* sem armazenamento */ }
}

/** O resumo em números, numa linha: "7 atendidos · 1 não atendido · 1 serviço extra · 3 materiais · 4 fotos" */
export function numerosDaConclusao(x: Pick<ExecucaoTela, "equipamentos" | "adicionais" | "materiais" | "fotosServico" | "conclusao">): string[] {
  const fotos = x.equipamentos.reduce((s, e) => s + e.fotos.length, 0) + (x.fotosServico?.length ?? 0) + x.adicionais.reduce((s, a) => s + a.fotos.length, 0);
  const partes = [plural(x.conclusao.atendidos, "atendido", "atendidos")];
  if (x.conclusao.naoAtendidos) partes.push(plural(x.conclusao.naoAtendidos, "não atendido", "não atendidos"));
  if (x.adicionais.length) partes.push(plural(x.adicionais.length, "serviço extra", "serviços extras"));
  if (x.materiais?.length) partes.push(plural(x.materiais.length, "material", "materiais"));
  if (fotos) partes.push(plural(fotos, "foto", "fotos"));
  return partes;
}

/** "2h28", "45 min" */
export function duracaoCurta(ms: number): string {
  const min = Math.max(0, Math.round(ms / 60_000));
  if (min < 60) return `${min} min`;
  const h = Math.floor(min / 60), m = min % 60;
  return m ? `${h}h${String(m).padStart(2, "0")}` : `${h}h`;
}

/** Início e término sem digitar: o início é o que o app já gravou; o término, a hora de concluir (ou a escolhida). */
export function horariosDaConclusao(inicio: string | null, termino: Date | number): { inicio: string | null; termino: string; duracao: string | null } {
  const fim = typeof termino === "number" ? termino : termino.getTime();
  const ini = inicio ? new Date(inicio).getTime() : null;
  return { inicio: ini !== null && Number.isFinite(ini) ? horaBR(ini) : null, termino: horaBR(fim), duracao: ini !== null && fim > ini ? duracaoCurta(fim - ini) : null };
}

/**
 * A próxima parada do dia, depois de concluir: a primeira OS do Meu dia (na ordem do horário) que não é esta e
 * ainda não foi concluída nem cancelada. `statusDe` lê a situação do aparelho (o que já foi gravado e não subiu).
 */
export function proximaParada(cartoes: CartaoTela[], atual: string, statusDe: (c: CartaoTela) => string): CartaoTela | null {
  return cartoes.find((c) => c.atividadeId !== atual && !["CONCLUIDA", "CANCELADA"].includes(statusDe(c))) ?? null;
}
