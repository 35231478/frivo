"use client";

import { useEffect, useState, type ComponentProps } from "react";
import { createPortal } from "react-dom";
import dynamic from "next/dynamic";
import { Bot, X } from "lucide-react";
import { cn } from "@/lib/utils";
import { FalhaAoCarregar } from "@/components/ui/falha-ao-carregar";
import type { ConversaFrivoIA as Conversa, EstadoIA } from "@/components/ia/conversa-frivo-ia";

/**
 * Abertura no celular: a conversa (leitura de documento, XML da NF-e, cartões de proposta...) só baixa quando o painel
 * abre, ou um pouco antes (dedo ou mouse no ícone). Antes ela vinha no JavaScript de todas as telas do painel
 */
const carregarConversa = () => import("@/components/ia/conversa-frivo-ia");
const preCarregar = () => { carregarConversa().catch(() => {}); };
const ConversaFrivoIA = dynamic<ComponentProps<typeof Conversa>>(() => carregarConversa().then((m) => m.ConversaFrivoIA, () => FalhaAoCarregar), {
  ssr: false,
  loading: () => <div className="flex-1" aria-busy="true" data-conversa-carregando />,
});

/**
 * Painel de chat do Frivo IA (aberto pelo ícone no topo). Só pergunta e mostra respostas: a IA lê dados
 * do sistema conforme o perfil do usuário; só grava o que a pessoa confirma no cartão (Fase 5). A conversa é a mesma da página inteira
 * (/frivo-ia): components/ia/conversa-frivo-ia.
 */

const SUGESTOES: { texto: string; ferramenta: string }[] = [
  { texto: "Resumo de hoje", ferramenta: "resumo_periodo" },
  { texto: "Quais OS estão atrasadas?", ferramenta: "listar_os" },
  { texto: "Como está o contas a receber?", ferramenta: "resumo_financeiro" },
  { texto: "Contratos vencendo nos próximos 60 dias", ferramenta: "status_contrato" },
];

/**
 * O ícone no topo, ao lado de Conversas e do sino (decisão do Edione, 18/12), como o assistente no topo do CA: sem
 * botão flutuante, sem brilho, sem gradiente, sem animação. Quem decide se aparece é o layout (lib/ia/ferramentas ›
 * iaNoTopo: a IA configurada e algo que o perfil pode perguntar); aqui só se abre o painel.
 */
export function FrivoIA() {
  const [aberto, setAberto] = useState(false);
  const [montado, setMontado] = useState(false);
  const [estado, setEstado] = useState<EstadoIA | null>(null);

  useEffect(() => {
    if (!aberto || estado) return;
    fetch("/api/ia/chat").then((r) => r.json()).then((d) => setEstado({ disponivel: !!d.disponivel, ferramentas: d.ferramentas ?? [] }))
      .catch(() => setEstado({ disponivel: false, ferramentas: [] }));
  }, [aberto, estado]);

  // Portal no <body>: o layout tem contêiner com transform (pull-to-refresh), que prenderia o `fixed`
  useEffect(() => setMontado(true), []);
  useEffect(() => {
    if (!aberto) return;
    const fechar = (e: KeyboardEvent) => { if (e.key === "Escape") setAberto(false); };
    window.addEventListener("keydown", fechar);
    return () => window.removeEventListener("keydown", fechar);
  }, [aberto]);

  const sugestoes = SUGESTOES.filter((s) => estado?.ferramentas.includes(s.ferramenta));

  return (
    <>
      <button type="button" onClick={() => setAberto(true)} onPointerEnter={preCarregar} onFocus={preCarregar} data-acao="abrir-frivo-ia"
        title="Frivo IA" aria-label="Frivo IA" aria-haspopup="dialog" aria-expanded={aberto}
        className={cn("p-2 rounded-lg text-ink-muted hover:text-primary-600 hover:bg-surface-alt transition-colors", aberto && "text-primary-600 bg-surface-alt")}>
        <Bot className="w-5 h-5" aria-hidden />
      </button>

      {montado && aberto && createPortal(
        <div className="fixed inset-0 z-50 flex justify-end" role="dialog" aria-modal="true" aria-label="Frivo IA">
          <div className="absolute inset-0 bg-black/30 hidden sm:block" onClick={() => setAberto(false)} />
          <section className="relative flex flex-col bg-white w-full sm:w-[440px] h-full sm:shadow-2xl" data-painel="frivo-ia">
            <header className="flex items-center justify-between gap-3 px-4 py-3 border-b border-surface-border">
              <div className="flex items-center gap-2 min-w-0">
                <span className="p-1.5 rounded-lg bg-acento-claro"><Bot className="w-4 h-4 text-acento" aria-hidden /></span>
                <div className="min-w-0">
                  <h2 className="text-sm font-semibold text-ink">Frivo IA</h2>
                  <p className="text-[11px] text-ink-subtle truncate">Consulta os dados do sistema · só grava com confirmação</p>
                </div>
              </div>
              <button type="button" onClick={() => setAberto(false)} className="p-1.5 rounded-md text-ink-muted hover:bg-surface-alt" aria-label="Fechar">
                <X className="w-5 h-5" />
              </button>
            </header>

            <ConversaFrivoIA estado={estado} sugestoes={sugestoes} focar aoNavegar={() => setAberto(false)}
              introducao={(
                <p className="text-sm text-ink-muted">
                  Pergunte sobre OS, agenda, clientes, equipamentos e contratos. Para um laudo, peça por exemplo:
                  <span className="block mt-1 font-medium text-ink">“Gere o laudo da OS 0107”</span>
                </p>
              )} />
          </section>
        </div>,
        document.body,
      )}
    </>
  );
}
