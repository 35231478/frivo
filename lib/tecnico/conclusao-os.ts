/**
 * App do técnico — a TELA CONCLUIR. Regras puras (a tela só desenha):
 *  - o RESUMO AUTOMÁTICO da conclusão, escrito para o cliente (o técnico confere e conclui, sem digitar);
 *  - os HORÁRIOS automáticos (início pelo "Cheguei"/1ª gravação, término na hora de concluir);
 *  - o RESUMO em números (atendidos, não atendidos, extras, materiais, fotos);
 *  - a PRÓXIMA PARADA do dia, depois de concluir.
 */
import { faixaNaUnidade, foraDaFaixa } from "@/lib/checklist/faixas";
import { chaveDiaBR, horaBR } from "@/lib/fuso";
import { duracaoCurta as emDias, tempoPausadoMs, type Intervalo } from "@/lib/pausas/regras";
import { ambienteEquipamento, fabricanteModelo, marcaPadronizada } from "@/lib/equipamento-descricao";
import { modeloEmUso } from "@/lib/relatorio-os/modelos";
import type { BlocoEquipamento } from "@/lib/relatorio-os/dados";
import type { CartaoTela, EquipamentoInfo, EquipamentoTela, ExecucaoTela } from "@/lib/tecnico/offline/tipos";
import { gruposDoInicio, type SituacaoInicio } from "@/lib/tecnico/inicio-dia";
import { textoResumoCliente, type EntradaResumoCliente } from "@/lib/relatorio-os/resumo-cliente";
import {
  LIMITE_RESUMO, ordemDosEquipamentos, resumoDosEquipamentos,
  type EquipamentoDoResumo, type IdentificacaoDoResumo, type ResumoDosEquipamentos,
} from "@/lib/relatorio-os/resumo-equipamentos";

const plural = (n: number, um: string, varios: string) => `${n} ${n === 1 ? um : varios}`;

/**
 * A sala e o setor como o relatório lê (lib/relatorio-os/dados › blocoEquipamento: ambienteEquipamento; sem sala, o
 * setor sobe para o lugar dela). No retrato antigo (sem `ambiente`/`setor`), o `local` já montado ("sala · setor").
 */
function localNoAparelho(q: EquipamentoInfo): BlocoEquipamento["local"] {
  if (q.ambiente !== undefined || q.setor !== undefined) {
    const a = ambienteEquipamento({ localizacao: q.ambiente ?? null, setor: q.setor ?? null }, null);
    return { principal: a.principal, complemento: a.complemento, unidade: null };
  }
  const [principal = null, complemento = null] = (q.local ?? "").split(" · ").map((s) => s.trim() || null);
  return { principal, complemento, unidade: null };
}

/** O equipamento identificado como no relatório: descrição, marca padronizada e modelo, TAG ou número de série */
function identificacaoNoAparelho(e: EquipamentoTela): IdentificacaoDoResumo {
  const q = e.equipamento;
  return {
    id: q.id, local: localNoAparelho(q), titulo: q.titulo, descricao: q.descricao ?? "",
    // R4: a marca escrita de um jeito só ("AGRATTO" e "Agratto" saem iguais); retrato antigo: o fabricante já montado
    fabricante: q.marca !== undefined || q.modelo !== undefined ? fabricanteModelo({ marca: marcaPadronizada(q.marca), modelo: q.modelo }) : q.fabricante ?? "",
    tag: q.tag ?? null, numeroSerie: q.numeroSerie ?? null,
  };
}

/**
 * Um equipamento atendido como o resumo do relatório lê (lib/relatorio-os/resumo-equipamentos), com o que está no
 * aparelho: as respostas do checklist (a medição fora da faixa avaliada aqui, como o servidor grava), a observação do
 * técnico e a situação e o que precisa, quando informados.
 */
export function equipamentoDoResumo(e: EquipamentoTela): EquipamentoDoResumo {
  const itens = e.itens.flatMap((it) => {
    const r = e.respostas[it.id];
    if (!r) return [];
    const unidade = r.unidade ?? it.unidade ?? null;
    const temValor = r.valor !== null && r.valor !== undefined;
    const faixa = temValor ? faixaNaUnidade({ valorMin: it.valorMin ?? null, valorMax: it.valorMax ?? null, unidade: it.unidade, grandeza: it.grandeza }, unidade) : null;
    return [{
      texto: it.texto, status: r.status ?? null, observacao: (r.observacao ?? "").trim() || null,
      medicao: temValor ? { valor: r.valor!, unidade, ...(faixa && { faixa }), fora: foraDaFaixa(r.valor, faixa) } : null,
    }];
  });
  const obs = (e.observacao ?? "").trim();
  return {
    ...identificacaoNoAparelho(e),
    situacao: e.situacao ?? null, necessidade: e.necessidade ?? null,
    observacoes: obs ? [obs] : [],
    checklistTipo: [{ itens }],
  };
}

/**
 * O resumo da OS montado NO APARELHO (sem sinal também) pela MESMA função do relatório da atividade: os atendidos na
 * ordem do relatório (setor, sala e nome), a situação sempre à vista, a palavra dos totais pelo modelo do relatório
 * do tipo de OS e os não atendidos com o motivo (a observação do técnico).
 */
export function resumoDoAparelho(x: Pick<ExecucaoTela, "equipamentos"> & { atividade?: Pick<ExecucaoTela["atividade"], "tipoOs"> }): ResumoDosEquipamentos {
  const modelo = modeloEmUso(x.atividade?.tipoOs);
  return resumoDosEquipamentos(x.equipamentos.filter((e) => e.feito).map(equipamentoDoResumo).sort(ordemDosEquipamentos), {
    verSituacao: true,
    ...(modelo && { participio: modelo.participio }),
    naoAtendidos: x.equipamentos.filter((e) => !e.feito).map((e) => ({ ...identificacaoNoAparelho(e), motivo: e.observacao })).sort(ordemDosEquipamentos),
  });
}

