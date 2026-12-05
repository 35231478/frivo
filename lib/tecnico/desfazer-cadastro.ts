/**
 * N6 — o técnico desfaz o PRÓPRIO cadastro de equipamento feito em campo, antes de concluir a atividade. Regras puras
 * (aparelho e servidor):
 *  - ainda na fila (não subiu): sai a gravação do cadastro e o que foi gravado no equipamento (nada chegou ao servidor);
 *  - já no servidor: a operação `desfazerCadastroEquipamento` tira o vínculo da OS e, se o equipamento não tem mais
 *    nada ligado, apaga o equipamento (lib/execucao/desfazer-cadastro);
 *  - "próprio": o equipamento não guarda quem cadastrou — vale o histórico da OS que o cadastro em campo grava
 *    ("Equipamento cadastrado em campo", com o usuário), no instante em que o equipamento nasceu (`quemCadastrou`).
 */
import { z } from "zod";
import type { ExecucaoTela, OperacaoFila, RetratoAtividade } from "@/lib/tecnico/offline/tipos";

export const desfazerCadastroSchema = z.object({ equipamentoId: z.string().min(1).max(64) }).strict();
export type DesfazerCadastro = z.infer<typeof desfazerCadastroSchema>;

/** A ação do histórico da OS que o cadastro em campo grava (lib/execucao/cadastro-campo) */
export const ACAO_CADASTRO_CAMPO = "Equipamento cadastrado em campo";
/** A ação do histórico da OS quando o técnico desfaz */
export const ACAO_CADASTRO_DESFEITO = "Cadastro de equipamento desfeito em campo";
/** O histórico do cadastro sai logo depois do equipamento (fotos e QR no meio): até esta distância, é dele */
export const JANELA_CADASTRO_MS = 60_000;

export const MSG_DESFAZER_NAO_FOI_VOCE = "Só quem cadastrou o equipamento em campo pode desfazer o cadastro.";
export const MSG_DESFAZER_ESCRITORIO_MEXEU =
  "O escritório já alterou este equipamento: o cadastro não pode mais ser desfeito pelo app. Fale com o escritório.";
export const MSG_DESFAZER_CONCLUIDA = "Atividade concluída: o cadastro não pode mais ser desfeito.";
/** A mesma regra de tirar o equipamento da atividade no escritório (DELETE do vínculo) */
export const MSG_VINCULO_COM_EXECUCAO =
  "Este equipamento já tem checklist, fotos ou formulário nesta atividade: para não perder o que foi feito, marque-o como “não atendido” na execução em vez de remover.";
export const MSG_DESFAZER_SUBINDO = "O cadastro está subindo agora. Espere sincronizar e tente de novo.";
export const MSG_DESFAZER_GRAVACOES_SUBINDO = "Há gravações deste equipamento subindo agora. Espere sincronizar e tente de novo.";
export const MSG_DESFEITO_APARELHO = "Cadastro desfeito: o equipamento saiu da OS e do aparelho.";
export const MSG_DESFEITO_SERVIDOR = "Cadastro desfeito: o equipamento sai da OS. O servidor confirma ao sincronizar.";
export const MSG_JA_DESFEITO = "O escritório já tinha tirado este equipamento da OS.";
export const TEXTO_CONFIRMAR_SERVIDOR =
  "O equipamento sai desta OS. Se não tiver outros registros (outras OS, fotos, histórico), sai também do cadastro do cliente.";

/**
 * Quem cadastrou em campo o equipamento que nasceu em `criadoEm`, pelo histórico da OS: as linhas do cadastro em campo
 * logo depois (JANELA_CADASTRO_MS). Nenhuma = não foi cadastro em campo nesta OS (undefined); de mais de uma pessoa =
 * não dá para saber (null: ninguém desfaz).
 */
export function quemCadastrou(criadoEm: Date, historico: readonly { usuarioId: string; criadoEm: Date }[]): string | null | undefined {
  const t = criadoEm.getTime();
  const perto = historico.filter((h) => h.criadoEm.getTime() >= t - 1000 && h.criadoEm.getTime() <= t + JANELA_CADASTRO_MS);
  if (!perto.length) return undefined;
  const quem = new Set(perto.map((h) => h.usuarioId));
  return quem.size === 1 ? perto[0].usuarioId : null;
}

/** A gravação do cadastro deste equipamento na fila deste aparelho (em qualquer estado) */
export function cadastroNaFila(fila: readonly OperacaoFila[], atividadeId: string, equipamentoId: string): OperacaoFila | null {
  return fila.find((o) => o.atividadeId === atividadeId && o.tipo === "cadastrarEquipamento" && o.dados.id === equipamentoId) ?? null;
}

