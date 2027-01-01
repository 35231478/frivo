"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { ChevronRight } from "lucide-react";
import { cn, formatarMoeda } from "@/lib/utils";
import { Dica } from "@/components/ui/dica";
import { Skeleton } from "@/components/ui/skeleton";
import { hrefInterno } from "@/lib/ia/lista";
import { CARTOES, type CartaoSemana } from "@/lib/ia/semana";
import { CartaoPropostaIA, type DesfechoProposta } from "@/components/ia/cartao-proposta-ia";
import { ErroAoCarregar } from "@/components/ui/sem-dado";

const MSG_SEMANA_OFFLINE = "Sem conexão. Tente de novo.";
export const MSG_SEMANA_ERRO = "Sua semana não carregou agora.";

type Estado = { fase: "carregando" } | { fase: "pronto"; cartoes: CartaoSemana[] } | { fase: "erro"; msg: string };

/**
 * Frivo IA, Fase 6: SUA SEMANA (Painel e página do Frivo IA). Carrega depois da tela (a página não espera) e, sem
 * conexão, avisa e tenta de novo quando a conexão volta, sem travar nada. Cada cartão: o número real, a lista clicável
 * e a ação preparada (o mesmo cartão de proposta do chat). Sem nenhum cartão para o perfil, o bloco não aparece.
 */
export function SuaSemana({ className, compacto }: { className?: string; compacto?: boolean }) {
  const [estado, setEstado] = useState<Estado>({ fase: "carregando" });

  const carregar = useCallback(async () => {
    if (typeof navigator !== "undefined" && navigator.onLine === false) { setEstado({ fase: "erro", msg: MSG_SEMANA_OFFLINE }); return; }
    setEstado((e) => (e.fase === "pronto" ? e : { fase: "carregando" }));
    try {
      const r = await fetch("/api/ia/semana", { cache: "no-store" });
      if (r.status === 403 || r.status === 401) { setEstado({ fase: "pronto", cartoes: [] }); return; }
      const j = await r.json().catch(() => null) as { cartoes?: CartaoSemana[] } | null;
      if (!r.ok || !Array.isArray(j?.cartoes)) throw new Error();
      setEstado({ fase: "pronto", cartoes: j!.cartoes });
    } catch {
      setEstado({ fase: "erro", msg: typeof navigator !== "undefined" && navigator.onLine === false ? MSG_SEMANA_OFFLINE : MSG_SEMANA_ERRO });
    }
  }, []);

  useEffect(() => {
    void carregar();
    const voltar = () => void carregar();
    window.addEventListener("online", voltar);
    return () => window.removeEventListener("online", voltar);
  }, [carregar]);

  if (estado.fase === "pronto" && estado.cartoes.length === 0) return null;

  // No Início, o cartão sem nada a fazer vira um nome na linha de baixo; na página do Frivo IA, continua cartão
  const todos = estado.fase === "pronto" ? estado.cartoes : [];
  const semPendencia = compacto ? [] : todos.filter(cartaoSemPendencia);
  const cartoes = todos.filter((c) => !semPendencia.includes(c));

  return (
    <section className={cn("space-y-2 min-w-0 w-full", className)} aria-label="Sua semana" data-sua-semana>
      <div className="flex items-center gap-1.5">
        {/* No Início, do tamanho dos outros títulos da tela */}
        <h2 className={cn("text-ink", compacto ? "text-sm font-semibold" : "text-base font-medium")}>Sua semana</h2>
        <Dica rotulo="Sobre Sua semana" texto="Os números saem das mesmas consultas das telas que cada lista abre. A ação de cada cartão vem pronta e só grava com o Confirmar. O que aparece aqui segue a permissão do seu perfil e os níveis de autonomia da empresa (Configurações › Frivo IA)." />
      </div>
      {estado.fase === "carregando" ? (
        <div className={cn("grid grid-cols-1 gap-3", compacto ? "sm:grid-cols-2" : "sm:grid-cols-2 xl:grid-cols-3")} data-semana-carregando>
          {Array.from({ length: 3 }, (_, i) => <Skeleton key={i} className="h-36 rounded-card" />)}
        </div>
      ) : estado.fase === "erro" ? (
        <div className="rounded-card border border-surface-border bg-white"><ErroAoCarregar compacto oque="os cartões da semana" motivo={estado.msg} onTentar={() => void carregar()} data-semana-erro /></div>
      ) : (
        <>
          {cartoes.length > 0 && (
            <div className={cn("grid grid-cols-1 gap-3 items-start", compacto ? "sm:grid-cols-2" : "sm:grid-cols-2 xl:grid-cols-3")}>
              {cartoes.map((c) => <CartaoDaSemana key={c.id} c={c} />)}
            </div>
          )}
          {semPendencia.length > 0 && (
            <p className="text-sm text-ink-muted" data-semana-sem-pendencia>Sem pendência: {semPendencia.map((c) => c.titulo).join(", ")}.</p>
          )}
        </>
      )}
    </section>
  );
}

