"use client";
/**
 * Item 14 (D3, 2ª rodada do app) — a folha "Faltam N" antes do Concluir pelo menu: no mesmo molde da folha "Faltam
 * fotos" (components/tecnico/fotos-minimas), a lista curta dos equipamentos a fazer com os mesmos cartões por bloco da
 * lista da OS (components/tecnico/cartao-equipamento), cada um um atalho para o equipamento, e o que acontece no (i).
 * Embaixo, "Seguir para concluir" (o Concluir de sempre) e "Voltar". Regras: lib/tecnico/faltam-ao-concluir.ts.
 */
import { CartaoEquipamento, ListaPorBloco } from "@/components/tecnico/cartao-equipamento";
import { Dica } from "@/components/ui/dica";
import { Modal } from "@/components/ui/modal";
import { estadoDoEquipamento } from "@/lib/tecnico/estado-do-equipamento";
import {
  DICA_FALTAM_AO_CONCLUIR, ROTULO_FICAM_NAO_ATENDIDOS, ROTULO_SEGUIR_PARA_CONCLUIR, tituloFaltamAoConcluir,
} from "@/lib/tecnico/faltam-ao-concluir";
import type { EquipamentoTela } from "@/lib/tecnico/offline/tipos";

export function FaltamAoConcluir({ pendentes, qrDe, onIr, onSeguir, onVoltar }: {
  /** Os equipamentos a fazer (lib/tecnico/faltam-ao-concluir › pendentesAoConcluir), na ordem da lista */
  pendentes: readonly EquipamentoTela[];
  /** O QR da etiqueta (o mesmo cartão da lista da OS) */
  qrDe?: (id: string) => string | null | undefined;
  /** O atalho: abre o equipamento */
  onIr: (equipamentoId: string) => void;
  /** Segue para o Concluir de sempre */
  onSeguir: () => void;
  onVoltar: () => void;
}) {
  return (
    <Modal aberto folha titulo={tituloFaltamAoConcluir(pendentes.length)} onFechar={onVoltar}>
      <div className="space-y-3" data-faltam-ao-concluir={pendentes.length}>
        <p className="flex items-center justify-between gap-2">
          <span className="text-sm font-semibold text-ink-muted" data-ficam-nao-atendidos>{ROTULO_FICAM_NAO_ATENDIDOS}</span>
          <Dica rotulo="Equipamentos a fazer" texto={DICA_FALTAM_AO_CONCLUIR} lado="esquerda" />
        </p>
        <ListaPorBloco itens={pendentes} noModal>
          {(e) => (
            <CartaoEquipamento equipamento={e.equipamento} qr={qrDe?.(e.equipamento.id)} estado={estadoDoEquipamento(e)}
              onClick={() => onIr(e.equipamento.id)} data-pendente-concluir={e.equipamento.id} />
          )}
        </ListaPorBloco>
        <button type="button" onClick={onSeguir} data-seguir-para-concluir
          className="w-full rounded-card border border-surface-border bg-white text-ink py-3 font-semibold touch-target">{ROTULO_SEGUIR_PARA_CONCLUIR}</button>
        <button type="button" onClick={onVoltar} data-voltar-faltam className="w-full rounded-card border border-surface-border py-3 font-semibold touch-target">Voltar</button>
      </div>
    </Modal>
  );
}
