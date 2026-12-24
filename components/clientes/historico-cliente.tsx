"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  Calculator, ClipboardList, FileSignature, Globe, Loader2, Mail, MessageSquare, ShoppingCart, Wallet,
} from "lucide-react";
import { cn, formatarDataHora } from "@/lib/utils";
import { InputData } from "@/components/ui/input-data";
import {
  agruparPorMes, contarPorTipo, filtrarEventos, juntarPaginas, ROTULO_TIPO_HISTORICO, TIPOS_HISTORICO,
  type EventoCliente, type TipoHistorico,
} from "@/lib/clientes/historico";
import { PrimeiraVez, SemResultado, ErroAoCarregar } from "@/components/ui/sem-dado";

type Pagina = { eventos: (Omit<EventoCliente, "quando"> & { quando: string })[]; maisAntigos?: boolean; proximo?: string | null };
const lerPagina = (d: Pagina) => ({ eventos: d.eventos.map((e) => ({ ...e, quando: new Date(e.quando) })), maisAntigos: !!d.maisAntigos, proximo: d.proximo ?? null });

/** A rota do histórico com o período (vazio = sem limite) e, para a próxima página, o `ate`. */
export function urlHistorico(clienteId: string, periodo: { de: string; ate: string }, ate?: string | null) {
  const p = new URLSearchParams();
  if (periodo.de) p.set("periodoDe", periodo.de);
  if (periodo.ate) p.set("periodoAte", periodo.ate);
  if (ate) p.set("ate", ate);
  const q = p.toString();
  return `/api/clientes/${clienteId}/historico${q ? `?${q}` : ""}`;
}

const ICONE: Record<TipoHistorico, React.ComponentType<{ className?: string }>> = {
  os: ClipboardList, orcamento: Calculator, financeiro: Wallet, pedido: ShoppingCart,
  portal: Globe, comunicacao: Mail, contrato: FileSignature, nota: MessageSquare,
};

/**
 * Leva H — o HISTÓRICO AUTOMÁTICO do cliente: a linha do tempo do que o sistema já registra (OS, orçamentos,
 * faturas e pagamentos, pedidos, ações do cliente pelo link/portal, e-mails e lembretes, contratos), com filtro
 * por tipo. As notas antigas ("interações") aparecem como "Notas". Carrega na primeira vez que a aba abre.
 * PJ4.2 (decisão 13): vem em páginas dos mais recentes; havendo mais antigos, o aviso e "Carregar mais".
 */
