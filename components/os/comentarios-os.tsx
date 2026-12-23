"use client";

import type { ReactNode } from "react";
import Link from "next/link";
import { MessageCircle, Users } from "lucide-react";
import { Dica } from "@/components/ui/dica";
import { ConversaEscritorio } from "@/components/chat/conversa-escritorio";
import { urlConversaEscritorio } from "@/lib/chat/regras";

/** A caixa da conversa; a altura é fixa na página e, na aba Comentários da OS, quem chama diz */
const CAIXA = "rounded-card border border-surface-border overflow-hidden";

/**
 * A aba Comentários da OS (era a gaveta "Conversa e histórico"): a CONVERSA da OS com o campo (CHAT-1), a mesma da
 * tela Conversas, aqui dentro da OS: todas as mensagens, de todas as atividades (a do app com a marca da atividade), em
 * tempo real; abrir marca como lida; escrever é de quem edita a OS; foto da câmera ou da galeria. O cliente nunca vê.
 */
export function ComentariosOs({ osId, podeResponder, altura = "h-[28rem]", comentario }: { osId: string; podeResponder: boolean; altura?: string; comentario?: ReactNode }) {
  return (
    <section className="space-y-3" data-comentarios-os id="comentarios">
      <div className="flex items-center justify-between gap-2">
        <h3 className="section-title inline-flex items-center gap-1.5"><MessageCircle className="w-4 h-4 text-ink-subtle" /> Conversa
          <Dica rotulo="Conversa" texto="Chat interno com o técnico, de todas as atividades da OS; o cliente não vê. A mesma conversa aparece em Conversas, no menu." lado="direita" />
        </h3>
        <Link href={urlConversaEscritorio(osId)} className="text-sm font-semibold text-primary-700 hover:underline" data-abrir-em-conversas>Abrir na tela de conversas</Link>
      </div>
      <ConversaEscritorio alvo={{ tipo: "os", osId }} comentario={comentario} podeEscrever={podeResponder} podeCorrigirFoto={podeResponder} className={`${altura} ${CAIXA}`} />
    </section>
  );
}

/**
 * A26: a aba Comentários da OS (era a gaveta "Conversa e histórico"): a CONVERSA DA OS entre as equipes — todos que tiveram atividade na OS e o escritório, numa conversa
 * só (no app, a mesma conversa na lista do Chat). Fica só para leitura depois de concluída a OS (os dias de Equipes ›
 * App do colaborador). O cliente nunca vê.
 */
export function ConversaEntreEquipes({ osId, podeResponder, altura = "h-[24rem]", comentario }: { osId: string; podeResponder: boolean; altura?: string; comentario?: ReactNode }) {
  return (
    <section className="space-y-3" data-conversa-entre-equipes id="conversa-os">
      <h3 className="section-title inline-flex items-center gap-1.5"><Users className="w-4 h-4 text-ink-subtle" /> Conversa entre as equipes
        <Dica rotulo="Conversa entre as equipes" texto="O escritório e todos que tiveram atividade nesta OS, numa conversa só. Depois de concluída a OS, fica só para leitura." lado="direita" />
      </h3>
      <ConversaEscritorio alvo={{ tipo: "conversaOs", osId }} comentario={comentario} podeEscrever={podeResponder} className={`${altura} ${CAIXA}`} />
    </section>
  );
}
