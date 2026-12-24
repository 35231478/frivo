"use client";

import { useState } from "react";
import Link from "next/link";
import { AlertTriangle, CalendarClock, CheckCircle2, CircleX } from "lucide-react";
import type { ParamsUrl } from "@/lib/listagem";
import { cn } from "@/lib/utils";
import { PLANILHA } from "@/lib/planilha";
import { TabelaPro } from "@/components/listagem/tabela-pro";
import { hrefLista } from "@/lib/relatorios-operacional/abas";
import { ROTULO_PMOC, SITUACOES_PMOC, type SituacaoPmoc } from "@/lib/relatorios-operacional/climatizacao";
import type { LocalPmoc, PainelClimatizacao, PainelPmoc } from "@/lib/relatorios-operacional/climatizacao-server";
import { textoDias, textoMeses } from "@/lib/relatorios-operacional/tabelas";
import { BarrasDistribuicao, Bloco, CartaoNumero } from "./pecas";
import { SemResultado } from "@/components/ui/sem-dado";

const n = (v: number) => v.toLocaleString("pt-BR");
const VAZIO = <SemResultado compacto periodo frase="Nenhum dado no período." />;

const CARTAO: Record<SituacaoPmoc, { icone: typeof CheckCircle2; dica: string }> = {
  REALIZADA: { icone: CheckCircle2, dica: "O equipamento foi atendido na OS da manutenção." },
  ATRASADA: { icone: AlertTriangle, dica: "A data passou e a OS continua aberta." },
  NAO_REALIZADA: { icone: CircleX, dica: "A data passou sem OS, com a OS cancelada ou concluída sem o equipamento." },
  PREVISTA: { icone: CalendarClock, dica: "A data ainda não chegou." },
};

/** Os primeiros são os que têm mais atraso */
const LOCAIS_A_VISTA = 10;

function Pmoc({ pmoc, sp }: { pmoc: PainelPmoc; sp: ParamsUrl }) {
  const [todos, setTodos] = useState(false);
  const locais = todos ? pmoc.locais : pmoc.locais.slice(0, LOCAIS_A_VISTA);
  const href = (sit: SituacaoPmoc | null, local?: string) => hrefLista("climatizacao", sp, { lista: "pmoc", sit, local });
  const numero = (l: LocalPmoc, s: SituacaoPmoc) => (l.situacoes[s]
    ? <Link href={href(s, l.id)} prefetch={false} aria-label={`${l.cliente}, ${l.local}, ${ROTULO_PMOC[s]}: ${l.situacoes[s]}. Abrir a lista`} className="tabular-nums text-acento hover:underline">{n(l.situacoes[s])}</Link>
    : <span className={cn("tabular-nums", PLANILHA.apagado)}>0</span>);
  return (
    <Bloco id="pmoc" titulo={pmoc.meses.de === pmoc.meses.ate ? "PMOC do mês" : "PMOC dos meses"} dica="As manutenções dos planos ativos e publicados, com a mesma regra do documento do PMOC. Cada equipamento conta em cada serviço."
      sub={[textoMeses(pmoc.meses), `${n(pmoc.total)} ${pmoc.total === 1 ? "manutenção" : "manutenções"}`, pmoc.percentual !== null && `${pmoc.percentual}% cumprido`].filter(Boolean).join(" · ")} href={href(null)}>
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3" data-cartoes-relatorio>
        {SITUACOES_PMOC.map((s) => <CartaoNumero key={s} id={`pmoc-${s}`} rotulo={ROTULO_PMOC[s]} valor={n(pmoc.situacoes[s])} icone={CARTAO[s].icone} href={href(s)} dica={CARTAO[s].dica} />)}
      </div>
      {pmoc.locais.length > 0 && (
        <div className="mt-3 -mx-4 -mb-4 border-t border-surface-border overflow-hidden rounded-b-[inherit]" data-bloco="pmoc-locais">
          <TabelaPro
            tela="relatorio-pmoc-locais"
            barra={<span className="text-sm text-ink-muted">{pmoc.locais.length === 1 ? "1 local" : `${n(pmoc.locais.length)} locais`}</span>}
            colunas={[
              { id: "cliente", titulo: "Cliente", obrigatoria: true, classe: "truncate" }, { id: "local", titulo: "Local", largura: 240, obrigatoria: true, classe: "truncate" },
              ...SITUACOES_PMOC.map((s) => ({ id: s, titulo: ROTULO_PMOC[s], largura: 130, alinhar: "direita" as const })),
            ]}
            linhas={locais.map((l) => ({
              id: l.id, atributos: { "data-local-pmoc": l.id }, titulos: { cliente: l.cliente, local: l.local },
              celulas: { cliente: <span className={PLANILHA.nome}>{l.cliente}</span>, local: <span className={PLANILHA.apagado}>{l.local}</span>, ...Object.fromEntries(SITUACOES_PMOC.map((s) => [s, numero(l, s)])) },
            }))}
            cartoes={
              <div className="p-3 grid grid-cols-1 gap-2">
                {locais.map((l) => (
                  <div key={l.id} className="card p-3" data-cartao-local={l.id}>
                    <p className="text-sm font-medium text-ink truncate">{l.cliente}</p>
                    <p className="text-xs text-ink-muted truncate">{l.local}</p>
                    <dl className="mt-2 grid grid-cols-2 gap-x-4 gap-y-1 text-sm">
                      {SITUACOES_PMOC.map((s) => <div key={s} className="flex justify-between gap-2"><dt className="text-ink-muted">{ROTULO_PMOC[s]}</dt><dd>{numero(l, s)}</dd></div>)}
                    </dl>
                  </div>
                ))}
              </div>
            }
          />
          {pmoc.locais.length > LOCAIS_A_VISTA && (
            <button type="button" onClick={() => setTodos(!todos)} aria-expanded={todos} data-todos-locais className="w-full py-2.5 text-sm font-medium text-acento border-t border-surface-border hover:bg-surface-alt">
              {todos ? "Mostrar menos" : `Mostrar os ${n(pmoc.locais.length)} locais`}
            </button>
          )}
        </div>
      )}
    </Bloco>
  );
}

