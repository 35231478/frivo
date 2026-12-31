/**
 * A1 — CÂMERA GUIADA COM ANTES E DEPOIS AUTOMÁTICO (app do técnico). Regras puras, as mesmas no aparelho, no servidor
 * e nos testes; a tela (components/tecnico/fotos-antes-depois.tsx) só desenha.
 *
 *  - Uma câmera por equipamento. O técnico não escolhe aba: o GRUPO da foto vem do passo.
 *    - A primeira sequência é ANTES.
 *    - Depois do toque "Iniciar limpeza" (operação `iniciarLimpeza`, guardada no vínculo), as fotos são DEPOIS.
 *    - Ao VOLTAR ao equipamento que já tem fotos (antes ou depois), as fotos são DEPOIS: ele já passou pelo antes.
 *  - Errou o grupo: a foto se move de ANTES para DEPOIS e vice-versa (arrastando ou pelo menu da foto) — operação
 *    `fotoMomento`, só para as fotos do equipamento (as de item do checklist não têm antes/depois). Quem pode mover é
 *    quem pode excluir (N8: no app, só quem tirou; o escritório segue com a permissão da OS).
 *  - Vale para o tipo de OS com o perfil "antes e depois automático" (o padrão de fábrica: lib/os/perfil-tipo-os).
 *    "Em abas" e a vistoria continuam como antes.
 */
import { z } from "zod";
import type { FotoTela, NovaOperacao } from "@/lib/tecnico/offline/tipos";

export type MomentoFoto = "ANTES" | "DEPOIS";
export const MOMENTOS: readonly MomentoFoto[] = ["ANTES", "DEPOIS"];
export const ROTULO_GRUPO: Record<MomentoFoto, string> = { ANTES: "Antes", DEPOIS: "Depois" };
/** O passo da câmera (o mesmo rótulo das abas "em abas" e da legenda do sistema) */
export const ROTULO_PASSO_CAMERA: Record<MomentoFoto, string> = { ANTES: "Foto antes", DEPOIS: "Foto depois" };
export const ROTULO_INICIAR_LIMPEZA = "Iniciar limpeza";
export const ROTULO_LIMPEZA_INICIADA = "Limpeza iniciada";
/** QA-60: a OS que não é de limpeza (sem tipo, corretiva, instalação…) não diz limpeza; o mesmo passo vira "Iniciar atendimento" */
export const ROTULO_INICIAR_ATENDIMENTO = "Iniciar atendimento";
export const ROTULO_ATENDIMENTO_INICIADO = "Atendimento iniciado";
/**
 * O serviço é de limpeza? Pelo modelo do relatório (Higienização, Preventiva) ou pelo nome do tipo (higienização,
 * limpeza, preventiva, PMOC). Varredura do app (22/12): antes, toda OS com tipo dizia limpeza, também a corretiva e a
 * instalação.
 */
export function servicoDeLimpeza(tipoOs: unknown): boolean {
  if (!tipoOs || typeof tipoOs !== "object") return false;
  const { nome, modeloRelatorio } = tipoOs as { nome?: unknown; modeloRelatorio?: unknown };
  if (modeloRelatorio === "HIGIENIZACAO" || modeloRelatorio === "PREVENTIVA") return true;
  const n = typeof nome === "string" ? nome.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase() : "";
  return /higieniz|limpez|preventiv|pmoc/.test(n);
}
export const rotuloIniciarPasso = (tipoOs: unknown) => (servicoDeLimpeza(tipoOs) ? ROTULO_INICIAR_LIMPEZA : ROTULO_INICIAR_ATENDIMENTO);
export const rotuloPassoIniciado = (tipoOs: unknown) => (servicoDeLimpeza(tipoOs) ? ROTULO_LIMPEZA_INICIADA : ROTULO_ATENDIMENTO_INICIADO);
export const outroMomento = (m: MomentoFoto): MomentoFoto => (m === "ANTES" ? "DEPOIS" : "ANTES");
export const rotuloMover = (para: MomentoFoto) => `Mover para ${ROTULO_GRUPO[para]}`;

/** As fotos do equipamento que estão num grupo (sem item do checklist) */
export const fotosDoGrupo = <T extends Pick<FotoTela, "itemId" | "momento">>(fotos: readonly T[], m: MomentoFoto): T[] =>
  fotos.filter((f) => !f.itemId && f.momento === m);

/** O que o equipamento tinha quando a tela abriu (o "voltar ao equipamento") */
export interface AoAbrir { antes: number; depois: number }
export const contarAoAbrir = (fotos: readonly Pick<FotoTela, "itemId" | "momento">[]): AoAbrir =>
  ({ antes: fotosDoGrupo(fotos, "ANTES").length, depois: fotosDoGrupo(fotos, "DEPOIS").length });

