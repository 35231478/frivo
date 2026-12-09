"use client";

/**
 * Ficha da OS, parte 4: a GAVETA "Conversa e histórico". O botão do cabeçalho abre, à direita, sem sair da OS:
 *  - Com o técnico: a conversa com o campo (CHAT-1), a mesma da tela Conversas;
 *  - Entre as equipes: a conversa da OS (A26), só com ela ligada na empresa;
 *  - Histórico: o resumo e o registro completo, com os filtros Tudo, Atendimento, Valores e Sistema.
 * O número no botão e nas abas são as mensagens não lidas (GET /api/ordens/[id]/conversa/nao-lidas, que só conta);
 * abrir a conversa marca como lida, como sempre, e o número relê ao fechar a gaveta.
 */
import { useCallback, useEffect, useState } from "react";
import { History, MessageCircle, Users } from "lucide-react";
import { Drawer } from "@/components/ui/drawer";
import { ComentariosOs, ConversaEntreEquipes } from "@/components/os/comentarios-os";
import { HistoricoOs } from "@/components/os/ficha/historico-os";
import { TITULO_ABA_GAVETA, TITULO_GAVETA, type AbaGaveta } from "@/lib/os/abas";
import { cn } from "@/lib/utils";

export interface NaoLidasOs { tecnico: number; equipes: number }

/** As não lidas da OS: lê ao montar e quando `versao` muda (a gaveta fechou) */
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

/** A altura da conversa dentro da gaveta: a tela toda, menos o topo da gaveta, as abas e o título da conversa */
const ALTURA_CONVERSA = "h-[calc(100dvh-14rem)] min-h-[20rem]";

export function GavetaConversa({ osId, aba, onAba, onFechar, podeResponder, equipesAtiva, historico, naoLidas }: {
  osId: string;
  /** A aba aberta (null = gaveta fechada) */
  aba: AbaGaveta | null;
  onAba: (a: AbaGaveta) => void;
  onFechar: () => void;
  podeResponder: boolean;
  /** A conversa entre as equipes ligada na empresa (Equipes › App do colaborador) */
  equipesAtiva: boolean;
  historico: any[];
  naoLidas: NaoLidasOs;
}) {
  // Com a conversa entre as equipes desligada, o link antigo que pedia por ela abre a conversa com o técnico
  const ativa: AbaGaveta | null = aba === "equipes" && !equipesAtiva ? "tecnico" : aba;
  // A aba aberta já foi lida: o número dela some na hora (o servidor confirma ao fechar)
  const [lidas, setLidas] = useState<Set<AbaGaveta>>(new Set());
  useEffect(() => { if (ativa) setLidas((s) => (s.has(ativa) ? s : new Set(s).add(ativa))); }, [ativa]);
  useEffect(() => { if (!aba) setLidas(new Set()); }, [aba]);
  const novos = useCallback((a: "tecnico" | "equipes") => (lidas.has(a) ? 0 : naoLidas[a]), [lidas, naoLidas]);

  const abas: { id: AbaGaveta; icone: typeof History; novos: number }[] = [
    { id: "tecnico", icone: MessageCircle, novos: novos("tecnico") },
    ...(equipesAtiva ? [{ id: "equipes" as const, icone: Users, novos: novos("equipes") }] : []),
    { id: "historico", icone: History, novos: 0 },
  ];

  // As abas ficam no conteúdo da gaveta (o componente comum não tem o número de não lidas), presas no alto ao rolar
  return (
    <Drawer aberto={!!ativa} onFechar={onFechar} titulo={TITULO_GAVETA}>
      <nav className="sticky -top-5 z-10 -mx-5 -mt-5 mb-4 flex gap-0.5 overflow-x-auto border-b border-surface-border bg-white px-3 sm:gap-1 sm:px-4"
        role="tablist" aria-label={TITULO_GAVETA}>
        {abas.map((a) => (
          <button key={a.id} type="button" role="tab" aria-selected={ativa === a.id} onClick={() => onAba(a.id)} data-aba-gaveta={a.id}
            className={cn("-mb-px flex items-center gap-1.5 whitespace-nowrap border-b-2 px-2 py-3 text-sm font-medium transition-colors sm:gap-2 sm:px-3",
              ativa === a.id ? "border-acento font-semibold text-acento" : "border-transparent text-ink-muted hover:text-ink")}>
            <a.icone className="hidden h-4 w-4 sm:block" aria-hidden /> {TITULO_ABA_GAVETA[a.id]}
            {a.novos > 0 && (
              <span className="min-w-[1.25rem] rounded-full bg-acento px-1.5 text-center text-[11px] font-semibold leading-5 text-white tabular-nums"
                data-aba-novos={a.novos} aria-label={`${a.novos} não lidas`}>{a.novos}</span>
            )}
          </button>
        ))}
      </nav>
      <div data-gaveta-conversa={ativa ?? ""} role="tabpanel">
        {ativa === "tecnico" && <div data-secao-conversa><ComentariosOs osId={osId} podeResponder={podeResponder} altura={ALTURA_CONVERSA} /></div>}
        {ativa === "equipes" && <ConversaEntreEquipes osId={osId} podeResponder={podeResponder} altura={ALTURA_CONVERSA} />}
        {ativa === "historico" && (
          <section className="min-w-0" data-cartao="historico">
            <HistoricoOs historico={historico} />
          </section>
        )}
      </div>
    </Drawer>
  );
}
