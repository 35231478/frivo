/**
 * T2 (20): fotos da aba Fotos da OS no app — a FOTO PRIMEIRO, a classificação depois. O técnico tira (ou escolhe da
 * galeria) uma ou várias fotos; depois diz, de uma vez para o lote, a que se referem e (se quiser) a legenda.
 * Cada foto vira uma operação `fotoOs` da fila (a da galeria leva a origem e a data em que foi tirada).
 */
import { limparLegenda, ORIGEM_GALERIA, REFERENCIA_GERAL } from "@/lib/os/galeria";
import type { FotoTela, NovaOperacao } from "@/lib/tecnico/offline/tipos";
import { temAntesDepois, type PerfilTipoOs } from "@/lib/os/perfil-tipo-os";

/** Uma foto do lote, ainda sem classificação. `galeria`: veio da galeria do celular (com a data original, se houver) */
export interface FotoDoLote { id: string; dataUrl: string; galeria?: { tiradaEm: string | null } }

/**
 * As operações do lote: uma `fotoOs` por foto, todas com a MESMA referência (equipamento da OS ou Geral) e a mesma
 * legenda (vazia = sem legenda). Sem referência, nada sai.
 */
export function operacoesDoLote(atividadeId: string, lote: FotoDoLote[], referencia: string, legenda: string): NovaOperacao[] {
  if (!referencia) return [];
  const texto = limparLegenda(legenda);
  return lote.map((f) => ({
    tipo: "fotoOs" as const, atividadeId,
    dados: {
      dataUrl: f.dataUrl, equipamentoId: referencia === REFERENCIA_GERAL ? null : referencia, legenda: texto, clientId: f.id,
      ...(f.galeria && { origem: ORIGEM_GALERIA, tiradaEm: f.galeria.tiradaEm }),
    },
  }));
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
