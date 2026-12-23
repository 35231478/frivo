"use client";

/**
 * A aba Histórico da OS. Como no Field (parte 5): o filtro "Ordem de serviço n" (a OS ou uma atividade) e os
 * registros POR DIA, cada um com quem, a ação e a hora; nas alterações, "Antes" e "Depois"; nos envios, para quem
 * foi (regra em lib/os/ficha/historico-field). Do Frivo ficam o "Resumo" (o que se repete, agrupado) e os filtros
 * Tudo, Atendimento, Valores e Sistema (lib/os/historico).
 */
import { usePermissoes } from "@/components/providers/permissoes-provider";
import { useMemo, useState } from "react";
import {
  CalendarClock, ChevronRight, CircleCheck, Code, Copy, DollarSign, Link2, Package, Paperclip, Pencil, Plus, Send, Trash2, type LucideIcon,
} from "lucide-react";
import { AvatarTecnico } from "@/components/ui/avatar-tecnico";
import { toast } from "@/components/ui/avisos";
import { Dica } from "@/components/ui/dica";
import {
  categoriaDaLinha, categoriaDoEvento, contarPorFiltro, filtrar, FILTROS_HISTORICO, resumirHistorico, semCodigoDeStatus,
  type EventoHistorico, type FiltroHistorico,
} from "@/lib/os/historico";
import { ALVO_OS, atividadesComRegistro, dadoTecnico, filtrarPorAlvo, lerAlteracoes, porDia, tipoDoRegistro, type TipoDoRegistro } from "@/lib/os/ficha/historico-field";
import { cn, formatarDataHora } from "@/lib/utils";
import { PrimeiraVez, SemResultado } from "@/components/ui/sem-dado";

const hora = (d: Date | string) => new Date(d).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit", timeZone: "America/Sao_Paulo" });


/** O ícone da ação, como no Field */
const ICONE_REGISTRO: Record<TipoDoRegistro, LucideIcon> = {
  criacao: Plus, anexo: Paperclip, envio: Send, exclusao: Trash2, conclusao: CircleCheck, agenda: CalendarClock, material: Package, valor: DollarSign, vinculo: Link2, edicao: Pencil,
};

/** Quantas linhas o cartão mostra antes de "Ver todo o histórico" */
const LINHAS_HISTORICO = 8;

/**
 * O histórico em duas leituras: POR DIA (o registro como foi gravado, igual ao Field, e o padrão) e o RESUMO do
 * gestor (lib/os/historico: agrupado, sem códigos, com o status automático junto da causa — cada linha agrupada
 * abre os registros dela).
 */
