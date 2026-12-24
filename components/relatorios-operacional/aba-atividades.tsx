"use client";

import { Ban, CalendarClock, CheckCircle2, CirclePause, Hourglass, Play, Truck, XCircle } from "lucide-react";
import type { ComponentType } from "react";
import type { ParamsUrl } from "@/lib/listagem";
import { avaliacoesTexto } from "@/lib/clientes/satisfacao";
import { CARTOES_ATIVIDADES, hrefLista, ROTULO_CARTAO, textoMedia, type CartaoAtividades } from "@/lib/relatorios-operacional/abas";
import { COR_SITUACAO, type Situacao } from "@/lib/operacao/situacao";
import type { PainelAtividades } from "@/lib/relatorios-operacional/servidor";
import { BarrasDistribuicao, Bloco, CartaoNumero } from "./pecas";
import { GraficoPontos } from "./grafico-pontos";

const ICONE: Record<CartaoAtividades, ComponentType<{ className?: string }>> = {
  pendentes: Hourglass, agendadas: CalendarClock, deslocamento: Truck, andamento: Play, pausadas: CirclePause, impedidas: Ban, concluidas: CheckCircle2, canceladas: XCircle,
};
/** A cor é a da Linha do tempo e do Mapa */
const SITUACAO: Record<CartaoAtividades, Situacao> = {
  pendentes: "PENDENTE", agendadas: "AGENDADA", deslocamento: "EM_DESLOCAMENTO", andamento: "EM_ANDAMENTO", pausadas: "PAUSADA", impedidas: "IMPEDIDA", concluidas: "CONCLUIDA", canceladas: "CANCELADA",
};
const DICA: Partial<Record<CartaoAtividades, string>> = {
  pendentes: "Sem colaborador definido, em todo o período.",
  agendadas: "Com colaborador definido e ainda não iniciadas, pelo dia do agendamento.",
  deslocamento: "O colaborador tocou em A caminho hoje e ainda não chegou.",
  andamento: "Iniciadas e sem pausa aberta, pelo dia do início.",
  pausadas: "Com uma pausa aberta que não é impedimento, pelo dia do início.",
  impedidas: "Com um impedimento aberto, pelo dia do início.",
  concluidas: "Pelo dia da conclusão. As de OS cancelada ficam em Canceladas.",
  canceladas: "Canceladas ou de OS cancelada, pelo dia do agendamento.",
};

export function AbaAtividades({ painel, sp, periodo }: { painel: PainelAtividades; sp: ParamsUrl; /** O período da tela, por extenso */ periodo: string }) {
  const total = painel.porTipo.reduce((s, t) => s + t.quantas, 0);
  return (
    <div className="space-y-3">
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3" data-cartoes-relatorio>
        {CARTOES_ATIVIDADES.map((c) => (
          <CartaoNumero key={c} id={c} rotulo={ROTULO_CARTAO[c]} valor={painel.cartoes[c].toLocaleString("pt-BR")} icone={ICONE[c]} dica={DICA[c]}
            cor={COR_SITUACAO[SITUACAO[c]].borda} sub={c === "pendentes" ? "Todo o período" : periodo} href={hrefLista("atividades", sp, { lista: c })} />
        ))}
      </div>
      <div className="grid grid-cols-1 xl:grid-cols-2 gap-3">
        <Bloco id="concluidas" titulo="Atividades concluídas" sub={painel.concluidas.porMes ? "Por mês" : "Por dia"} href={hrefLista("atividades", sp, { lista: "concluidas" })}>
          <GraficoPontos serie={painel.concluidas} tipo="barras" nome="Concluídas" formatar={(v) => v.toLocaleString("pt-BR")} hrefDe={(em) => hrefLista("atividades", sp, { lista: "concluidas", em })} />
        </Bloco>
        <Bloco id="tipos" titulo="Distribuição por tipo de OS" dica="Todas as atividades do período, menos as pendentes." sub={`${total.toLocaleString("pt-BR")} ${total === 1 ? "atividade" : "atividades"} no período`}
          href={hrefLista("atividades", sp, { lista: "periodo" })}>
          {total === 0 ? <p className="py-14 text-center text-sm text-ink-muted">Nenhum dado no período.</p> : (
            <div className="max-h-48 overflow-y-auto pr-1">
              <BarrasDistribuicao rotulo="Atividades por tipo de OS" total={total}
                itens={painel.porTipo.map((t) => ({ id: t.id, nome: t.nome, texto: t.nome, quantas: t.quantas, href: hrefLista("atividades", sp, { lista: "periodo", tipo: t.id }) }))} />
            </div>
          )}
        </Bloco>
        <Bloco id="media" titulo="Média de avaliação" dica="A nota do cliente no aceite da OS, pelo dia da confirmação." className="xl:col-span-2"
          sub={painel.avaliacoes ? `${textoMedia(painel.mediaGeral)} em ${avaliacoesTexto(painel.avaliacoes)}` : undefined} href={hrefLista("atividades", sp, { lista: "avaliacoes" })}>
          <GraficoPontos serie={painel.media} tipo="linha" nome="Média" formatar={textoMedia} hrefDe={(em) => hrefLista("atividades", sp, { lista: "avaliacoes", em })} />
        </Bloco>
      </div>
    </div>
  );
}
