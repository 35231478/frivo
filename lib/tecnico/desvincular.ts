/**
 * T5 (leva de campo 05/12) — DESVINCULAR equipamento da OS. Regras PURAS: as mesmas no aparelho (sem sinal também), no
 * servidor (lib/execucao/desvincular-equipamento) e nos testes.
 *
 *  - Dois caminhos no app, a mesma ação: o "⋯" do equipamento ("Desvincular desta OS") e o arrasto da linha para a
 *    esquerda na lista, que só REVELA o botão (o arrasto não desvincula sozinho).
 *  - Sem nada lançado (foto, resposta, observação, material): desvincula na hora, com "Desfazer" por alguns segundos.
 *  - Com algo lançado: UMA pergunta dizendo o que existe, com três saídas — mover para outro equipamento (tudo vai
 *    junto), desvincular e apagar (o apagado fica recuperável pelo escritório até a OS ser concluída e nunca entra no
 *    relatório) ou voltar.
 *  - Quem pode (app): o equipamento vinculado EM CAMPO (lista da unidade, QR, cadastro em campo), por quem vinculou ou
 *    pelo responsável da atividade (o líder: lib/execucao/autoria › ehLiderDaAtividade). O PREVISTO na OS (escritório,
 *    contrato, PMOC) não sai pelo app: "Marcar como não atendido" com o motivo. A empresa liga/desliga em Equipes ›
 *    App do colaborador ("Permitir desvincular equipamento em campo").
 *  - Fotos ou respostas de um COLEGA no equipamento: o app avisa, e só o responsável confirma.
 *  - OS concluída: não desvincula. Sem sinal: vai na fila, na ordem.
 *  - "Desvincular desta OS" (o equipamento continua cadastrado na localização) × "Desfazer cadastro" (N6: apaga o
 *    equipamento criado por engano).
 */
import { z } from "zod";
import type { EquipamentoTela, ExecucaoTela } from "@/lib/tecnico/offline/tipos";

type MaterialTelaMin = { equipamentoId: string | null };

const id = z.string().min(1).max(64);
export const MODOS_DESVINCULAR = ["desvincular", "apagar", "mover"] as const;
export type ModoDesvincular = (typeof MODOS_DESVINCULAR)[number];

/**
 * A operação (fila do app e escritório): `desvincular` = sem nada lançado (o servidor confere e, se já houver algo, recusa
 * — nada se apaga calado); `apagar` = desvincula e guarda o que havia como removido; `mover` = leva tudo para `destinoId`.
 */
export const desvincularSchema = z.object({
  equipamentoId: id,
  modo: z.enum(MODOS_DESVINCULAR),
  destinoId: id.optional(),
}).strict()
  .refine((d) => (d.modo === "mover") === !!d.destinoId, { message: "Escolha o equipamento que recebe o que foi lançado." })
  .refine((d) => d.destinoId !== d.equipamentoId, { message: "Escolha outro equipamento." });
export type Desvincular = z.infer<typeof desvincularSchema>;

/* ───────── O que está no equipamento ───────── */

export interface OQueExiste { fotos: number; respostas: number; materiais: number; observacao: boolean }

/** O que está lançado no equipamento NESTA atividade, como a tela vê agora (retrato + fila) */
export function oQueExiste(e: Pick<EquipamentoTela, "fotos" | "respostas" | "formulario" | "observacao" | "equipamento">, materiais: readonly MaterialTelaMin[] = []): OQueExiste {
  const respostasChecklist = Object.values(e.respostas).filter((r) => !!r.status || r.valor !== null || !!(r.observacao ?? "").trim() || !!r.audio).length;
  const respostasForm = Object.values(e.formulario?.respostas ?? {}).filter((v) => !!(v.resposta ?? "").trim() || !!v.arquivoUrl).length;
  return {
    fotos: e.fotos.length,
    respostas: respostasChecklist + respostasForm,
    materiais: materiais.filter((m) => m.equipamentoId === e.equipamento.id).length,
    observacao: !!(e.observacao ?? "").trim(),
  };
}

export const nadaLancado = (q: OQueExiste) => !q.fotos && !q.respostas && !q.materiais && !q.observacao;

const plural = (n: number, um: string, varios: string) => `${n} ${n === 1 ? um : varios}`;
const juntar = (partes: string[]) => (partes.length <= 1 ? partes.join("") : `${partes.slice(0, -1).join(", ")} e ${partes[partes.length - 1]}`);

