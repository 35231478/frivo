"use client";

import { useCallback, useEffect, useRef, useState, type ComponentProps } from "react";
import Link from "next/link";
import { createPortal } from "react-dom";
import dynamic from "next/dynamic";
import { Bot, FileInput, Settings, X } from "lucide-react";
import { cn } from "@/lib/utils";
import { EVENTO_SINO } from "@/lib/ui/sino";
import { contarAlertas, rotuloDoIcone, textoContagem, type AlertaIA } from "@/lib/ia/alertas";
import { hrefSecaoConfig } from "@/lib/navegacao/configuracoes";
import { AbasSituacao } from "@/components/listagem/abas-situacao";
import { toast } from "@/components/ui/avisos";
import { usePermissoes } from "@/components/providers/permissoes-provider";
import { useModulos } from "@/components/providers/modulos-provider";
import { PainelAlertas } from "@/components/ia/painel-alertas";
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
 * Painel do Frivo IA (aberto pelo ícone no topo), com duas abas:
 *  - Alertas: o que está atrasado, vencido ou parado, com o botão que resolve (lib/ia/alertas). O ícone mostra quantos
 *    estão abertos; dispensado sai da contagem e só volta com registro novo;
 *  - Perguntar: a conversa. Só pergunta e mostra respostas: a IA lê dados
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
type Aba = "alertas" | "perguntar";
/** Os alertas mudam devagar: relê a cada 5 minutos, ao abrir o painel e quando uma tela resolve algo (EVENTO_SINO) */
const RELER_ALERTAS_MS = 5 * 60_000;

export function FrivoIA() {
  const [aberto, setAberto] = useState(false);
  const [aba, setAba] = useState<Aba>("perguntar");
  const [alertas, setAlertas] = useState<AlertaIA[] | null>(null);
  const [erroAlertas, setErroAlertas] = useState(false);
  const vez = useRef(0);
  // Somente leitura (o contador): o servidor recusa a pergunta, então o painel fica só com os Alertas
  const { pode, somenteLeitura } = usePermissoes();
  const modulos = useModulos();
  const verImportacoes = modulos.tem("financeiro") && pode("financeiro", "visualizar");
  const configurar = pode("configuracoes", "gerenciar");
  const abertos = contarAlertas(alertas ?? []);

  const lerAlertas = useCallback(async () => {
    // Só a leitura mais nova vale: a antiga que chega depois não desfaz o que a pessoa acabou de dispensar
    const minha = ++vez.current;
    try {
      const r = await fetch("/api/ia/alertas");
      const d = await r.json();
      if (minha !== vez.current) return;
      if (!r.ok || !Array.isArray(d.alertas)) { setErroAlertas(true); return; }
      setErroAlertas(false);
      setAlertas(d.alertas);
    } catch { if (minha === vez.current) setErroAlertas(true); }
  }, []);

  useEffect(() => {
    void lerAlertas();
    const intervalo = setInterval(lerAlertas, RELER_ALERTAS_MS);
    window.addEventListener(EVENTO_SINO, lerAlertas);
    return () => { clearInterval(intervalo); window.removeEventListener(EVENTO_SINO, lerAlertas); };
  }, [lerAlertas]);

  function abrir() {
    // Com alerta aberto, o painel abre neles; sem nenhum, na conversa
    setAba(abertos > 0 || somenteLeitura ? "alertas" : "perguntar");
    setAberto(true);
    void lerAlertas();
  }

  async function dispensar(a: AlertaIA, sim: boolean) {
    vez.current++;
    const antes = alertas;
    setAlertas((l) => l?.map((x) => (x.id === a.id ? { ...x, dispensado: sim } : x)) ?? l);
    const r = await fetch("/api/ia/alertas", {
      method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id: a.id, assinatura: sim ? a.assinatura : null }),
    }).catch(() => null);
    if (!r?.ok) { setAlertas(antes); toast("Não foi possível salvar. Tente de novo.", "erro"); }
  }

  const [montado, setMontado] = useState(false);
  const [estado, setEstado] = useState<EstadoIA | null>(null);

  useEffect(() => {
    if (!aberto || estado) return;
    fetch("/api/ia/chat").then((r) => r.json()).then((d) => setEstado({ disponivel: !!d.disponivel, ferramentas: d.ferramentas ?? [], limite: d.limite }))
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
      <button type="button" onClick={abrir} onPointerEnter={preCarregar} onFocus={preCarregar} data-acao="abrir-frivo-ia"
        title="Frivo IA" aria-label={rotuloDoIcone(abertos)} aria-haspopup="dialog" aria-expanded={aberto}
        className={cn("relative p-2 rounded-lg text-ink-muted hover:text-primary-600 hover:bg-surface-alt transition-colors", aberto && "text-primary-600 bg-surface-alt")}>
        <Bot className="w-5 h-5" aria-hidden />
        {abertos > 0 && (
          <span aria-hidden data-contagem-ia className="absolute -top-0.5 -right-0.5 min-w-[18px] h-[18px] px-1 bg-atrasado text-white text-[10px] font-semibold tabular-nums rounded-full ring-2 ring-white flex items-center justify-center">
            {textoContagem(abertos)}
          </span>
        )}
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

            <div className="flex items-center gap-1 border-b border-surface-border px-4 py-2" data-abas-ia>
              <AbasSituacao rotulo="Frivo IA" valor={aba} onChange={setAba}
                abas={[{ id: "alertas", label: abertos ? `Alertas (${textoContagem(abertos)})` : "Alertas" }, ...(somenteLeitura ? [] : [{ id: "perguntar" as const, label: "Perguntar" }])]} />
              <span className="flex-1 max-sm:hidden" />
              {verImportacoes && (
                <Link href="/financeiro/importacoes" onClick={() => setAberto(false)} data-atalho-importacoes title="Importações" aria-label="Importações"
                  className="inline-flex min-h-[36px] shrink-0 items-center rounded-md p-2 text-ink-muted hover:bg-surface-alt hover:text-ink"><FileInput className="w-4 h-4" aria-hidden /></Link>
              )}
              {configurar && (
                <Link href={hrefSecaoConfig("frivo-ia")} onClick={() => setAberto(false)} data-atalho-configurar title="Configurar" aria-label="Configurar a Frivo IA"
                  className="inline-flex min-h-[36px] shrink-0 items-center rounded-md p-2 text-ink-muted hover:bg-surface-alt hover:text-ink"><Settings className="w-4 h-4" aria-hidden /></Link>
              )}
            </div>

            {aba === "alertas" && (
              <div className="flex-1 overflow-y-auto bg-surface-alt/50" role="tabpanel" aria-label="Alertas">
                <PainelAlertas alertas={alertas} erro={erroAlertas} aoNavegar={() => setAberto(false)} aoDispensar={dispensar} aoTentar={lerAlertas} />
              </div>
            )}
            {/* A conversa fica montada nas duas abas: ver um alerta não apaga o que já foi perguntado */}
            {!somenteLeitura && <div className={cn("flex min-h-0 flex-1 flex-col", aba !== "perguntar" && "hidden")}>
            <ConversaFrivoIA estado={estado} sugestoes={sugestoes} focar={aba === "perguntar"} aoNavegar={() => setAberto(false)}
              introducao={(
                <p className="text-sm text-ink-muted">
                  Pergunte sobre OS, agenda, clientes, equipamentos e contratos. Para um relatório, peça por exemplo:
                  <span className="block mt-1 font-medium text-ink">“Gere o relatório da OS 0107”</span>
                </p>
              )} />
            </div>}
          </section>
        </div>,
        document.body,
      )}
    </>
  );
}