const dadosDe = (o: OperacaoFila): Record<string, unknown> | null =>
  ("dados" in o && o.dados && typeof o.dados === "object" ? (o.dados as Record<string, unknown>) : null);

/**
 * As gravações AINDA NÃO CONFIRMADAS que dependem do equipamento: as dele (checklist, foto, áudio, formulário,
 * atendido), as que apontam para ele (foto do serviço, material, serviço extra, equipamento da foto do chat) e as que
 * seguem essas pelo id do aparelho (legenda ou exclusão da foto, foto do extra…). A MENSAGEM do chat fica (não é o
 * serviço). Em ordem.
 */
export function gravacoesDoEquipamento(fila: readonly OperacaoFila[], atividadeId: string, equipamentoId: string): OperacaoFila[] {
  const ordem = fila.filter((o) => o.atividadeId === atividadeId && o.estado !== "enviada" && o.tipo !== "comentario" && o.tipo !== "cadastrarEquipamento")
    .sort((a, b) => (a.seq ?? 0) - (b.seq ?? 0));
  const ids = new Set<string>();
  const saem: OperacaoFila[] = [];
  for (const o of ordem) {
    const d = dadosDe(o);
    const direto = ("equipamentoId" in o && o.equipamentoId === equipamentoId) || d?.equipamentoId === equipamentoId;
    const segue = (typeof d?.clientId === "string" && ids.has(d.clientId)) || (typeof d?.servicoClientId === "string" && ids.has(d.servicoClientId));
    if (!direto && !segue) continue;
    saem.push(o);
    if (typeof d?.clientId === "string") ids.add(d.clientId);
  }
  return saem;
}

/** O ⋯ do equipamento oferece "Desfazer cadastro"? Cadastrado por quem está com o aparelho, antes de concluir */
export function podeDesfazerCadastro(x: ExecucaoTela, fila: readonly OperacaoFila[], equipamentoId: string): boolean {
  if (x.bloqueada || x.atividade.status === "CONCLUIDA" || x.atividade.status === "CANCELADA") return false;
  const e = x.equipamentos.find((q) => q.equipamento.id === equipamentoId);
  if (!e) return false;
  return !!e.cadastradoPorMim || !!cadastroNaFila(fila, x.atividade.id, equipamentoId);
}

export type PlanoDesfazer =
  | { ok: true; onde: "aparelho" | "servidor"; retirar: number[]; gravacoes: number }
  | { ok: false; motivo: string };

/**
 * Como desfazer: o cadastro ainda no aparelho sai da fila com o que depende dele; o que já subiu vira a operação de
 * desfazer no servidor (as gravações dele que ainda não subiram saem antes — subindo, o servidor recusaria). O que o
 * servidor já tem de checklist, fotos ou formulário nesta atividade segura o desfazer (a regra do escritório).
 */
export function planoDesfazer(r: RetratoAtividade, fila: readonly OperacaoFila[], equipamentoId: string): PlanoDesfazer {
  const atividadeId = r.execucao.atividade.id;
  const deps = gravacoesDoEquipamento(fila, atividadeId, equipamentoId);
  const cad = cadastroNaFila(fila, atividadeId, equipamentoId);
  if (cad && cad.estado !== "enviada") return { ok: true, onde: "aparelho", retirar: [cad.seq!, ...deps.map((o) => o.seq!)], gravacoes: deps.length };
  const noServidor = r.execucao.equipamentos.find((q) => q.equipamento.id === equipamentoId);
  const temExecucao = !!noServidor && (Object.keys(noServidor.respostas).length > 0 || noServidor.fotos.length > 0
    || Object.values(noServidor.formulario?.respostas ?? {}).some((v) => !!(v.resposta ?? "").trim() || !!v.arquivoUrl));
  const subiu = fila.some((o) => o.atividadeId === atividadeId && o.estado === "enviada" && "equipamentoId" in o && o.equipamentoId === equipamentoId);
  if (temExecucao || subiu) return { ok: false, motivo: MSG_VINCULO_COM_EXECUCAO };
  return { ok: true, onde: "servidor", retirar: deps.map((o) => o.seq!), gravacoes: deps.length };
}

/** O texto da confirmação */
export function textoConfirmarDesfazer(p: Extract<PlanoDesfazer, { ok: true }>): string {
  const junto = p.gravacoes ? ` ${p.gravacoes === 1 ? "A gravação feita nele neste aparelho sai junto." : `As ${p.gravacoes} gravações feitas nele neste aparelho saem junto.`}` : "";
  return p.onde === "aparelho" ? `O cadastro ainda não subiu: o equipamento sai da OS e do aparelho.${junto}` : `${TEXTO_CONFIRMAR_SERVIDOR}${junto}`;
}
