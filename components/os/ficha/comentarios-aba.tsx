"use client";

/**
 * OS aberta no jeito do Field (parte 1): a aba COMENTÁRIOS. Era a gaveta "Conversa e histórico" (o Histórico virou a
 * aba ao lado). As duas conversas ficam lado a lado, como as duas comunicações do Field (no celular, uma embaixo da
 * outra):
 *  - Com o técnico: a conversa com o campo (CHAT-1), a mesma da tela Conversas;
 *  - Entre as equipes: a conversa da OS (A26), só com ela ligada na empresa. Não tem no Field: fica até o Edione
 *    confirmar (docs/os-field/perguntas.md, lista, item 7).
 * O número na aba são as mensagens não lidas (GET /api/ordens/[id]/conversa/nao-lidas, que só conta); abrir a
 * conversa marca como lida, como sempre, e o número relê ao sair da aba.
 */
import { useEffect, useRef, useState } from "react";
import { ComentariosOs, ConversaEntreEquipes } from "@/components/os/comentarios-os";
import type { ConversaOs } from "@/lib/os/abas";

export interface NaoLidasOs { tecnico: number; equipes: number }

/** As não lidas da OS: lê ao montar e quando `versao` muda (saiu da aba Comentários) */
export function useNaoLidasDaOs(osId: string, versao: number): NaoLidasOs {
  const [n, setN] = useState<NaoLidasOs>({ tecnico: 0, equipes: 0 });
  useEffect(() => {
    let vivo = true;
    fetch(`/api/ordens/${osId}/conversa/nao-lidas`, { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => { if (vivo && d) setN({ tecnico: Number(d.tecnico) || 0, equipes: d.equipesAtiva ? Number(d.equipes) || 0 : 0 }); })
      .catch(() => {});
    return () => { vivo = false; };
  }, [osId, versao]);
  return n;
}

/** A altura de cada conversa: a tela, menos o topo da OS e as abas */
const ALTURA_CONVERSA = "h-[calc(100dvh-20rem)] min-h-[24rem]";

export function ComentariosAba({ osId, podeResponder, equipesAtiva, conversa }: {
  osId: string;
  podeResponder: boolean;
  /** A conversa entre as equipes ligada na empresa (Equipes › App do colaborador) */
  equipesAtiva: boolean;
  /** A conversa pedida pelo link (?aba=equipes, #conversa-os): no celular, a tela rola até ela */
  conversa: ConversaOs | null;
}) {
  const equipesRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (conversa === "equipes" && equipesAtiva) equipesRef.current?.scrollIntoView?.({ behavior: "smooth", block: "start" });
  }, [conversa, equipesAtiva]);
  return (
    <div className={equipesAtiva ? "grid gap-5 lg:grid-cols-2" : "max-w-3xl"} data-aba-comentarios data-conversa-pedida={conversa ?? ""}>
      <div className="min-w-0" data-secao-conversa><ComentariosOs osId={osId} podeResponder={podeResponder} altura={ALTURA_CONVERSA} /></div>
      {equipesAtiva && (
        <div ref={equipesRef} className="min-w-0 scroll-mt-4" data-conversa-equipes>
          <ConversaEntreEquipes osId={osId} podeResponder={podeResponder} altura={ALTURA_CONVERSA} />
        </div>
      )}
    </div>
  );
}