export function AbaClimatizacao({ painel, sp }: { painel: PainelClimatizacao; sp: ParamsUrl }) {
  const { pmoc, equipamentos, tecnicos, retornos, garantias, retornoDias, temTipos } = painel;
  const maior = Math.max(1, ...equipamentos.map((e) => e.retornos));
  return (
    <div className="space-y-3">
      {pmoc && <Pmoc pmoc={pmoc} sp={sp} />}
      <div className="grid grid-cols-1 xl:grid-cols-2 gap-3 items-start">
        <Bloco id="equipamentos-retorno" titulo="Equipamentos com mais retorno" href={hrefLista("climatizacao", sp, { lista: "retornos" })}
          dica={`OS de retorno no mesmo equipamento até ${textoDias(retornoDias)} depois do último serviço, e as OS de garantia. A regra é a do Desempenho.`}
          sub={`${n(retornos)} ${retornos === 1 ? "retorno" : "retornos"} no período`}>
          {!temTipos && <p className="mb-2 text-xs text-ink-muted" data-sem-tipos>Só as OS de garantia contam: nenhum tipo de OS está marcado como retorno em Desempenho › Configuração.</p>}
          {equipamentos.length === 0 ? VAZIO : (
            <ul className="-mx-1.5" data-equipamentos-retorno>
              {equipamentos.map((e) => (
                <li key={e.id} data-equipamento={e.id}>
                  <Link href={hrefLista("climatizacao", sp, { lista: "retornos", equip: e.id })} prefetch={false} aria-label={`${e.nome}, ${e.cliente}: ${e.retornos} ${e.retornos === 1 ? "retorno" : "retornos"}. Abrir a lista`} className="block px-1.5 py-1.5 rounded-md hover:bg-surface-alt">
                    <span className="flex justify-between gap-2 text-sm"><span className="font-medium text-ink truncate">{e.nome}</span><span className="tabular-nums font-semibold text-ink" data-valor>{n(e.retornos)}</span></span>
                    <span className="block text-xs text-ink-muted truncate">{[e.cliente, e.local].filter(Boolean).join(" · ")}</span>
                    <span className="mt-1 block h-1.5 rounded-sm bg-surface-alt overflow-hidden"><span className="block h-full bg-acento rounded-sm" style={{ width: `${(e.retornos / maior) * 100}%` }} /></span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </Bloco>
        <Bloco id="garantias-tecnico" titulo="Retornos em garantia por técnico" href={hrefLista("climatizacao", sp, { lista: "garantias" })}
          dica="As OS de garantia contam para quem fez o serviço original. Com mais de um técnico no serviço, conta para cada um."
          sub={`${n(garantias)} OS de garantia no período`}>
          {tecnicos.length === 0 ? VAZIO : <BarrasDistribuicao rotulo="OS de garantia por técnico" total={garantias} itens={tecnicos.map((t) => ({ id: t.id, nome: t.nome, texto: t.nome, quantas: t.quantas, href: hrefLista("climatizacao", sp, { lista: "garantias", colab: t.id }) }))} />}
        </Bloco>
      </div>
    </div>
  );
}
