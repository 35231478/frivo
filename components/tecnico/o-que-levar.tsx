"use client";

import { useEffect, useState } from "react";
import { ChevronDown, ChevronRight, Package } from "lucide-react";
import { BotaoVoltar, CARTAO, TITULO_GRUPO } from "@/components/tecnico/grade";
import { Dica } from "@/components/ui/dica";
import { cn, formatarData } from "@/lib/utils";
import { irPara, useTecnico, voltarPara } from "@/components/tecnico/contexto";
import { chaveDiaBR, diaCivilDeChave } from "@/lib/fuso";
import { CHAVE_SEPARADO, limparSeparados, marcarSeparado, origensDosMateriais, separadosDoDia, textoSeparados, type SeparadoGuardado } from "@/lib/tecnico/separei";
import type { CartaoTela, OperacaoFila } from "@/lib/tecnico/offline/tipos";
import { situacaoDoCartao } from "@/lib/tecnico/chegada";
import { DESDES_FRENTE, chaveDoTrecho } from "@/lib/tecnico/agenda";
import { oQueLevarNoDia, quantidadeComUnidade, resumoDoQueLevar, type MaterialPrevisto } from "@/lib/tecnico/o-que-levar";
import { PrimeiraVez } from "@/components/ui/sem-dado";
import { agoraAcertado } from "@/lib/tecnico/relogio";

/** A lista: o material à esquerda, quantidade e unidade à direita (o que o técnico confere ao carregar). */
function ListaDeMateriais({ itens }: { itens: MaterialPrevisto[] }) {
  return (
    <ul className="divide-y divide-surface-border" data-lista-materiais>
      {itens.map((m) => (
        <li key={m.chave} className="flex items-baseline justify-between gap-3 py-2" data-material={m.descricao}>
          <span className="text-sm text-ink break-words min-w-0">{m.descricao}</span>
          <span className="text-sm font-semibold text-ink tabular-nums whitespace-nowrap" data-material-quantidade>{quantidadeComUnidade(m)}</span>
        </li>
      ))}
    </ul>
  );
}

const quantos = (n: number) => (n === 1 ? "1 material" : `${n} materiais`);

/** Os separados do dia, como estão no aparelho (o "separei" não sai dele) */
function useSeparado() {
  const { motor, estado } = useTecnico();
  const [g, setG] = useState<SeparadoGuardado | null>(null);
  useEffect(() => {
    let vivo = true;
    void (motor?.banco.ler<SeparadoGuardado>(CHAVE_SEPARADO) ?? Promise.resolve(null)).then((x) => { if (vivo) setG(x ?? {}); }).catch(() => { if (vivo) setG({}); });
    return () => { vivo = false; };
  }, [motor, estado.versao]);
  async function guardar(novo: SeparadoGuardado) {
    setG(novo); // a marca aparece na hora; o banco do aparelho grava em seguida
    await motor?.banco.gravar(CHAVE_SEPARADO, novo).catch(() => { /* banco fechado: vale só nesta tela */ });
  }
  return { g, guardar };
}

/**
 * "O QUE LEVAR" do dia, no Meu dia e na Agenda: um card que abre a tela do que levar (a soma dos materiais previstos
 * das OS ainda por fazer, com o "separei"). Some com a opção da empresa desligada ou sem material previsto.
 * `dia`: o dia da lista (a chave do "separei"); `daAgenda`: a tela abre naquele dia da Agenda.
 */
export function OQueLevarDoDia({ cartoes, fila, dia, daAgenda, titulo = "O que levar hoje" }: {
  cartoes: CartaoTela[]; fila: OperacaoFila[]; dia: string | null; daAgenda?: boolean; titulo?: string;
}) {
  const { config } = useTecnico();
  const { g } = useSeparado();
  if (!config.oQueLevar) return null;
  // A situação é a que o técnico vê: OS que ele já concluiu no aparelho (ainda a enviar) sai da conta
  const { itens, os } = oQueLevarNoDia(cartoes, (c) => situacaoDoCartao(c, fila).status);
  if (!itens.length) return null;
  const separados = dia ? separadosDoDia(g, dia, itens).size : 0;
  return (
    <button type="button" onClick={() => irPara({ ver: "levar", ...(daAgenda && dia && { dia }) })} data-abrir-o-que-levar
      data-o-que-levar-dia data-materiais={itens.length} data-os={os} data-separados={`${separados}/${itens.length}`}
      className="w-full bg-white rounded-card border border-surface-border flex items-center gap-3 px-4 py-3 text-left active:bg-surface-alt touch-target">
      <Package className="w-5 h-5 text-primary-700 shrink-0" aria-hidden />
      <span className="min-w-0 flex-1">
        <span className="block text-sm font-bold text-ink">{titulo}</span>
        <span className="block text-xs text-ink-muted truncate" data-resumo-o-que-levar>{resumoDoQueLevar(itens.length, os)}</span>
      </span>
      {/* O "separei" fica à direita, como valor (sem "·" na linha) */}
      <span className="shrink-0 text-xs font-semibold text-ink tabular-nums" data-separados-o-que-levar>{textoSeparados(separados, itens.length)}</span>
      <ChevronRight className="w-5 h-5 text-ink-subtle shrink-0" aria-hidden />
    </button>
  );
}

