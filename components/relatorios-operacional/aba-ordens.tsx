"use client";

import { AlertTriangle, CheckCircle2, FilePlus2 } from "lucide-react";
import type { ParamsUrl } from "@/lib/listagem";
import { hrefLista, type ListaOs } from "@/lib/relatorios-operacional/abas";
import { status } from "@/lib/ui/tokens";
import type { PainelOrdens } from "@/lib/relatorios-operacional/ordens-server";
import { BarrasDistribuicao, Bloco, CartaoNumero } from "./pecas";
import { GraficoPontos } from "./grafico-pontos";

const n = (v: number) => v.toLocaleString("pt-BR");

export function AbaOrdens({ painel, sp, periodo }: { painel: PainelOrdens; sp: ParamsUrl; /** O período da tela, por extenso */ periodo: string }) {
  const href = (lista: ListaOs, em?: string) => hrefLista("ordens", sp, { lista, em });
  return (
    <div className="space-y-3">
      <div className="grid grid-cols-2 lg:grid-cols-3 gap-3" data-cartoes-relatorio>
        <CartaoNumero id="os-abertas" rotulo="Abertas" valor={n(painel.abertas)} sub={periodo} icone={FilePlus2} href={href("os-abertas")} dica="Pela abertura do chamado; sem chamado, pela criação da OS. Inclui as canceladas depois." />
        <CartaoNumero id="os-concluidas" rotulo="Concluídas" valor={n(painel.concluidas)} cor={status.ok.DEFAULT} sub={periodo} icone={CheckCircle2} href={href("os-concluidas")} dica="Pelo dia da conclusão, também as abertas antes do período." />
        <CartaoNumero id="os-atrasadas" rotulo="Atrasadas" valor={n(painel.atrasadas)} cor={status.atrasado.DEFAULT} sub="Todo o período" icone={AlertTriangle} href={href("os-atrasadas")} dica="Em aberto com o prazo já vencido hoje, em todo o período." />
      </div>
      <div className="grid grid-cols-1 xl:grid-cols-2 gap-3">
        <Bloco id="os-tipos" titulo="Distribuição por tipo" dica="As OS abertas no período. Sem tipo próprio, vale o tipo das atividades da OS." sub={`${n(painel.abertas)} ${painel.abertas === 1 ? "OS aberta" : "OS abertas"} no período`} href={href("os-abertas")}>
          {painel.abertas === 0 ? <p className="py-14 text-center text-sm text-ink-muted">Nenhum dado no período.</p> : (
            <div className="max-h-48 overflow-y-auto pr-1">
              <BarrasDistribuicao rotulo="OS abertas por tipo" total={painel.abertas}
                itens={painel.porTipo.map((t) => ({ id: t.id, nome: t.nome, texto: t.nome, quantas: t.quantas, href: hrefLista("ordens", sp, { lista: "os-abertas", tipo: t.id }) }))} />
            </div>
          )}
        </Bloco>
        <Bloco id="os-desempenho" titulo="Desempenho" sub={painel.serieAbertas.porMes ? "Abertas e concluídas por mês" : "Abertas e concluídas por dia"}>
          <GraficoPontos serie={painel.serieAbertas} tipo="barras" nome="Abertas" formatar={n} hrefDe={(em) => href("os-abertas", em)}
            segunda={{ serie: painel.serieConcluidas, nome: "Concluídas", hrefDe: (em) => href("os-concluidas", em) }} />
        </Bloco>
      </div>
    </div>
  );
}