/** O que mais o resumo lê do aparelho: o tipo e o título da atividade e as medidas da vistoria */
interface ParaResumo {
  atividade?: Pick<ExecucaoTela["atividade"], "tipoOs"> & Partial<Pick<ExecucaoTela["atividade"], "titulo">>;
  orcamento?: ExecucaoTela["orcamento"];
}

/**
 * A entrada do resumo da conclusão com o que está NO APARELHO (sem sinal também): o serviço (o tipo de OS), os
 * atendidos e os não atendidos (com o motivo) na estrutura do resumo do relatório, os serviços extras e a dispensa.
 */
export function entradaDoResumoCliente(x: Pick<ExecucaoTela, "equipamentos" | "adicionais" | "conclusao"> & ParaResumo): EntradaResumoCliente {
  return {
    servico: x.atividade?.tipoOs?.nome ?? null,
    atendidos: x.equipamentos.filter((e) => e.feito).map(equipamentoDoResumo).sort(ordemDosEquipamentos),
    naoAtendidos: x.equipamentos.filter((e) => !e.feito).map((e) => ({ ...identificacaoNoAparelho(e), motivo: e.observacao })).sort(ordemDosEquipamentos),
    extras: x.adicionais.map((a) => a.descricao),
    semEquipamento: !!x.conclusao.dispensa,
    oQueFoiFeito: x.atividade?.titulo ?? null,
    ambientes: (x.orcamento?.medidas ?? []).map((m) => m.ambiente),
    semSituacao: !!modeloEmUso(x.atividade?.tipoOs)?.semSituacao,
  };
}

/**
 * G1 (teste de campo de 19/12): o resumo que o app escreve ao concluir, PARA O CLIENTE — o texto de base
 * (lib/relatorio-os/resumo-cliente): o que foi feito e onde, o resultado, os problemas e a recomendação, de 2 a 6
 * linhas, sem modelo, série nem BTU (a lista técnica fica na tabela do relatório). Com sinal, a IA reescreve com os
 * mesmos dados (lib/ia/resumo-conclusao); sem ela, vale este. O técnico corrige, completa ou dita antes de concluir;
 * o que ele editou não é sobrescrito (a tela cuida disso). Os materiais saíram do resumo: estão na seção deles no
 * relatório.
 */
export function resumoAutomatico(x: Pick<ExecucaoTela, "equipamentos" | "adicionais" | "conclusao"> & { materiais?: ExecucaoTela["materiais"] } & ParaResumo): string {
  return textoResumoCliente(entradaDoResumoCliente(x)).slice(0, LIMITE_RESUMO);
}

/** Quantas linhas o texto ocupa no celular (~34 letras por linha) */
const linhasDoTexto = (texto: string) => texto.split("\n").reduce((s, l) => s + Math.max(1, Math.ceil(l.length / 34)), 0);
/**
 * Recolhido, o campo do resumo mostra até tantas linhas ("Ver tudo" abre o resto): cada equipamento ocupa 1 a 3
 * linhas no celular e cada bloco tem o título e uma linha em branco antes, então uma OS de até uns 4 equipamentos em
 * 2 blocos (com um não atendido) aparece inteira; com mais, recolhido.
 */
export const LINHAS_RESUMO_RECOLHIDO = 16;

/** Quantas linhas o campo precisa para mostrar o resumo e mais uma para completar, de 3 a 16 (recolhido) */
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

/**
 * Início e término sem digitar: o início é o que o app já gravou (com o dia, se não for o do término); o término, a hora
 * de concluir (ou a escolhida). A duração é o tempo de serviço, sem as pausas: a OS reaberta ficava com os dias em que
 * esperou ("14:05–14:00 · 23h55").
 */
export function horariosDaConclusao(inicio: string | null, termino: Date | number, feitas: readonly Intervalo[] = []): { inicio: string | null; termino: string; duracao: string | null; pausas?: string } {
  const fim = typeof termino === "number" ? termino : termino.getTime();
  const ini = inicio ? new Date(inicio).getTime() : NaN;
  if (!Number.isFinite(ini)) return { inicio: null, termino: horaBR(fim), duracao: null };
  const [, mes, dia] = chaveDiaBR(ini).split("-"), outroDia = chaveDiaBR(ini) !== chaveDiaBR(fim), pausado = tempoPausadoMs(new Date(ini), new Date(fim), feitas);
  return {
    inicio: outroDia ? `${dia}/${mes} ${horaBR(ini)}` : horaBR(ini), termino: horaBR(fim), duracao: fim > ini ? duracaoCurta(fim - ini - pausado) : null,
    ...(pausado >= 60_000 && { pausas: pausado < 24 * 3_600_000 ? duracaoCurta(pausado) : emDias(pausado) }),
  };
}

/**
 * A próxima parada do dia, depois de concluir: a mesma OS que o Meu dia põe em destaque (lib/tecnico/inicio-dia), sem esta.
 * A pausada e a de outro dia só entram quando não há mais nada de hoje por fazer. `situacao` lê a do aparelho (o que já
 * foi gravado e não subiu).
 */
export function proximaParada(dia: { atividades: CartaoTela[]; anteriores: CartaoTela[] }, atual: string, situacao: (c: CartaoTela) => SituacaoInicio): CartaoTela | null {
  const outras = (l: CartaoTela[]) => l.filter((c) => c.atividadeId !== atual);
  const g = gruposDoInicio(outras(dia.atividades), outras(dia.anteriores), situacao);
  return g.destaque ?? g.parados[0] ?? null;
}