/** "7 fotos e 3 respostas neste equipamento" (o que existe, na pergunta) */
export function textoOQueExiste(q: OQueExiste): string {
  const partes: string[] = [];
  if (q.fotos) partes.push(plural(q.fotos, "foto", "fotos"));
  if (q.respostas) partes.push(plural(q.respostas, "resposta", "respostas"));
  if (q.materiais) partes.push(plural(q.materiais, "material", "materiais"));
  if (q.observacao) partes.push("1 observação");
  return partes.length ? `${juntar(partes)} neste equipamento` : "Nada lançado neste equipamento";
}

/* ───────── Quem pode (no aparelho) ───────── */

/** O que o retrato manda por equipamento (ausente = retrato antigo ou previsto: o app não desvincula) */
export interface DesvinculoRetrato {
  /** Vinculado em campo (pelo app). false = previsto na OS */
  emCampo: boolean;
  /** Quem está com o aparelho vinculou */
  porMim: boolean;
  /** Outras pessoas com fotos ou respostas neste equipamento nesta atividade (o nome) */
  colegas: string[];
}

export type MotivoSemDesvincular = "bloqueada" | "desligado" | "previsto" | "outro";
export type PodeDesvincular = { pode: true; colegas: string[]; precisaResponsavel: boolean } | { pode: false; motivo: MotivoSemDesvincular };

/**
 * O app oferece "Desvincular desta OS" neste equipamento? `lider` = o responsável da atividade (retrato). O equipamento
 * vinculado neste aparelho e ainda não confirmado é "em campo, por mim". Com colega no equipamento, só o responsável
 * confirma (`precisaResponsavel`: quem não é o responsável vê o aviso e não confirma).
 */
export function podeDesvincular(x: Pick<ExecucaoTela, "bloqueada" | "atividade">, e: Pick<EquipamentoTela, "desvinculo" | "pendente" | "vinculoId">, p: { ligado: boolean; lider: boolean }): PodeDesvincular {
  if (x.bloqueada || x.atividade.status === "CONCLUIDA" || x.atividade.status === "CANCELADA") return { pode: false, motivo: "bloqueada" };
  if (!p.ligado) return { pode: false, motivo: "desligado" };
  const noAparelho = !!e.pendente && !e.vinculoId;
  const d = e.desvinculo;
  if (!noAparelho && !d?.emCampo) return { pode: false, motivo: "previsto" };
  if (!noAparelho && !d?.porMim && !p.lider) return { pode: false, motivo: "outro" };
  const colegas = d?.colegas ?? [];
  return { pode: true, colegas, precisaResponsavel: colegas.length > 0 && !p.lider };
}

export const MSG_DESVINCULAR_DESLIGADO = "A empresa desligou o desvincular pelo app. Fale com o escritório.";
export const MSG_PREVISTO = "Equipamento previsto na OS: não sai pelo app. Marque como não atendido, com o motivo.";
export const MSG_SO_QUEM_VINCULOU = "Só quem vinculou ou o responsável pela OS desvincula este equipamento.";
export const msgSoResponsavel = (colegas: readonly string[]) =>
  `${colegas.length ? `${juntar([...colegas])} ${colegas.length === 1 ? "lançou" : "lançaram"} neste equipamento: ` : ""}só o responsável pela OS desvincula.`;
export const MSG_TEM_REGISTROS = "Este equipamento já tem fotos ou respostas no servidor: escolha mover ou excluir.";
export const MSG_OS_CONCLUIDA = "OS concluída: o equipamento não sai mais dela.";
export const MSG_JA_FORA = "Este equipamento já não está nesta OS.";
export const MSG_DESTINO_FORA = "O equipamento escolhido não está nesta OS.";
export const MSG_CONFLITO_MOVER = "O equipamento escolhido já tem respostas nos mesmos itens: escolha outro ou exclua.";

export const MOTIVO_TEXTO: Record<MotivoSemDesvincular, string> = {
  bloqueada: MSG_OS_CONCLUIDA, desligado: MSG_DESVINCULAR_DESLIGADO, previsto: MSG_PREVISTO, outro: MSG_SO_QUEM_VINCULOU,
};

/* ───────── Mover: para onde ───────── */

