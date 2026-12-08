/**
 * Item 15 (A26 no app): a CONTINUIDADE ENTRE EQUIPES NA MESMA OS, do lado do aparelho (regras puras, sem sinal também).
 * O servidor (PR #455, lib/os/continuidade*) manda no retrato da atividade a anterior, o recado desta atividade, a
 * conversa da OS e onde cada equipamento da OS já conta fora desta atividade. Aqui:
 *  - o bloco "Atendimento anterior" (quem fez, quando, o resumo e o recado);
 *  - o selo do equipamento já feito em outra atividade ("Feito em 05/12 por Equipe B");
 *  - o "Atender de novo (refazer)" do vínculo que o servidor recusou (409 com `conflitos`);
 *  - o "Recado para a próxima equipe" que vai pela fila (op `recado`).
 */
import type { AnteriorRetrato, FeitoRetrato, RecadoRetrato } from "@/lib/os/continuidade-server";
import type { ConflitoEquipamento } from "@/lib/os/continuidade";
import { lerChaveConversa, type ChaveConversa } from "@/lib/chat/canais";
import { chaveDiaBR } from "@/lib/fuso";
import type { ExecucaoTela, NovaOperacao, OperacaoFila } from "@/lib/tecnico/offline/tipos";

export { RECADO_MAX } from "@/lib/os/continuidade";
export type { FeitoRetrato };

/** A continuidade no retrato da atividade (GET /api/tecnico/atividades/:id). `feitos` ausente = retrato antigo */
export interface ContinuidadeRetrato {
  anterior: AnteriorRetrato | null;
  recado: RecadoRetrato;
  conversaOs: { chave: string; somenteLeitura: boolean } | null;
  feitos?: FeitoRetrato[];
}

/** Um conflito da recusa do vínculo (409), como o servidor manda em `extra.conflitos` e a fila guarda */
export type ConflitoNaFila = ConflitoEquipamento & { mensagem?: string };

/** "05/12" (o dia no fuso da operação) */
export const dataCurta = (iso: string) => chaveDiaBR(iso).split("-").reverse().slice(0, 2).join("/");

/** O selo do equipamento que já conta em outra atividade da OS: "Feito em 05/12 por Equipe B" / "Em aberto com Ana" */
export function textoSelo(f: Pick<FeitoRetrato, "tipo" | "em" | "por">): string {
  if (f.tipo === "EM_ABERTO") return f.por ? `Em aberto com ${f.por}` : "Em aberto em outra atividade";
  if (!f.em && !f.por) return "Feito em outra atividade";
  return `Feito${f.em ? ` em ${dataCurta(f.em)}` : ""}${f.por ? ` por ${f.por}` : ""}`;
}

/** Onde cada equipamento já conta fora desta atividade (equipamentoId → onde); retrato antigo = nenhum */
export function feitosPorEquipamento(c: Pick<ContinuidadeRetrato, "feitos"> | null | undefined): Map<string, FeitoRetrato> {
  return new Map((c?.feitos ?? []).map((f) => [f.equipamentoId, f]));
}

/** Os marcados que só entram com "Atender de novo (refazer)": já atendidos ou em aberto em outra atividade da OS */
export function precisamRefazer(ids: readonly string[], feitos: ReadonlyMap<string, FeitoRetrato>): string[] {
  return ids.filter((id) => feitos.has(id));
}

/** O bloco "Atendimento anterior" da OS: a atividade anterior e o recado que esta mesma atividade trouxe da visita anterior */
export interface BlocoAnterior {
  anterior: AnteriorRetrato | null;
  /** O recado desta atividade, deixado numa visita anterior dela (encerrada sem concluir e reagendada) */
  visita: RecadoRetrato | null;
  /** A linha de cima: quem e quando (o mais recente dos dois) */
  quem: string | null;
  quando: string | null;
  /** A linha de baixo: o recado (o mais recente), senão o resumo da anterior */
  texto: { rotulo: "Recado" | "Resumo"; valor: string } | null;
  /** P-08: o número da outra OS de onde veio a anterior (a linha de cima mostra, sem o recado da visita); null = a mesma OS */
  outraOs: string | null;
  conversa: { chave: ChaveConversa; somenteLeitura: boolean } | null;
}