export function HistoricoCliente({ clienteId, ativo }: { clienteId: string; ativo: boolean }) {
  const [eventos, setEventos] = useState<EventoCliente[] | null>(null);
  const [erro, setErro] = useState(false);
  const [tentativa, setTentativa] = useState(0);
  const [tipo, setTipo] = useState<TipoHistorico | "todos">("todos");
  // De onde a próxima página continua (null = não há mais antigos)
  const [proximo, setProximo] = useState<string | null>(null);
  const [carregandoMais, setCarregandoMais] = useState(false);
  const [erroMais, setErroMais] = useState(false);
  // Anotação do Edione: o período (dias "AAAA-MM-DD"); as OS entram pela data de agendamento, o resto pela do registro
  const [periodo, setPeriodo] = useState({ de: "", ate: "" });
  const comPeriodo = !!(periodo.de || periodo.ate);
  const consulta = urlHistorico(clienteId, periodo);

  function trocarPeriodo(novo: { de: string; ate: string }) {
    setPeriodo(novo);
    setEventos(null); setProximo(null); setErro(false); setErroMais(false);
  }

  useEffect(() => {
    if (!ativo || eventos) return;
    let vivo = true;
    fetch(consulta)
      .then((r) => (r.ok ? r.json() : Promise.reject()))
      .then((d: Pagina) => {
        if (!vivo) return;
        const p = lerPagina(d);
        setEventos(p.eventos);
        setProximo(p.maisAntigos ? p.proximo : null);
      })
      .catch(() => vivo && setErro(true));
    return () => { vivo = false; };
  }, [ativo, consulta, eventos, tentativa]);

  async function carregarMais() {
    if (!proximo || !eventos) return;
    setCarregandoMais(true); setErroMais(false);
    try {
      const r = await fetch(urlHistorico(clienteId, periodo, proximo));
      if (!r.ok) throw new Error();
      const p = lerPagina(await r.json());
      const j = juntarPaginas(eventos, p.eventos);
      setEventos(j.eventos);
      // Nada novo (todos já estavam na tela): não há o que carregar
      setProximo(p.maisAntigos && j.novos > 0 ? p.proximo : null);
    } catch {
      setErroMais(true);
    } finally { setCarregandoMais(false); }
  }

  const contagem = useMemo(() => contarPorTipo(eventos ?? []), [eventos]);
  const grupos = useMemo(() => agruparPorMes(filtrarEventos(eventos ?? [], tipo)), [eventos, tipo]);

  // O campo de data da casa (InputData: dd/mm/aaaa em qualquer navegador), como o resto do sistema
  const barraPeriodo = (
    <div className="flex flex-wrap items-end gap-2" role="group" aria-label="Período" data-periodo-historico>
      <div className="self-start flex flex-col gap-1 w-40" data-periodo-de>
        <label htmlFor="historico-periodo-de" className="text-xs font-medium text-ink-muted">De</label>
        <InputData id="historico-periodo-de" value={periodo.de} aria-label="Período: de"
          onChange={(iso) => { if (iso !== periodo.de) trocarPeriodo({ ...periodo, de: iso }); }} />
      </div>
      <div className="self-start flex flex-col gap-1 w-40" data-periodo-ate>
        <label htmlFor="historico-periodo-ate" className="text-xs font-medium text-ink-muted">Até</label>
        <InputData id="historico-periodo-ate" value={periodo.ate} aria-label="Período: até"
          onChange={(iso) => { if (iso !== periodo.ate) trocarPeriodo({ ...periodo, ate: iso }); }} />
      </div>
      {comPeriodo && (
        <button type="button" onClick={() => trocarPeriodo({ de: "", ate: "" })} data-periodo-limpar
          className="min-h-[44px] px-3 text-sm font-medium text-ink-muted hover:text-ink">
          Limpar período
        </button>
      )}
      <p className="basis-full text-xs text-ink-subtle">OS pela data de agendamento; o resto pela data do registro.</p>
    </div>
  );

  if (erro) return <ErroAoCarregar compacto oque="o histórico" onTentar={() => { setErro(false); setTentativa((n) => n + 1); }} data-historico-erro />;
  if (!eventos) return (
    <div className="space-y-4">
      {comPeriodo && barraPeriodo}
      <p className="text-sm text-ink-muted flex items-center gap-2" data-historico-carregando><Loader2 className="w-4 h-4 animate-spin" /> Carregando o histórico…</p>
    </div>
  );
  if (eventos.length === 0 && !comPeriodo) return <PrimeiraVez compacto frase="Nada registrado para este cliente." data-historico-vazio />;

  const tipos = TIPOS_HISTORICO.filter((t) => (contagem[t] ?? 0) > 0);
  return (
    <div className="space-y-5" data-historico-cliente>
      {barraPeriodo}
      {eventos.length === 0 && <SemResultado compacto periodo frase="Nada registrado neste período." data-historico-vazio-periodo />}
      {tipos.length > 1 && (
        <div className="flex gap-1.5 overflow-x-auto pb-1 -mx-1 px-1" role="group" aria-label="Filtrar por tipo" data-filtro-historico>
          {(["todos", ...tipos] as const).map((t) => {
            const ativa = tipo === t;
            return (
              <button key={t} type="button" onClick={() => setTipo(t)} aria-pressed={ativa} data-filtro={t}
                className={cn("shrink-0 min-h-[44px] px-3.5 rounded-full border text-sm font-medium whitespace-nowrap transition-colors",
                  ativa ? "bg-acento border-acento text-white" : "bg-white border-surface-border text-ink-muted hover:text-ink hover:bg-surface-alt")}>
                {t === "todos" ? "Tudo" : ROTULO_TIPO_HISTORICO[t]}
                <span className={cn("ml-1.5 text-xs", ativa ? "text-white/80" : "text-ink-subtle")}>{t === "todos" ? eventos.length : contagem[t]}</span>
              </button>
            );
          })}
        </div>
      )}

      {grupos.map((g) => (
        <section key={g.chave} data-mes={g.chave}>
          <h3 className="text-xs font-semibold text-ink-muted uppercase tracking-wider mb-2">{g.rotulo}</h3>
          <ol className="relative border-l border-surface-border ml-3 space-y-1">
            {g.eventos.map((e) => {
              const Icone = ICONE[e.tipo];
              return (
                <li key={e.id} className="relative pl-6 py-2" data-evento={e.tipo}>
                  <span className="absolute -left-3 top-2 flex items-center justify-center w-6 h-6 rounded-full bg-white border border-surface-border text-ink-muted">
                    <Icone className="w-3.5 h-3.5" aria-hidden />
                  </span>
                  <div className="flex items-baseline justify-between gap-3 flex-wrap">
                    {e.href
                      ? <Link href={e.href} className="text-sm font-medium text-ink hover:text-acento hover:underline break-words" data-evento-titulo>{e.titulo}</Link>
                      : <p className="text-sm font-medium text-ink break-words" data-evento-titulo>{e.titulo}</p>}
                    <time className="text-xs text-ink-subtle tabular-nums shrink-0" dateTime={e.quando.toISOString()}>{formatarDataHora(e.quando)}</time>
                  </div>
                  {(e.detalhe || e.autor) && (
                    <p className="text-sm text-ink-muted mt-0.5 break-words whitespace-pre-line line-clamp-3">
                      {e.detalhe}{e.detalhe && e.autor ? " · " : ""}{e.autor ? `por ${e.autor}` : ""}
                    </p>
                  )}
                </li>
              );
            })}
          </ol>
        </section>
      ))}

      {proximo && (
        <div className="flex flex-col items-center gap-2 pt-2" data-historico-mais>
          <p className="text-sm text-ink-muted" data-historico-aviso>Mostrando os mais recentes.</p>
          {erroMais && <p className="text-sm text-atrasado-texto" role="alert">Não foi possível carregar. Tente de novo.</p>}
          <button type="button" onClick={() => void carregarMais()} disabled={carregandoMais} data-carregar-mais
            className="inline-flex items-center gap-2 min-h-[44px] px-4 rounded-full border border-surface-border bg-white text-sm font-semibold text-ink hover:bg-surface-alt disabled:opacity-60">
            {carregandoMais && <Loader2 className="w-4 h-4 animate-spin" aria-hidden />} Carregar mais
          </button>
        </div>
      )}
    </div>
  );
}