/**
 * O passo da câmera. `antesAgora` e `antesMinimo` (QA-01): as fotos de antes que o equipamento tem e o mínimo do tipo de
 * OS (lib/tecnico/fotos-minimas; 0 ou ausente = sem mínimo, como antes). `situacaoEscolhida`: o técnico já disse como o
 * equipamento ficou (Normal, Atenção ou Parado).
 */
export interface PassoCamera { limpezaIniciada: boolean; aoAbrir: AoAbrir; antesAgora?: number; antesMinimo?: number; situacaoEscolhida?: boolean }

/** QA-01: o equipamento ainda não tem as fotos de antes que o tipo de OS pede */
export const faltaFotoAntes = (p: PassoCamera) => (p.antesMinimo ?? 0) > (p.antesAgora ?? 0);

/**
 * Com a foto de antes e a situação escolhida, o serviço está feito, mesmo sem o toque em "Iniciar": no aparelho sem a
 * câmera do app, a do celular não inicia sozinha, e a foto do serviço pronto ia para "Antes".
 */
const servicoFeito = (p: PassoCamera) => !!p.situacaoEscolhida && (p.antesAgora ?? 0) > 0;

/**
 * Para qual grupo vai a PRÓXIMA foto da câmera do equipamento:
 *  - QA-01: faltando as fotos de antes que o tipo de OS pede: ANTES, em qualquer passo (antes, "Iniciar limpeza" sem
 *    foto de antes deixava a câmera só em Depois, e o Concluir travava sem saída visível);
 *  - "Iniciar limpeza" já tocado (neste aparelho ou em outro): DEPOIS;
 *  - com a foto de antes e a situação já escolhida: DEPOIS;
 *  - a tela abriu com fotos de antes ou de depois (voltou ao equipamento): DEPOIS;
 *  - senão (a primeira passagem, ainda antes da limpeza): ANTES — também a segunda sequência da mesma visita.
 */
export function momentoDaCamera(p: PassoCamera): MomentoFoto {
  if (faltaFotoAntes(p)) return "ANTES";
  if (p.limpezaIniciada || servicoFeito(p)) return "DEPOIS";
  if (p.aoAbrir.antes > 0 || p.aoAbrir.depois > 0) return "DEPOIS";
  return "ANTES";
}

/** "Iniciar limpeza" aparece na primeira passagem, antes do toque (depois do toque, ou de volta ao equipamento, some) */
export const mostrarIniciarLimpeza = (p: PassoCamera) => !p.limpezaIniciada && !servicoFeito(p) && p.aoAbrir.antes === 0 && p.aoAbrir.depois === 0;

/**
 * QA-01: o botão do passo na aba Antes e depois. Faltando a foto de antes, "Tirar foto de antes" (abre a câmera em Antes)
 * no lugar de "Iniciar limpeza", que só aparece com o antes feito. As abas continuam livres: o passo guia, não trava.
 */
export type BotaoDoPasso = "foto-antes" | "iniciar-limpeza" | null;
export function botaoDoPasso(p: PassoCamera): BotaoDoPasso {
  if (faltaFotoAntes(p)) return "foto-antes";
  return mostrarIniciarLimpeza(p) ? "iniciar-limpeza" : null;
}
export const ROTULO_TIRAR_FOTO_ANTES = "Tirar foto de antes";

/** A foto (do aparelho ou do servidor) pelo id que a fila entende */
export const refFoto = (f: Pick<FotoTela, "id" | "clientId">) => (f.clientId ? { clientId: f.clientId } : { id: f.id! });

/** A operação que move a foto para o outro grupo; null = já está lá, ou é foto de item (não tem antes/depois) */
export function operacaoMoverFoto(atividadeId: string, f: Pick<FotoTela, "id" | "clientId" | "itemId" | "momento">, para: MomentoFoto): NovaOperacao | null {
  if (f.itemId || f.momento === para || (!f.id && !f.clientId)) return null;
  return { tipo: "fotoMomento", atividadeId, dados: { ...refFoto(f), momento: para } };
}

/** A gravação `fotoMomento` (a mesma validação no servidor e no aparelho) */
const idFoto = z.string().min(1).max(64);
export const fotoMomentoSchema = z.object({
  id: idFoto.optional(), clientId: idFoto.optional(),
  momento: z.enum(["ANTES", "DEPOIS"]),
}).strict().refine((d) => !!d.id !== !!d.clientId, { message: "Diga qual foto." });
export type FotoMomento = z.infer<typeof fotoMomentoSchema>;

export const MSG_FOTO_DE_ITEM = "Foto de item do checklist não tem antes e depois.";
/** N8: mover de grupo segue a regra de excluir (no app, só quem tirou) */
export const MSG_SO_QUEM_TIROU_MOVE = "Só quem tirou a foto pode mudar o grupo. Fale com o escritório.";