/** Os itens do checklist e os campos do formulário respondidos (o conflito do mover) */
function respondidos(e: Pick<EquipamentoTela, "respostas" | "formulario">): { itens: Set<string>; campos: Set<string> } {
  const itens = new Set(Object.entries(e.respostas).filter(([, r]) => !!r.status || r.valor !== null || !!(r.observacao ?? "").trim() || !!r.audio).map(([k]) => k));
  const campos = new Set(Object.entries(e.formulario?.respostas ?? {}).filter(([, v]) => !!(v.resposta ?? "").trim() || !!v.arquivoUrl).map(([k]) => k));
  return { itens, campos };
}

/** O destino já tem resposta num item (ou campo) que a origem também respondeu? (o servidor recusa) */
export function conflitoAoMover(origem: Pick<EquipamentoTela, "respostas" | "formulario">, destino: Pick<EquipamentoTela, "respostas" | "formulario">): boolean {
  const a = respondidos(origem);
  const b = respondidos(destino);
  return [...a.itens].some((i) => b.itens.has(i)) || [...a.campos].some((c) => b.campos.has(c));
}

/** Os equipamentos da OS que podem receber: os outros, com `conflito` marcado (a tela mostra, sem deixar escolher) */
export function destinosParaMover(x: Pick<ExecucaoTela, "equipamentos">, origemId: string): { e: EquipamentoTela; conflito: boolean }[] {
  const origem = x.equipamentos.find((q) => q.equipamento.id === origemId);
  if (!origem) return [];
  return x.equipamentos.filter((q) => q.equipamento.id !== origemId).map((q) => ({ e: q, conflito: conflitoAoMover(origem, q) }));
}

/* ───────── Na tela (sem sinal também): a mesma ação do servidor ───────── */

const juntarObs = (a: string | null, b: string | null) => [a, b].map((v) => (v ?? "").trim()).filter(Boolean).join("\n") || null;

/**
 * Aplica o desvincular na execução da tela: o equipamento sai; no `mover`, as respostas, fotos, formulário, observação e
 * materiais vão para o destino; no `apagar`, os materiais ficam na OS sem equipamento (o que foi usado continua usado).
 */
export function aplicarDesvincular<X extends Pick<ExecucaoTela, "equipamentos" | "materiais" | "fotosServico">>(x: X, d: Desvincular): X {
  const origem = x.equipamentos.find((q) => q.equipamento.id === d.equipamentoId);
  if (!origem) return x;
  const resto = x.equipamentos.filter((q) => q.equipamento.id !== d.equipamentoId);
  const destino = d.modo === "mover" ? resto.find((q) => q.equipamento.id === d.destinoId) : undefined;
  // Mover para quem não está na tela: o servidor recusa — a tela fica como está
  if (d.modo === "mover" && !destino) return x;
  const paraOnde = destino ? destino.equipamento.id : null;
  const materiais = x.materiais?.map((m) => (m.equipamentoId === d.equipamentoId ? { ...m, equipamentoId: paraOnde } : m));
  if (!destino) return { ...x, equipamentos: resto, ...(materiais && { materiais }) };
  const fotosServico = x.fotosServico?.map((f) => (f.equipamentoId === d.equipamentoId ? { ...f, equipamentoId: paraOnde } : f));
  const formulario = destino.formulario && origem.formulario && destino.formulario.id === origem.formulario.id
    ? { ...destino.formulario, respostas: { ...destino.formulario.respostas, ...origem.formulario.respostas } }
    : destino.formulario;
  const junto: EquipamentoTela = {
    ...destino,
    feito: destino.feito || origem.feito,
    observacao: juntarObs(destino.observacao, origem.observacao),
    respostas: { ...destino.respostas, ...origem.respostas },
    fotos: [...destino.fotos, ...origem.fotos],
    formulario,
  };
  return {
    ...x,
    equipamentos: resto.map((q) => (q.equipamento.id === junto.equipamento.id ? junto : q)),
    ...(materiais && { materiais }),
    ...(fotosServico && { fotosServico }),
  };
}

/* ───────── Histórico da OS ───────── */

export const ACAO_DESVINCULADO = "Equipamento desvinculado da OS";
export const ACAO_DESVINCULADO_APAGADO = "Equipamento desvinculado com registros apagados";
export const ACAO_DESVINCULADO_MOVIDO = "Equipamento desvinculado com registros movidos";
export const ACAO_REMOVIDO_RECUPERADO = "Equipamento desvinculado recuperado";

/** "7 fotos, 3 respostas e 1 material" (o histórico; sem o "neste equipamento") */
export function textoContagem(q: OQueExiste): string {
  return textoOQueExiste(q).replace(/ neste equipamento$/, "");
}
