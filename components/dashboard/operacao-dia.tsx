import Link from "next/link";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { AvatarTecnico } from "@/components/ui/avatar-tecnico";
import { ListaDoDia } from "@/components/dashboard/lista-do-dia";
import { Painel } from "@/components/dashboard/ui";
import { COR_SITUACAO, ROTULO_SITUACAO, estiloSituacao } from "@/lib/operacao/situacao";
import {
  concluidasDoDia, contagemPorSituacao, diaAnterior, diaSeguinte, faixaDeAgora, faixasDoDia, fimPrevisto, naoIniciadaHa, hrefCalendarioDia, hrefPainelDia,
  rotuloDoDia, situacaoNoPainel, tecnicosDoGrupo, textoConcluidas, type AtividadePainel,
} from "@/lib/dashboard/operacao-dia";
import { horaBR } from "@/lib/fuso";
import type { DadosBloco } from "@/lib/dashboard/visao-geral-server";
import { PrimeiraVez } from "@/components/ui/sem-dado";

/**
 * "Operação do dia" do Painel operacional (o Início do Field): à esquerda, o dia com as setas, "X de Y atividades
 * concluídas", a barra e a contagem por situação; à direita, a lista por horário, com cliente e situação, e as
 * atividades do mesmo horário juntas. As cores são as da Linha do tempo e do Mapa (lib/operacao/situacao).
 */

const MAX_ROSTOS = 3;

function LinhaAtividade({ a, agora, quem }: { a: AtividadePainel; agora: string | null; /** Celular: quem executa (no computador, a Linha do tempo) */ quem?: string | null }) {
  const fim = fimPrevisto(a);
  const situacao = situacaoNoPainel(a.situacao);
  const atraso = agora ? naoIniciadaHa(a, agora) : null;
  return (
    <li>
      <Link href={`/ordens/${a.osId}`} data-atividade-painel={a.id}
        className="flex items-stretch gap-3 py-2 -mx-2 px-2 rounded-md hover:bg-surface-alt">
        <span aria-hidden className="w-1 shrink-0 rounded-full" style={{ background: COR_SITUACAO[situacao].borda }} />
        <span className="w-12 shrink-0 text-xs tabular-nums text-ink-muted pt-0.5">
          {a.desde ? `desde ${a.desde}` : a.inicio && !a.semHorario ? horaBR(a.inicio) : "—"}
          {fim && <span className="block">{`~${fim}`}</span>}
        </span>
        <span className="min-w-0 flex-1">
          <span className="block text-sm text-ink sm:truncate" data-servico>{a.tipo ?? a.titulo}</span>
          <span className="block text-xs text-ink-muted sm:truncate">{a.cliente} · <span className="tabular-nums whitespace-nowrap">{a.numero}</span></span>
          <span className="lg:hidden block text-xs text-ink-muted" data-quem-executa>{quem ?? "Sem técnico"}</span>
          {atraso && <span className="block text-xs font-medium text-atrasado tabular-nums" data-nao-iniciada>{atraso}</span>}
        </span>
        {/* O selo da situação, com a bolinha na mesma cor da barra e da contagem (como no Início do Field) */}
        <span className="self-start shrink-0 inline-flex items-center gap-1.5 rounded-full bg-surface-alt px-2 py-0.5 text-[11px] font-medium text-ink"
          data-situacao={situacao}>
          <span aria-hidden className="w-1.5 h-1.5 rounded-full shrink-0" style={{ background: COR_SITUACAO[situacao].borda }} />
          {ROTULO_SITUACAO[situacao]}
        </span>
      </Link>
    </li>
  );
}