/** A lista do Meu dia / da Agenda guardada no aparelho */
interface ListaGuardada { dados: { dia?: string | null; atividades?: CartaoTela[]; anteriores?: CartaoTela[]; dias?: { dia: string; atividades: CartaoTela[] }[] } | null }

/**
 * A TELA "O QUE LEVAR": a soma do dia, com o "separei" de cada material (só no aparelho) e de qual OS ele vem. Sem
 * `dia`, é o do Meu dia; com `dia`, o da Agenda. Funciona sem sinal (lê as listas que já estão no aparelho).
 */
export function VistaOQueLevar({ dia }: { dia?: string }) {
  const { motor, config, estado } = useTecnico();
  const { g, guardar } = useSeparado();
  const [lido, setLido] = useState<{ dia: string; cartoes: CartaoTela[]; fila: OperacaoFila[]; hoje: boolean } | null>(null);
  useEffect(() => {
    let vivo = true;
    const banco = motor?.banco;
    // P-13: aberta de um dia do "Ver mais 14 dias", a lista é a do trecho guardado (agenda:+14, agenda:+28…)
    const trechos = dia && banco ? Promise.all(DESDES_FRENTE.map((desde) => banco.ler<ListaGuardada>(chaveDoTrecho({ tipo: "frente", desde })).catch(() => null))) : [];
    void Promise.all([banco?.ler<ListaGuardada>("meuDia") ?? null, banco?.ler<ListaGuardada>("agenda") ?? null, banco?.fila() ?? [], trechos]).then(([meuDia, agenda, fila, mais]) => {
      if (!vivo) return;
      const hoje = meuDia?.dados?.dia ?? chaveDiaBR(agoraAcertado());
      const alvo = dia ?? hoje;
      // A10 (auditoria 05/12): aberta pela Agenda (com `dia`), a lista é a do dia DA AGENDA — a mesma do card tocado,
      // também quando o dia é hoje. Sem `dia` (o card do Meu dia), a do Meu dia
      const doDia = (l: ListaGuardada | null) => l?.dados?.dias?.find((x) => x.dia === alvo)?.atividades;
      const daAgenda = dia ? doDia(agenda) ?? mais.map(doDia).find(Boolean) : undefined;
      const cartoes = daAgenda
        ?? (alvo === hoje && meuDia?.dados ? [...(meuDia.dados.anteriores ?? []), ...(meuDia.dados.atividades ?? [])] : []);
      setLido({ dia: alvo, cartoes, fila, hoje: alvo === hoje });
    }).catch(() => { if (vivo) setLido({ dia: dia ?? chaveDiaBR(agoraAcertado()), cartoes: [], fila: [], hoje: !dia }); });
    return () => { vivo = false; };
  }, [motor, estado.versao, dia]);

  // A10: volta para onde abriu (a Agenda, com `dia`; o Meu dia, sem)
  const voltar = dia ? { rotulo: "Agenda", v: { ver: "agenda" } as const } : { rotulo: "Meu dia", v: { ver: "dia" } as const };
  const topo = (
    <BotaoVoltar rotulo={voltar.rotulo} onClick={() => voltarPara(voltar.v)} />
  );
  if (!lido || !g) return <div className="space-y-4" data-vista="levar">{topo}<div className="h-32 rounded-card bg-white border border-surface-border animate-pulse" /></div>;

  const statusDe = (c: CartaoTela) => situacaoDoCartao(c, lido.fila).status;
  const { itens, os } = config.oQueLevar ? oQueLevarNoDia(lido.cartoes, statusDe) : { itens: [], os: 0 };
  const origens = origensDosMateriais(lido.cartoes, statusDe);
  const separados = separadosDoDia(g, lido.dia, itens);
  const hoje = chaveDiaBR(agoraAcertado());
  const marcar = (chave: string, sim: boolean) => guardar(marcarSeparado(g, lido.dia, chave, sim, hoje));
  return (
    <div className="space-y-4" data-vista="levar" data-dia-levar={lido.dia}>
      {topo}
      {/* Varredura g1-52: sem o ícone de enfeite; o dia e, à direita, "3 materiais · 2 OS" */}
      <header className="space-y-1">
        <h1 className="text-2xl font-bold text-ink inline-flex items-center gap-2">O que levar
          <span className="inline-flex" data-nota-previsao><Dica rotulo="O que levar" texto="Previsão pelo que foi lançado nas OS. O “separei” fica só neste celular; o que for usado é registrado na OS." /></span></h1>
        <p className="flex items-baseline justify-between gap-3 text-sm text-ink-muted" data-resumo-levar>
          <span className="first-letter:uppercase" data-dia-resumo-levar>{lido.hoje ? "Hoje" : formatarData(diaCivilDeChave(lido.dia), "EEEE, d 'de' MMM")}</span>
          {itens.length > 0 && <span className="tabular-nums" data-contagem-levar>{resumoDoQueLevar(itens.length, os)}</span>}
        </p>
      </header>
      {/* Com o "O que levar" desligado, a vista nem abre (volta ao Meu dia: app-tecnico › vistaDesligada) */}
      {!itens.length ? (
        <div className={CARTAO}><PrimeiraVez frase="Nada previsto para levar neste dia." data-levar-vazio /></div>
      ) : (
        <>
          <div className="space-y-1.5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-sm font-semibold text-ink" data-separados={`${separados.size}/${itens.length}`}>{textoSeparados(separados.size, itens.length)}</span>
              {separados.size > 0 && (
                <button type="button" onClick={() => guardar(limparSeparados(g, lido.dia))} data-desmarcar-separados className="text-sm font-semibold text-primary-700 px-2 touch-target">Desmarcar tudo</button>
              )}
            </div>
            <div className="h-1.5 rounded-full bg-surface-linha overflow-hidden" role="progressbar" aria-label="Materiais separados" aria-valuemin={0} aria-valuemax={itens.length} aria-valuenow={separados.size}>
              <div className="h-full bg-success-600 rounded-full transition-all" style={{ width: `${(separados.size / itens.length) * 100}%` }} />
            </div>
          </div>
          <ul className="bg-white rounded-card border border-surface-border divide-y divide-surface-border" data-lista-materiais>
            {itens.map((m) => {
              const ok = separados.has(m.chave);
              const de = origens.get(m.chave) ?? [];
              return (
                <li key={m.chave} data-material={m.descricao} data-separado={ok || undefined}>
                  <label className="flex items-center gap-3 px-4 py-3 min-h-[56px] cursor-pointer active:bg-surface-alt">
                    <input type="checkbox" checked={ok} onChange={(e) => void marcar(m.chave, e.target.checked)} data-separei={m.chave}
                      className="w-6 h-6 shrink-0 rounded accent-success-600" aria-label={`Separei: ${m.descricao}`} />
                    <span className="min-w-0 flex-1">
                      <span className={cn("block text-base break-words", ok ? "text-ink-muted line-through" : "text-ink")}>{m.descricao}</span>
                      {de.length > 0 && <span className="block text-xs text-ink-muted" data-origem-material>{de.join(" · ")}</span>}
                    </span>
                    <span className={cn("text-base font-semibold tabular-nums whitespace-nowrap", ok ? "text-ink-muted" : "text-ink")} data-material-quantidade>{quantidadeComUnidade(m)}</span>
                  </label>
                </li>
              );
            })}
          </ul>
        </>
      )}
    </div>
  );
}

