"use client";

/**
 * A aba COMENTÁRIOS da OS, igual ao Field (parte 5): os botões "Comunicação interna" e "Comunicação externa" no topo
 * e uma conversa por vez, como no Field.
 *  - Interna: a conversa com o técnico (CHAT-1), a mesma da tela Conversas. O cliente nunca vê;
 *  - Externa: a conversa com o cliente, que ele vê no Portal e recebe por e-mail (components/os/ficha/comunicacao-externa);
 *  - Entre as equipes (Frivo): a conversa da OS (A26), só com ela ligada na empresa.
 * As não lidas aparecem no botão de cada conversa; o número na aba é o total (GET /api/ordens/[id]/conversa/nao-lidas,
 * que só conta). Abrir a conversa marca como lida, como sempre, e o número relê ao sair da aba.
 */
import { useEffect, useState } from "react";
import { ComentariosOs, ConversaEntreEquipes } from "@/components/os/comentarios-os";
import { ComunicacaoExterna } from "@/components/os/ficha/comunicacao-externa";
import { cn } from "@/lib/utils";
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

/** A altura da conversa: a tela, menos o topo da OS, as abas e os botões */
// Como no Field, o campo de escrever fica à vista sem rolar: no computador, desconta também o aviso da garantia e a situação
const ALTURA_CONVERSA = "h-[calc(100dvh-23rem)] sm:h-[calc(100dvh-29rem)] min-h-[24rem] sm:min-h-[20rem]";

/** Os botões do topo, como no Field; "Entre as equipes" é do Frivo (só com a conversa ligada na empresa) */
export type CanalComentarios = "interna" | "externa" | "equipes";
export const ROTULO_CANAL: Record<CanalComentarios, string> = { interna: "Comunicação interna", externa: "Comunicação externa", equipes: "Entre as equipes" };

/** O canal que abre: o link da conversa entre as equipes abre ela; o resto, a interna */
export const canalInicial = (conversa: ConversaOs | null, equipesAtiva: boolean): CanalComentarios =>
  conversa === "equipes" && equipesAtiva ? "equipes" : "interna";

export function ComentariosAba({ osId, podeResponder, equipesAtiva, conversa, naoLidas }: {
  osId: string;
  podeResponder: boolean;
  /** A conversa entre as equipes ligada na empresa (Equipes › App do colaborador) */
  equipesAtiva: boolean;
  /** A conversa pedida pelo link (?aba=equipes, #conversa-os) */
  conversa: ConversaOs | null;
  /** As não lidas de cada conversa (o ponto no botão) */
  naoLidas?: NaoLidasOs;
}) {
  const [canal, setCanal] = useState<CanalComentarios>(() => canalInicial(conversa, equipesAtiva));
  useEffect(() => { setCanal(canalInicial(conversa, equipesAtiva)); }, [conversa, equipesAtiva]);
  const canais: CanalComentarios[] = equipesAtiva ? ["interna", "externa", "equipes"] : ["interna", "externa"];
  const ponto = (c: CanalComentarios) => (c === "interna" ? naoLidas?.tecnico ?? 0 : c === "equipes" ? naoLidas?.equipes ?? 0 : 0);
  // "Comentar para", como no Field: com a conversa entre as equipes ligada, a pessoa troca o destino sem subir a tela
  const comentarPara = (
    <label className="inline-flex min-w-0 items-center gap-2 text-sm text-ink-muted" data-comentar-para>
      Comentar para:
      {equipesAtiva ? (
        <select value={canal} onChange={(e) => setCanal(e.target.value as CanalComentarios)} aria-label="Comentar para"
          className="min-w-0 rounded bg-transparent text-sm font-semibold text-acento focus:outline-none focus-visible:ring-2 focus-visible:ring-acento cursor-pointer">
          <option value="interna">Técnicos da OS</option>
          <option value="equipes">Todas as equipes da OS</option>
        </select>
      ) : <span className="font-semibold text-ink">Técnicos da OS</span>}
    </label>
  );
  return (
    <div className="space-y-3" data-aba-comentarios data-conversa-pedida={conversa ?? ""} data-canal-comentarios={canal}>
      <div className="flex flex-wrap gap-2" role="group" aria-label="Qual comunicação" data-canais-comentarios>
        {canais.map((c) => (
          <button key={c} type="button" onClick={() => setCanal(c)} aria-pressed={canal === c} data-canal-comentario={c}
            className={cn("inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-sm font-medium transition-colors",
              canal === c ? "border-acento bg-acento text-white" : "border-surface-border bg-white text-ink-muted hover:text-ink")}>
            {ROTULO_CANAL[c]}
            {ponto(c) > 0 && <span className={cn("min-w-[1.25rem] rounded-full px-1.5 text-xs tabular-nums", canal === c ? "bg-white text-acento" : "bg-acento text-white")} data-nao-lidas-canal={c}>{ponto(c)}</span>}
          </button>
        ))}
      </div>
      {canal === "interna" && <div className="min-w-0" data-secao-conversa><ComentariosOs osId={osId} podeResponder={podeResponder} altura={ALTURA_CONVERSA} comentario={comentarPara} /></div>}
      {canal === "externa" && <div className="min-w-0" data-secao-comunicacao-externa><ComunicacaoExterna osId={osId} podeResponder={podeResponder} /></div>}
      {canal === "equipes" && equipesAtiva && (
        <div className="min-w-0" data-conversa-equipes>
          <ConversaEntreEquipes osId={osId} podeResponder={podeResponder} altura={ALTURA_CONVERSA} comentario={comentarPara} />
        </div>
      )}
    </div>
  );
}
