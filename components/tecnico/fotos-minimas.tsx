"use client";
/**
 * Item 16 (2ª rodada do app) — o AVISO das fotos mínimas: a lista curta das salas sem foto (os mesmos cartões por bloco
 * da lista da OS, components/tecnico/cartao-equipamento), cada uma um atalho para o equipamento, e o que falta embaixo
 * ("Sem foto de antes"). O porquê fica no (i). Os botões (Seguir sem foto, Concluir mesmo assim, Voltar) são de quem usa.
 * Regras: lib/tecnico/fotos-minimas.ts.
 */
import type { ReactNode } from "react";
import { CartaoEquipamento, ListaPorBloco } from "@/components/tecnico/cartao-equipamento";
import { Dica } from "@/components/ui/dica";
import { estadoAoLadoDaFalta } from "@/lib/tecnico/estado-do-equipamento";
import { DICA_FOTOS_MINIMAS, TITULO_AVISO_FOTOS, textoFaltaFotos, type FotosMinimas, type SalaSemFoto } from "@/lib/tecnico/fotos-minimas";
import type { EquipamentoTela } from "@/lib/tecnico/offline/tipos";

export function AvisoFotosMinimas({ regra, salas, qrDe, onIr, titulo = true, dicaExtra, children }: {
  regra: FotosMinimas; salas: readonly SalaSemFoto<EquipamentoTela>[];
  /** g2-38: uma frase a mais no (i) (ex.: por que não há "Concluir mesmo assim") */
  dicaExtra?: string;
  /** O QR da etiqueta (o mesmo cartão da lista da OS) */
  qrDe?: (id: string) => string | null | undefined;
  /** O atalho: abre o equipamento */
  onIr: (equipamentoId: string) => void;
  /** Mostra a linha "Faltam fotos" com o (i) (sem ela, quem usa já tem o título, ex.: o da folha) */
  titulo?: boolean;
  /** Os botões embaixo */
  children?: ReactNode;
}) {
  const itens = salas.map((s) => ({ equipamento: s.e.equipamento, s }));
  return (
    <div className="space-y-3" data-aviso-fotos-minimas data-salas-sem-foto={salas.length}>
      <p className="flex items-center justify-between gap-2">
        {titulo
          ? <span className="text-base font-semibold text-ink" data-titulo-aviso-fotos>{TITULO_AVISO_FOTOS}</span>
          : <span className="text-sm font-semibold text-ink-muted tabular-nums" data-contagem-salas-sem-foto>{salas.length === 1 ? "1 sala" : `${salas.length} salas`}</span>}
        <Dica rotulo="Fotos mínimas" texto={dicaExtra ? `${DICA_FOTOS_MINIMAS(regra)} ${dicaExtra}` : DICA_FOTOS_MINIMAS(regra)} lado="esquerda" />
      </p>
      <ListaPorBloco itens={itens} noModal>
        {({ equipamento, s }) => (
          <CartaoEquipamento equipamento={equipamento} qr={qrDe?.(s.equipamentoId)} estado={estadoAoLadoDaFalta(s.e)} onClick={() => onIr(s.equipamentoId)}
            data-sala-sem-foto={s.equipamentoId}
            extra={<span className="block text-sm font-semibold text-ink" data-falta-foto>{textoFaltaFotos(s.falta)}</span>} />
        )}
      </ListaPorBloco>
      {children}
    </div>
  );
}
