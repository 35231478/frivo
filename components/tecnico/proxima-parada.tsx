"use client";

import { useEffect, useState } from "react";
import { cn } from "@/lib/utils";
import { irPara, useTecnico } from "@/components/tecnico/contexto";
import { CARTAO, TITULO_GRUPO } from "@/components/tecnico/grade";
import { LinhasIdentidadeOs } from "@/components/tecnico/identidade-os";
import { identidadeDaOs } from "@/lib/tecnico/linha-os";
import { guardadoDoRetrato, situacaoDoCartao, type Guardado } from "@/lib/tecnico/chegada";
import { proximaParada } from "@/lib/tecnico/conclusao-os";
import type { CartaoTela, OperacaoFila } from "@/lib/tecnico/offline/tipos";

/** A lista do Meu dia guardada no aparelho (abre sem sinal) */
interface MeuDiaGuardado { dados: { atividades: CartaoTela[]; anteriores: CartaoTela[] } | null; baixadoEm?: number }

/**
 * Concluiu: a PRÓXIMA PARADA do dia, a um toque (a OS seguinte do Meu dia, na ordem do horário). Lê a lista que
 * o Meu dia já guardou no aparelho — sem sinal também. Botão de contorno: o principal da tela continua sendo o
 * aceite do cliente ou o relatório.
 */
export function ProximaParada({ atividadeId }: { atividadeId: string }) {
  const { motor, config, estado } = useTecnico();
  const [dia, setDia] = useState<{ cartoes: CartaoTela[] | null; fila: OperacaoFila[]; guardados: Map<string, Guardado>; listaEm: number | null } | null>(null);
  // A fila inteira do aparelho (não só a desta OS): outra concluída aqui, ainda a enviar, não é a próxima. QA-41: e a
  // cópia de cada OS guardada depois da lista (a concluída que já subiu), a mesma leitura da linha do Meu dia
  useEffect(() => {
    let vivo = true;
    const banco = motor?.banco;
    void Promise.all([banco?.ler<MeuDiaGuardado>("meuDia") ?? null, banco?.fila() ?? [], banco?.retratos() ?? []])
      .then(([g, fila, retratos]) => {
        if (!vivo) return;
        const guardados = new Map(retratos.map((r) => [r.atividadeId, guardadoDoRetrato(r.retrato, r.salvoEm)] as const));
        setDia({ cartoes: g?.dados ? [...g.dados.anteriores, ...g.dados.atividades] : null, fila, guardados, listaEm: g?.baixadoEm ?? null });
      })
      .catch(() => { if (vivo) setDia({ cartoes: null, fila: [], guardados: new Map(), listaEm: null }); });
    return () => { vivo = false; };
  }, [motor, estado.versao]);
  // Sem a lista do Meu dia no aparelho, não dá para saber a próxima: nada aparece (nunca um "fim do dia" falso)
  if (!dia?.cartoes) return null;
  const { cartoes, fila, guardados, listaEm } = dia;
  const c = proximaParada(cartoes, atividadeId, (q) => situacaoDoCartao(q, fila, { guardado: guardados.get(q.atividadeId), listaEm }).status);
  if (!c) {
    return (
      <section className={cn(CARTAO, "pl-4 pr-1 py-1 min-h-[56px] flex items-center gap-3")} data-proxima-parada="nenhuma">
        <p className="flex-1 min-w-0 text-sm font-semibold text-ink">Nenhuma outra OS hoje.</p>
        <button type="button" onClick={() => irPara({ ver: "dia" })} className="text-sm font-semibold text-primary-700 px-3 touch-target">Meu dia</button>
      </section>
    );
  }
  // Varredura g1-54: o título de grupo do app, sem ícones; a OS com a mesma identidade da linha do Meu dia (tipo, local e
  // cliente, sem travessão — "Exibir dados do cliente" desligado: só o tipo); sem hora, nada no lugar dela
  const id = identidadeDaOs(c, { verDados: config.exibirDadosCliente });
  return (
    <section className="space-y-1.5" data-proxima-parada={c.atividadeId}>
      <h2 className={TITULO_GRUPO}>Próxima parada</h2>
      <div className={cn(CARTAO, "p-3 space-y-3")}>
        <div className="flex items-start gap-3">
          {c.hora && <span className="w-12 shrink-0 text-base font-bold text-ink tabular-nums" data-hora-proxima>{c.hora}</span>}
          <span className="min-w-0 flex-1">
            <LinhasIdentidadeOs id={id} titulo={c.titulo} />
            <span className="block text-xs text-ink-subtle tabular-nums" data-os-proxima>{c.osNumero}</span>
          </span>
        </div>
        <button type="button" onClick={() => irPara({ ver: "os", a: c.atividadeId })} data-ir-proxima-parada
          className="w-full rounded-card border border-surface-border bg-white text-ink min-h-[48px] py-3 text-base font-semibold inline-flex items-center justify-center active:bg-surface-alt touch-target">
          Ir para a próxima
        </button>
      </div>
    </section>
  );
}
