"use client";

import { useEffect, useState } from "react";
import { ArrowRight, CalendarCheck2, MapPin } from "lucide-react";
import { irPara, useTecnico } from "@/components/tecnico/contexto";
import { situacaoDoCartao } from "@/lib/tecnico/chegada";
import { proximaParada } from "@/lib/tecnico/conclusao-os";
import type { CartaoTela, OperacaoFila } from "@/lib/tecnico/offline/tipos";

/** A lista do Meu dia guardada no aparelho (abre sem sinal) */
interface MeuDiaGuardado { dados: { atividades: CartaoTela[]; anteriores: CartaoTela[] } | null }

/**
 * Concluiu: a PRÓXIMA PARADA do dia, a um toque (a OS seguinte do Meu dia, na ordem do horário). Lê a lista que
 * o Meu dia já guardou no aparelho — sem sinal também. Botão de contorno: o principal da tela continua sendo o
 * aceite do cliente ou o relatório.
 */
export function ProximaParada({ atividadeId }: { atividadeId: string }) {
  const { motor, config, estado } = useTecnico();
  const [dia, setDia] = useState<{ cartoes: CartaoTela[] | null; fila: OperacaoFila[] } | null>(null);
  // A fila inteira do aparelho (não só a desta OS): outra concluída aqui, ainda a enviar, não é a próxima
  useEffect(() => {
    let vivo = true;
    const banco = motor?.banco;
    void Promise.all([banco?.ler<MeuDiaGuardado>("meuDia") ?? null, banco?.fila() ?? []])
      .then(([g, fila]) => { if (vivo) setDia({ cartoes: g?.dados ? [...g.dados.anteriores, ...g.dados.atividades] : null, fila }); })
      .catch(() => { if (vivo) setDia({ cartoes: null, fila: [] }); });
    return () => { vivo = false; };
  }, [motor, estado.versao]);
  // Sem a lista do Meu dia no aparelho, não dá para saber a próxima: nada aparece (nunca um "fim do dia" falso)
  if (!dia?.cartoes) return null;
  const { cartoes, fila } = dia;
  const c = proximaParada(cartoes, atividadeId, (q) => situacaoDoCartao(q, fila).status);
  if (!c) {
    return (
      <section className="rounded-card bg-white border border-surface-border p-3 flex items-center gap-3" data-proxima-parada="nenhuma">
        <CalendarCheck2 className="w-6 h-6 text-success-600 shrink-0" aria-hidden />
        <p className="flex-1 min-w-0 text-sm text-ink"><span className="font-semibold">Nenhuma outra OS hoje.</span> Bom trabalho!</p>
        <button type="button" onClick={() => irPara({ ver: "dia" })} className="text-sm font-semibold text-primary-700 px-2 touch-target">Meu dia</button>
      </section>
    );
  }
  // "Exibir dados do cliente" desligado: só o número e o título da OS
  const verDados = config.exibirDadosCliente;
  return (
    <section className="rounded-card bg-white border border-surface-border p-3 space-y-2" data-proxima-parada={c.atividadeId}>
      <p className="text-xs font-bold uppercase tracking-wide text-ink-muted">Próxima parada</p>
      <div className="flex items-start gap-3">
        <span className="w-14 shrink-0 text-lg font-bold text-ink tabular-nums">{c.hora ?? "—"}</span>
        <span className="min-w-0">
          <span className="block font-semibold text-ink truncate">{verDados && c.cliente ? c.cliente : c.titulo}</span>
          <span className="block text-sm text-ink-muted truncate">{c.osNumero}{verDados && c.cliente ? ` · ${c.titulo}` : ""}</span>
          {verDados && c.endereco && <span className="block text-sm text-ink-muted truncate"><MapPin className="w-3.5 h-3.5 inline -mt-0.5 mr-1" aria-hidden />{c.endereco}</span>}
        </span>
      </div>
      <button type="button" onClick={() => irPara({ ver: "os", a: c.atividadeId })} data-ir-proxima-parada
        className="w-full rounded-card border-2 border-primary-600 bg-white text-primary-700 py-3 text-base font-bold inline-flex items-center justify-center gap-2 touch-target">
        Ir para a próxima <ArrowRight className="w-5 h-5" aria-hidden />
      </button>
    </section>
  );
}