/**
 * "O que levar" de UMA OS: os materiais previstos dela. No card do Meu dia aparece aberto (o técnico
 * abriu o card para ler antes de sair); na tela da OS vem recolhido, para não disputar com a execução.
 * Varredura g1-53: o título de grupo do app ("O que levar" e a contagem à direita), sem caixa alta e sem ícone.
 */
export function OQueLevarDaOs({ c, recolhido, className }: { c: CartaoTela; recolhido?: boolean; className?: string }) {
  const { config } = useTecnico();
  const [aberto, setAberto] = useState(!recolhido);
  const itens = config.oQueLevar ? c.materiais ?? [] : [];
  if (!itens.length) return null;
  const titulo = (
    <>
      <span>O que levar</span>
      <span className="ml-auto tabular-nums" data-contagem-o-que-levar-os>{quantos(itens.length)}</span>
    </>
  );
  return (
    <div className={className} data-o-que-levar-os={c.osId}>
      {recolhido ? (
        <button type="button" onClick={() => setAberto((v) => !v)} aria-expanded={aberto} data-abrir-o-que-levar-os
          className={cn(TITULO_GRUPO, "px-0 w-full flex items-center gap-2 text-left touch-target")}>
          {titulo}
          <ChevronDown className={cn("w-4 h-4 text-ink-subtle transition-transform", aberto && "rotate-180")} aria-hidden />
        </button>
      ) : <h4 className={cn(TITULO_GRUPO, "px-0 flex items-baseline gap-2")}>{titulo}</h4>}
      {aberto && <ListaDeMateriais itens={itens} />}
    </div>
  );
}
