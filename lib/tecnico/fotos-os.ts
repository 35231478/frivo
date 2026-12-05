/**
 * T2 (5 e 20): fotos da aba Fotos da OS no app — a FOTO PRIMEIRO, a classificação depois. "Tirar foto" abre a câmera
 * em sequência (várias, sem voltar à tela; "Concluir" fecha) e "Da galeria" escolhe várias. Cada foto ENTRA NA HORA
 * na fila como "Geral da OS", sem legenda (operação `fotoOs`; a da galeria leva a origem e a data em que foi tirada):
 * fechar a classificação sem mexer não perde nada. Depois, uma vez para o lote, o técnico pode dizer a que se referem e
 * a legenda (operação `fotoOsClassificar`).
 */
import { limparLegenda, ORIGEM_GALERIA, REFERENCIA_GERAL } from "@/lib/os/galeria";
import type { FotoTela, NovaOperacao } from "@/lib/tecnico/offline/tipos";
import { temAntesDepois, type PerfilTipoOs } from "@/lib/os/perfil-tipo-os";

/** Uma foto tirada ou escolhida. `galeria`: veio da galeria do celular (com a data original, se houver) */
export interface FotoDoLote { id: string; dataUrl: string; galeria?: { tiradaEm: string | null } }

/** As fotos entram na hora: uma `fotoOs` por foto, como "Geral da OS", sem legenda */
export function operacoesDasFotos(atividadeId: string, fotos: FotoDoLote[]): NovaOperacao[] {
  return fotos.map((f) => ({
    tipo: "fotoOs" as const, atividadeId,
    dados: {
      dataUrl: f.dataUrl, equipamentoId: null, legenda: null, clientId: f.id,
      ...(f.galeria && { origem: ORIGEM_GALERIA, tiradaEm: f.galeria.tiradaEm }),
    },
  }));
}

/**
 * A classificação do lote (o equipamento e a legenda, iguais para todas). Ficou "Geral da OS" sem legenda (o que já
 * entrou): nada a enviar (null).
 */
export function operacaoDaClassificacao(atividadeId: string, fotos: { id: string | null; clientId: string | null }[], referencia: string, legenda: string): NovaOperacao | null {
  const texto = limparLegenda(legenda);
  const equipamentoId = !referencia || referencia === REFERENCIA_GERAL ? null : referencia;
  const refs = fotos.flatMap((f): { id?: string; clientId?: string }[] => (f.clientId ? [{ clientId: f.clientId }] : f.id ? [{ id: f.id }] : []));
  if (!refs.length || (!equipamentoId && !texto)) return null;
  return { tipo: "fotoOsClassificar" as const, atividadeId, dados: { fotos: refs, equipamentoId, legenda: texto } };
}

/** A legenda digitada só trava o envio quando está escrita e fora do tamanho (vazia vale: é opcional) */
export const legendaAceita = (legenda: string) => !legenda.trim() || !!limparLegenda(legenda);

/**
 * O aviso (que NÃO trava) ao concluir o equipamento sem foto de antes ou de depois, quando o tipo de OS tem essas abas.
 * null = nada a avisar.
 */
export function avisoFotosAntesDepois(perfil: PerfilTipoOs, fotos: Pick<FotoTela, "momento">[]): string | null {
  if (!temAntesDepois(perfil)) return null;
  const antes = fotos.some((f) => f.momento === "ANTES");
  const depois = fotos.some((f) => f.momento === "DEPOIS");
  if (antes && depois) return null;
  if (!antes && !depois) return "Sem foto de antes e de depois";
  return antes ? "Sem foto de depois" : "Sem foto de antes";
}
