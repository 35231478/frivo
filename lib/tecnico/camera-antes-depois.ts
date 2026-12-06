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
export const ROTULO_PASSO_CAMERA: Record<MomentoFoto, string> = { ANTES: "Foto antes do serviço", DEPOIS: "Foto depois do serviço" };
export const ROTULO_INICIAR_LIMPEZA = "Iniciar limpeza";
export const ROTULO_LIMPEZA_INICIADA = "Limpeza iniciada";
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
 * Para qual grupo vai a PRÓXIMA foto da câmera do equipamento:
 *  - "Iniciar limpeza" já tocado (neste aparelho ou em outro): DEPOIS;
 *  - a tela abriu com fotos de antes ou de depois (voltou ao equipamento): DEPOIS;
 *  - senão (a primeira passagem, ainda antes da limpeza): ANTES — também a segunda sequência da mesma visita.
 */
export function momentoDaCamera(p: { limpezaIniciada: boolean; aoAbrir: AoAbrir }): MomentoFoto {
  if (p.limpezaIniciada) return "DEPOIS";
  if (p.aoAbrir.antes > 0 || p.aoAbrir.depois > 0) return "DEPOIS";
  return "ANTES";
}

/** "Iniciar limpeza" aparece enquanto a câmera ainda manda para ANTES (depois do toque, ou de volta ao equipamento, some) */
export const mostrarIniciarLimpeza = (p: { limpezaIniciada: boolean; aoAbrir: AoAbrir }) => momentoDaCamera(p) === "ANTES";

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
