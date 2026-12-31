"use client";

import { cn } from "@/lib/utils";
import { irPara } from "@/components/tecnico/contexto";
import { useAgora } from "@/lib/tecnico/use-agora-certa";
import { situacaoDoCartao } from "@/lib/tecnico/chegada";
import { situacaoAndamento, textoAlerta, textoAvisoDoDia, type SituacaoAndamento } from "@/lib/tecnico/andamento";
import type { CartaoTela, OperacaoFila } from "@/lib/tecnico/offline/tipos";
import type { Jornada } from "@/lib/atendimento/prazo";
import { horaDoToque } from "@/lib/tecnico/relogio";
import { MOTIVO_REABERTA } from "@/lib/pausas/regras";

/** O que o aparelho sabe para avisar (vem da lista do dia ou do retrato) */
export interface DadosAndamento { limiteHoras: number; jornada: Jornada }

/**
 * O início que vale no aparelho: o que o servidor mandou ou, sem ele, o primeiro toque na fila que começa a atividade.
 * QA-42: como no servidor (lib/execucao/aviso-cliente), o "Cheguei" também começa a atividade, na hora do toque. Antes
 * só o "Iniciar" contava, e o resumo escrito sem sinal dizia 21:44 enquanto o relatório dizia 21:41 (o "Cheguei").
 */
export function inicioLocal(iniciadaEm: string | null | undefined, fila: OperacaoFila[], atividadeId: string): string | null {
  if (iniciadaEm) return iniciadaEm;
  const toques = fila
    .filter((o) => o.atividadeId === atividadeId && (o.tipo === "iniciar" || (o.tipo === "avisoCliente" && o.dados.evento === "CHEGOU")))
    .map((o) => horaDoToque(o))
    .filter((t): t is string => !!t && Number.isFinite(Date.parse(t)))
    .sort((a, b) => Date.parse(a) - Date.parse(b));
  return toques[0] ?? null;
}

/**
 * De onde conta o aviso de esquecida: o início ou, na OS reaberta, a retomada (a do servidor ou o toque ainda na fila).
 * O início antigo continua a base das horas trabalhadas; contar o aviso dele acusava esquecida logo ao retomar.
 */
export function inicioDoAviso(c: Pick<CartaoTela, "iniciadaEm" | "retomadaEm" | "pausa">, fila: OperacaoFila[], atividadeId: string): string | null {
  const espera = c.pausa?.motivo === MOTIVO_REABERTA ? c.pausa.clientId : null;
  const toque = espera && fila.find((o) => o.atividadeId === atividadeId && o.tipo === "retomar" && o.dados.pausaClientId === espera);
  return (toque ? horaDoToque(toque) : c.retomadaEm) ?? inicioLocal(c.iniciadaEm, fila, atividadeId);
}

/**
 * Faixa de aviso da OS em andamento há muito tempo (outro dia, expediente encerrado ou passou do limite); com `onAbrir`,
 * a faixa inteira é o toque. Varredura g1-02: o aviso neutro do padrão (fundo cinza claro, texto escuro), o mesmo da
 * linha do Meu dia (AvisosDoDia) para os mesmos motivos. O âmbar fica só para o prazo e a "Atenção" do checklist (A18):
 * a OS longa não é perigo nem prazo, e o tempo já vai no estado da linha.
 */
export function FaixaAndamento({ s, titulo, onAbrir, className }: { s: SituacaoAndamento; titulo?: string; onAbrir?: () => void; className?: string }) {
  const texto = textoAlerta(s);
  if (!texto) return null;
  const corpo = (
    <span className="min-w-0 flex-1">
      {titulo && <span className="block text-sm font-bold break-words">{titulo}</span>}
      <span className="block text-sm font-semibold">{texto}</span>
    </span>
  );
  const classe = cn("w-full text-left rounded-card border border-surface-border bg-surface-alt text-ink px-4 py-3 flex items-center gap-3", className);
  return onAbrir
    ? <button type="button" onClick={onAbrir} className={cn(classe, "touch-target")} data-aviso-andamento={s.alerta}>{corpo}</button>
    : <div role="status" className={classe} data-aviso-andamento={s.alerta}>{corpo}</div>;
}

/** A situação de UMA OS da lista (o mesmo cálculo da linha e do aviso do Meu dia) */
export function andamentoDoCartao(c: CartaoTela, fila: OperacaoFila[], andamento: DadosAndamento | null | undefined, agora: number): SituacaoAndamento | null {
  if (!andamento) return null;
  const { status } = situacaoDoCartao(c, fila);
  return situacaoAndamento({ status, inicio: inicioDoAviso(c, fila, c.atividadeId), agora, limiteHoras: andamento.limiteHoras, jornada: andamento.jornada });
}

/**
 * Meu dia: as atividades em andamento que pedem atenção (passaram do limite, fim do expediente ou outro dia). Varredura
 * g1-01/g1-02 (07/12): UMA linha neutra acima das listas (antes, um cartão âmbar por OS, que repetia a lista); o tempo de
 * cada uma vai no estado da linha dela. Com uma OS só, o toque abre a OS.
 */
export function AvisosDoDia({ cartoes, fila, andamento }: { cartoes: CartaoTela[]; fila: OperacaoFila[]; andamento: DadosAndamento | null | undefined }) {
  const agora = useAgora();
  if (!andamento) return null;
  const lista = cartoes.flatMap((c) => {
    const s = andamentoDoCartao(c, fila, andamento, agora);
    return s?.alerta ? [{ c, alerta: s.alerta }] : [];
  });
  const texto = textoAvisoDoDia(lista.map((x) => x.alerta), andamento.limiteHoras);
  if (!texto) return null;
  const motivo = lista.every((x) => x.alerta === lista[0].alerta) ? lista[0].alerta : "varios";
  const classe = "w-full text-left rounded-card border border-surface-border bg-surface-alt text-ink px-4 py-2.5 min-h-[44px] flex items-center text-sm font-semibold";
  return lista.length === 1
    ? <button type="button" onClick={() => irPara({ ver: "os", a: lista[0].c.atividadeId })} className={cn(classe, "touch-target")} data-avisos-andamento data-aviso-andamento={motivo}>{texto}</button>
    : <p role="status" className={classe} data-avisos-andamento data-aviso-andamento={motivo}>{texto}</p>;
}