export function SecaoOperacao({ d, verCalendario }: { d: DadosBloco["operacao"]; verCalendario: boolean }) {
  const r = rotuloDoDia(d.dia, d.hoje);
  const total = concluidasDoDia(d.atividades);
  const contagem = contagemPorSituacao(d.atividades);
  const faixas = faixasDoDia(d.atividades);
  // O atraso e a hora de agora só valem no dia de hoje
  const agora = d.dia === d.hoje ? d.agora : null;
  const seta = "inline-flex items-center justify-center w-8 h-8 max-lg:w-11 max-lg:h-11 rounded-md border border-surface-border bg-white text-ink hover:bg-surface-alt";
  return (
    <Painel id="operacao" titulo="Operação do dia" link={verCalendario ? { rotulo: "Ver no calendário", href: hrefCalendarioDia(d.dia) } : null}>
      <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,17rem)_minmax(0,1fr)] gap-6 lg:gap-8">
        <div className="min-w-0" data-resumo-dia>
          <div className="flex items-center gap-3">
            <Link href={hrefPainelDia(diaAnterior(d.dia), d.hoje)} className={seta} aria-label="Dia anterior" data-dia-anterior scroll={false}>
              <ChevronLeft className="w-4 h-4" aria-hidden />
            </Link>
            <div className="flex-1 min-w-0 flex items-center gap-3" data-dia={d.dia}>
              <span className="font-display text-[34px] leading-none font-medium text-ink tabular-nums">{r.numero}</span>
              <span className="min-w-0">
                <span className="block text-sm font-medium text-ink truncate">{r.mes}</span>
                <span className="block text-xs text-ink-muted truncate">{r.semana}</span>
              </span>
            </div>
            <Link href={hrefPainelDia(diaSeguinte(d.dia), d.hoje)} className={seta} aria-label="Dia seguinte" data-dia-seguinte scroll={false}>
              <ChevronRight className="w-4 h-4" aria-hidden />
            </Link>
          </div>

          <p className="mt-5 text-sm text-ink" data-concluidas>{textoConcluidas(total)}</p>
          {/* A barra: um trecho por situação, do tamanho da quantidade (sem atividade, a barra vazia) */}
          <div className="mt-2 h-2 rounded-full bg-surface-alt overflow-hidden flex" role="img" aria-label={textoConcluidas(total)} data-barra-dia>
            {contagem.filter((c) => c.quantidade > 0).map((c) => (
              <span key={c.situacao} style={{ width: `${(c.quantidade / d.atividades.length) * 100}%`, background: COR_SITUACAO[c.situacao].borda }} />
            ))}
          </div>

          <ul className="mt-4 space-y-1.5" data-contagem-situacao>
            {contagem.map((c) => (
              <li key={c.situacao} className={c.quantidade ? "flex items-center gap-2 text-sm text-ink" : "flex items-center gap-2 text-sm text-ink-muted"}
                data-situacao-contagem={c.situacao}>
                <span aria-hidden className="w-2.5 h-2.5 rounded-sm shrink-0" style={estiloSituacao(c.situacao)} />
                <span className="flex-1">{ROTULO_SITUACAO[c.situacao]}</span>
                <span className="tabular-nums">{c.quantidade}</span>
              </li>
            ))}
          </ul>
        </div>

        <div className="min-w-0" data-lista-dia>
          {faixas.length === 0 ? <PrimeiraVez compacto frase="Nenhuma atividade neste dia." /> : (
            <ListaDoDia key={d.dia} faixa={agora ? faixaDeAgora(faixas, agora) : null}>
              {faixas.map((f) => (
                <div key={f.rotulo} data-faixa={f.rotulo}>
                  <p className="text-xs font-medium text-ink-muted mb-1">{f.rotulo}</p>
                  {f.grupos.map((g) => {
                    const juntas = g.hora !== null && g.atividades.length > 1;
                    const ids = juntas ? tecnicosDoGrupo(g) : [];
                    return (
                      <div key={`${f.rotulo}-${g.hora}-${g.atividades[0].id}`} className={juntas ? "rounded-md border border-surface-linha px-2 py-1 my-1" : undefined}
                        data-grupo-paralelo={juntas ? g.atividades.length : undefined}>
                        {juntas && (
                          <div className="flex items-center justify-between gap-2 py-1 text-xs text-ink-muted">
                            <span>{g.atividades.length} atividades em paralelo</span>
                            <span className="flex items-center -space-x-1.5">
                              {ids.slice(0, MAX_ROSTOS).map((id) => (
                                <AvatarTecnico key={id} nome={d.tecnicos[id]?.nome ?? null} fotoUrl={d.tecnicos[id]?.foto ?? null} size={22} className="ring-2 ring-white" />
                              ))}
                              {ids.length > MAX_ROSTOS && <span className="pl-2.5">{`+${ids.length - MAX_ROSTOS}`}</span>}
                            </span>
                          </div>
                        )}
                        <ul className={juntas ? "divide-y divide-surface-linha" : undefined}>
                          {g.atividades.map((a) => <LinhaAtividade key={a.id} a={a} agora={agora} quem={a.tecnicoIds.map((id) => d.tecnicos[id]?.nome).filter(Boolean).join(", ") || null} />)}
                        </ul>
                      </div>
                    );
                  })}
                </div>
              ))}
            </ListaDoDia>
          )}
        </div>
      </div>
    </Painel>
  );
}