/** Nada a mostrar além do zero: sem item, sem ação pronta, sem aviso da rotina e sem erro */
const cartaoSemPendencia = (c: CartaoSemana) => !c.erro && c.numero === 0 && c.itens.length === 0 && !c.acao && !c.feito;

export function CartaoDaSemana({ c }: { c: CartaoSemana }) {
  const [desfecho, setDesfecho] = useState<DesfechoProposta | undefined>();
  const itens = c.itens.filter((i) => hrefInterno(i.href));
  const [um, varios] = c.unidade;
  const mais = c.numero > itens.length && c.restantes > 0;
  return (
    <article className="min-w-0 rounded-card border border-surface-border bg-white p-3" data-cartao-semana={c.id}>
      <header className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h3 className="text-sm font-medium text-ink">{c.titulo}</h3>
          {c.legenda && <p className="text-xs text-ink-muted">{c.legenda}</p>}
        </div>
        {!c.erro && (
          <p className="text-right shrink-0">
            <span className="block text-2xl font-semibold text-ink tabular-nums leading-none" data-numero-semana>{c.numero}</span>
            <span className="text-xs text-ink-muted">{c.numero === 1 ? um : varios}</span>
          </p>
        )}
      </header>
      {c.erro ? (
        <p className="mt-2 text-sm text-ink-muted" data-cartao-erro>Este cartão não carregou agora.</p>
      ) : c.numero === 0 && itens.length === 0 ? (
        <p className="mt-2 text-sm text-ink-muted" data-cartao-vazio>{CARTOES[c.id].vazio}</p>
      ) : (
        <>
          {c.total != null && <p className="mt-1 text-sm text-ink tabular-nums" data-total-semana>{formatarMoeda(c.total)}</p>}
          <ul className="mt-2 divide-y divide-surface-border border-y border-surface-border">
            {itens.map((i, k) => (
              <li key={`${i.href}-${k}`}>
                <Link href={i.href} className="flex items-start justify-between gap-3 py-2 hover:bg-surface-alt" data-item-semana>
                  <span className="min-w-0">
                    <span className="block text-sm text-ink truncate">{i.rotulo}</span>
                    {i.detalhe && <span className="block text-xs text-ink-muted truncate">{i.detalhe}</span>}
                  </span>
                  {i.valor != null && <span className="text-sm text-ink tabular-nums shrink-0">{formatarMoeda(i.valor)}</span>}
                </Link>
              </li>
            ))}
          </ul>
          {hrefInterno(c.href) && (
            <Link href={c.href} className="mt-1 flex items-center justify-between py-1.5 text-xs font-medium text-acento hover:underline" data-ver-todos-semana>
              {mais ? `Ver todos na tela (${c.numero})` : "Abrir na tela"}
              <ChevronRight className="w-3.5 h-3.5" aria-hidden />
            </Link>
          )}
        </>
      )}
      {c.feito && <p className="mt-1 text-xs text-ok-texto" data-feito-rotina>{c.feito}</p>}
      {c.acao ? (
        <CartaoPropostaIA proposta={{ ...c.acao, desfecho }} aoMudar={setDesfecho} />
      ) : c.semAcao ? (
        <p className="mt-2 text-xs text-ink-muted" data-sem-acao>{c.semAcao}</p>
      ) : null}
    </article>
  );
}
