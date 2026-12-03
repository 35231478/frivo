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

/** Itens marcados "Atenção" (com a observação, quando há) */
function atencoesDoEquipamento(e: EquipamentoTela): string[] {
  return e.itens.filter((it) => e.respostas[it.id]?.status === "ATENCAO").map((it) => {
    const obs = e.respostas[it.id]?.observacao?.trim();
    return obs ? `${it.texto}: ${obs}` : it.texto;
  });
}

/**
 * O resumo que o app escreve para o escritório. Só fatos registrados na OS, uma linha por assunto; o técnico
 * pode corrigir ou completar (por voz ou teclado) antes de concluir.
 */
export function resumoAutomatico(x: Pick<ExecucaoTela, "equipamentos" | "adicionais" | "materiais" | "conclusao">): string {
  const linhas: string[] = [];
  const total = x.equipamentos.length;
  const atendidos = x.equipamentos.filter((e) => e.feito);
  const naoAtendidos = x.equipamentos.filter((e) => !e.feito);
  if (total) linhas.push(`${atendidos.length === total ? `${plural(total, "equipamento atendido", "equipamentos atendidos")}` : `${atendidos.length} de ${plural(total, "equipamento atendido", "equipamentos atendidos")}`}.`);
  else if (x.conclusao.dispensa) linhas.push("Serviço sem equipamento.");
  for (const e of naoAtendidos) {
    const motivo = e.observacao?.trim();
    linhas.push(`Não atendido: ${e.equipamento.titulo}${motivo ? ` — ${motivo}` : ""}.`);
  }
  for (const e of atendidos) {
    const fora = foraDaFaixaDoEquipamento(e);
    if (fora.length) linhas.push(`Fora da faixa em ${e.equipamento.titulo}: ${fora.join("; ")}.`);
    const atencao = atencoesDoEquipamento(e);
    if (atencao.length) linhas.push(`Atenção em ${e.equipamento.titulo}: ${atencao.join("; ")}.`);
  }
  if (x.adicionais.length) linhas.push(`${x.adicionais.length === 1 ? "Serviço extra" : "Serviços extras"}: ${x.adicionais.map((a) => a.descricao.trim()).filter(Boolean).join("; ")}.`);
  const materiais = x.materiais ?? [];
  if (materiais.length) linhas.push(`Materiais: ${materiais.map((m) => `${qtd(m.quantidade)} ${m.unidade} ${m.descricao}`.trim()).join("; ")}.`);
  return linhas.join("\n");
}

/** Quantas linhas o campo precisa para mostrar o resumo inteiro no celular (~34 letras por linha) e mais uma para
 * completar, de 3 a 8 */
export function linhasDoResumo(texto: string): number {
  const n = texto.split("\n").reduce((s, l) => s + Math.max(1, Math.ceil(l.length / 34)), 0);
  return Math.min(8, Math.max(3, n + 1));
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