export function HistoricoOs({ historico: tudo, numero, atividades = [] }: {
  historico: any[]; numero?: string | null; atividades?: { id: string; titulo: string }[];
}) {
  const [modo, setModo] = useState<"resumo" | "registro">("registro");
  const [alvo, setAlvo] = useState(ALVO_OS);
  const opcoesAlvo = useMemo(() => atividadesComRegistro(tudo, atividades), [tudo, atividades]);
  const historico = useMemo(() => filtrarPorAlvo(tudo, alvo), [tudo, alvo]);
  const [todo, setTodo] = useState(false);
  const [abertas, setAbertas] = useState<Set<string>>(new Set());
  // O registro com o dado técnico aberto (o "<>" do Field): só para o Administrador (decisão do Edione, 23/12)
  const { role } = usePermissoes();
  const verTecnico = role === "ADMIN" || role === "SUPER_ADMIN";
  const [tecnico, setTecnico] = useState<string | null>(null);
  const [filtro, setFiltro] = useState<FiltroHistorico>("tudo");
  const todasLinhas = useMemo(() => resumirHistorico(historico), [historico]);
  const doEvento = (e: EventoHistorico) => categoriaDoEvento(e.acao);
  const contagem = useMemo(
    () => (modo === "resumo" ? contarPorFiltro(todasLinhas, categoriaDaLinha) : contarPorFiltro(historico, doEvento)),
    [modo, todasLinhas, historico],
  );
  if (tudo.length === 0) return <PrimeiraVez compacto frase="Nenhum registro." />;

  // O filtro vale nas duas leituras: no resumo pela linha, no registro completo por registro
  const linhas = filtrar(todasLinhas, filtro, categoriaDaLinha);
  const registros = filtrar(historico as EventoHistorico[], filtro, doEvento) as any[];
  const total = modo === "resumo" ? linhas.length : registros.length;
  const vazio = filtro !== "tudo" && total === 0;
  const alternar = (id: string) => setAbertas((a) => { const n = new Set(a); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  const dias = porDia(todo ? registros : registros.slice(0, LINHAS_HISTORICO));
  const ponto = <span className="absolute -left-[4.5px] top-1.5 w-2 h-2 rounded-full bg-surface-border ring-2 ring-white" aria-hidden="true" />;

  return (
    <div className="space-y-3" data-historico={modo}>
      {/* Como no Field: a OS inteira ou uma atividade */}
      <label className="block max-w-xs">
        <span className="sr-only">Ver o histórico de</span>
        <select value={alvo} onChange={(e) => { setAlvo(e.target.value); setTodo(false); }} data-historico-alvo
          className="w-full rounded-md border border-surface-border bg-white px-2.5 py-1.5 text-sm text-ink">
          <option value={ALVO_OS}>{numero ? `Ordem de serviço ${numero}` : "Ordem de serviço"}</option>
          {opcoesAlvo.map((a) => <option key={a.id} value={a.id}>{a.titulo}</option>)}
        </select>
      </label>
      <div className="flex items-center gap-1 text-xs" role="group" aria-label="Como ver o histórico">
        {(["registro", "resumo"] as const).map((m) => (
          <button key={m} type="button" onClick={() => { setModo(m); setTodo(false); }} aria-pressed={modo === m} data-modo-historico={m}
            className={cn("px-2.5 py-1 rounded-md font-medium transition-colors", modo === m ? "bg-surface-alt text-ink" : "text-ink-muted hover:text-ink")}>
            {m === "resumo" ? "Resumo" : "Por dia"}
          </button>
        ))}
        <Dica rotulo="Histórico" texto="Por dia é a auditoria: cada evento como foi gravado, com a hora, quem fez e, nas alterações, o antes e o depois. O resumo junta o que se repete (fotos, itens executados, edições seguidas) e mostra o status da OS junto do que o causou." />
      </div>
      <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Filtrar o histórico" data-historico-filtros>
        {FILTROS_HISTORICO.map((f) => (
          <button key={f.id} type="button" onClick={() => { setFiltro(f.id); setTodo(false); }} aria-pressed={filtro === f.id}
            data-historico-filtro={f.id}
            className={cn("inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-xs font-medium transition-colors",
              filtro === f.id ? "border-acento bg-acento-claro text-acento" : "border-surface-border text-ink-muted hover:text-ink")}>
            {f.rotulo}<span className="tabular-nums opacity-80">{contagem[f.id]}</span>
          </button>
        ))}
      </div>
      {vazio && <SemResultado compacto frase="Nenhum registro neste filtro." onLimpar={() => { setFiltro("tudo"); setAlvo(ALVO_OS); }} data-historico-vazio />}
      <ol className={cn("relative ml-1 border-l border-surface-border", modo !== "resumo" && "hidden")}>
        {modo === "resumo"
          ? (todo ? linhas : linhas.slice(0, LINHAS_HISTORICO)).map((l) => (
            <li key={l.id} className="relative pl-4 pb-4" data-historico-item data-historico-qtd={l.quantidade}>
              {ponto}
              <p className="text-[11px] text-ink-muted tabular-nums">{formatarDataHora(l.quando)}{l.quem ? ` — ${l.quem}` : ""}</p>
              <p className="text-sm text-ink font-medium leading-snug">
                {l.titulo}
                {l.consequencia && <span className="ml-1.5 text-xs font-medium text-ink-muted" data-historico-consequencia>· {l.consequencia}</span>}
              </p>
              {l.detalhe && <p className="text-xs text-ink-muted break-words">{l.detalhe}</p>}
              {l.itens.length > 1 && (
                <>
                  <button type="button" onClick={() => alternar(l.id)} aria-expanded={abertas.has(l.id)} data-historico-abrir={l.id}
                    className="mt-0.5 inline-flex items-center gap-0.5 text-[11px] font-semibold text-acento hover:underline">
                    <ChevronRight className={cn("w-3 h-3 transition-transform", abertas.has(l.id) && "rotate-90")} aria-hidden="true" />
                    {abertas.has(l.id) ? "Ocultar os registros" : `Ver os ${l.itens.length} registros`}
                  </button>
                  {abertas.has(l.id) && (
                    <ul className="mt-1 space-y-1 border-l border-surface-linha pl-3" data-historico-registros={l.id}>
                      {l.itens.map((r: any) => (
                        <li key={r.id} className="text-xs text-ink-muted">
                          <span className="tabular-nums">{formatarDataHora(r.criadoEm)}</span> — <span className="text-ink">{r.acao}</span>{r.detalhes ? `: ${semCodigoDeStatus(r.detalhes)}` : ""}
                        </li>
                      ))}
                    </ul>
                  )}
                </>
              )}
            </li>
          ))
          : null}
      </ol>
      {modo === "registro" && (
        <div className="space-y-4" data-historico-dias>
          {dias.map((d) => (
            <section key={d.dia} data-historico-dia={d.dia}>
              <h3 className="mb-1.5 text-xs font-semibold text-ink-muted">{d.titulo}</h3>
              <ol className="divide-y divide-surface-linha rounded-lg border border-surface-border">
                {d.registros.map((h: any) => {
                  const alt = lerAlteracoes(h.alteracoes);
                  const tipo = tipoDoRegistro(h.acao);
                  const Icone = ICONE_REGISTRO[tipo];
                  return (
                    <li key={h.id} className="px-3 py-2.5 flex items-start gap-3" data-historico-item data-historico-registro>
                      <span className="relative shrink-0" data-historico-quem>
                        <AvatarTecnico nome={h.usuario?.nome ?? "Sistema"} fotoUrl={h.usuario?.avatar ?? null} size={32} />
                        <span className="absolute -right-1 -bottom-1 w-[18px] h-[18px] rounded-full bg-white border border-surface-border flex items-center justify-center" data-historico-icone={tipo}>
                          <Icone className="w-2.5 h-2.5 text-ink-muted" aria-hidden />
                        </span>
                      </span>
                      <div className="min-w-0 flex-1">
                      <div className="flex items-start justify-between gap-3">
                        <p className="min-w-0 text-sm leading-snug">
                          <span className="font-semibold text-ink">{h.usuario?.nome ?? "Sistema"}</span>{" "}
                          <span className="text-ink">{h.acao}</span>
                        </p>
                        <span className="shrink-0 flex items-center gap-1">
                          <span className="text-[11px] text-ink-muted tabular-nums">{hora(h.criadoEm)}</span>
                          {verTecnico && <button type="button" onClick={() => setTecnico((x) => (x === h.id ? null : h.id))} aria-expanded={tecnico === h.id} title="Dados técnicos" aria-label="Dados técnicos do registro" data-historico-tecnico={h.id}
                            className="w-7 h-7 -my-1 inline-flex items-center justify-center rounded-md text-ink-subtle hover:text-acento hover:bg-surface-page"><Code className="w-3.5 h-3.5" aria-hidden /></button>}
                        </span>
                      </div>
                      {/* O texto que só repete os campos da tabela do antes e depois não aparece duas vezes */}
                      {h.detalhes && h.detalhes !== alt.mudancas.map((m) => m.campo).join(", ") && <p className="text-xs text-ink-muted break-words">{semCodigoDeStatus(h.detalhes)}</p>}
                      {alt.mudancas.length > 0 && (
                        <div className="mt-1.5 grid grid-cols-[auto_1fr_1fr] gap-x-3 gap-y-0.5 text-xs" data-historico-mudancas>
                          <span className="text-ink-muted" />
                          <span className="font-semibold text-ink-muted">Antes</span>
                          <span className="font-semibold text-ink-muted">Depois</span>
                          {alt.mudancas.map((m, i) => (
                            <div key={i} className="contents" data-historico-mudanca={m.campo}>
                              <span className="text-ink-muted">{m.campo}</span>
                              <span className="text-ink-muted line-through decoration-ink-muted/40 break-words">{m.antes}</span>
                              <span className="text-ink break-words">{m.depois}</span>
                            </div>
                          ))}
                        </div>
                      )}
                      {alt.destinatarios.length > 0 && (
                        <p className="mt-1 text-xs text-ink-muted break-words" data-historico-destinatarios>Para: {alt.destinatarios.join(", ")}</p>
                      )}
                      {verTecnico && tecnico === h.id && (
                        <div className="relative mt-2" data-historico-dado-tecnico>
                          <pre className="max-h-64 overflow-auto rounded-lg border border-surface-border bg-surface-page p-3 pr-10 text-[11px] leading-relaxed text-ink whitespace-pre-wrap break-all">{dadoTecnico(h)}</pre>
                          <button type="button" title="Copiar" aria-label="Copiar os dados técnicos"
                            onClick={() => { void navigator.clipboard?.writeText(dadoTecnico(h)).then(() => toast("Dados técnicos copiados.")).catch(() => toast("Não foi possível copiar. Tente de novo.", "erro")); }}
                            className="absolute right-2 top-2 p-1.5 rounded-md text-ink-muted hover:text-acento hover:bg-white"><Copy className="w-3.5 h-3.5" aria-hidden /></button>
                        </div>
                      )}
                      </div>
                    </li>
                  );
                })}
              </ol>
            </section>
          ))}
        </div>
      )}
      {total > LINHAS_HISTORICO && (
        <button type="button" onClick={() => setTodo((v) => !v)} data-historico-todo className="text-xs font-semibold text-acento hover:underline">
          {todo ? "Mostrar menos" : modo === "resumo" ? `Ver todo o histórico (${linhas.length})` : `Ver todos os registros (${registros.length})`}
        </button>
      )}
    </div>
  );
}