/**
 * O bloco aparece quando a OS tem atividade anterior (a ligada a esta, ou a última concluída) ou quando esta atividade
 * voltou com o recado de uma visita anterior dela. O recado desta atividade só conta com ela aberta de novo: na visita
 * que o deixou (encerrada agora, ou concluída), ele é de quem está com o aparelho, não da outra equipe.
 */
export function blocoAnterior(c: ContinuidadeRetrato | null | undefined, x: Pick<ExecucaoTela, "atividade" | "naoConcluida">): BlocoAnterior | null {
  if (!c) return null;
  const aberta = x.atividade.status !== "CONCLUIDA" && x.atividade.status !== "CANCELADA" && !x.naoConcluida;
  const visita = aberta && c.recado?.recado ? c.recado : null;
  const anterior = c.anterior ?? null;
  if (!anterior && !visita) return null;
  const recado = visita?.recado ?? anterior?.recado ?? null;
  return {
    anterior, visita,
    quem: visita ? visita.recadoPor : anterior!.executores,
    quando: visita ? visita.recadoEm : anterior!.concluidaEm,
    texto: recado ? { rotulo: "Recado", valor: recado } : anterior?.resumo ? { rotulo: "Resumo", valor: anterior.resumo } : null,
    outraOs: anterior?.outraOs ?? null,
    // P-08: a conversa é a DESTA OS; quem atendeu na outra OS não está nela (sem o recado da visita, não há com quem falar)
    conversa: c.conversaOs && !atendeuSoEu(anterior, visita) && (visita || !anterior?.outraOs)
      ? { chave: lerChaveConversa(c.conversaOs.chave), somenteLeitura: c.conversaOs.somenteLeitura } : null,
  };
}

/**
 * g2-59: o que o bloco mostra (a anterior e o recado da visita anterior) foi todo de quem está com o aparelho? Então
 * não há com quem falar: sem o "Falar com quem atendeu". `souEu` ausente (retrato antigo guardado no aparelho) = não
 * se sabe, e o botão aparece como antes.
 */
export function atendeuSoEu(anterior: Pick<AnteriorRetrato, "souEu"> | null, visita: Pick<RecadoRetrato, "souEu"> | null): boolean {
  if (!anterior && !visita) return false;
  return (!anterior || anterior.souEu === true) && (!visita || visita.souEu === true);
}

/** O botão da conversa da OS: com ela só para leitura, não convida a escrever */
export const rotuloConversaOs = (somenteLeitura: boolean) => (somenteLeitura ? "Ver conversa da OS" : "Falar com quem atendeu");

/**
 * O vínculo (ou o QR) que o servidor recusou porque o equipamento já conta em outra atividade da OS (409 com
 * `conflitos`): a tela oferece "Atender de novo (refazer)" ou "Deixar de fora". Outra recusa: null.
 */
export function conflitosDaFila(o: Pick<OperacaoFila, "estado" | "tipo" | "status"> & { conflitos?: ConflitoNaFila[] | null }): ConflitoNaFila[] | null {
  if (o.estado !== "erro" || (o.tipo !== "vincular" && o.tipo !== "scan") || o.status !== 409) return null;
  return o.conflitos?.length ? o.conflitos : null;
}

/** "Já atendido em Preventiva" / "Em aberto em Corretiva" (a linha curta do cartão da recusa) */
export const textoConflito = (c: Pick<ConflitoEquipamento, "tipo">, atividade: string | null) =>
  `${c.tipo === "ATENDIDO" ? "Já atendido" : "Em aberto"}${atividade ? ` em ${atividade}` : " em outra atividade"}`;

/** A operação do recado (vazio: nenhuma; o recado é opcional e vazio não apaga o de antes) */
export function opsDoRecado(atividadeId: string, texto: string): NovaOperacao[] {
  const t = texto.trim();
  return t ? [{ tipo: "recado", atividadeId, dados: { texto: t } }] : [];
}

/** O Concluir pede o recado quando a atividade deixa equipamento não atendido (a próxima equipe vai voltar nele) */
export const pedeRecadoNoConcluir = (x: Pick<ExecucaoTela, "conclusao">) => (x.conclusao.naoAtendidos ?? 0) > 0;
