"use client";

import { useState } from "react";
import Link from "next/link";
import { CalendarClock, ChevronDown, ChevronLeft, Pause, Pencil, Play, Plus, Send, Trash2 } from "lucide-react";
import { cn, formatarData, formatarDataHora } from "@/lib/utils";
import { Drawer } from "@/components/ui/drawer";
import { FormField } from "@/components/ui/form-field";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { EmailsInput } from "@/components/ui/emails-input";
import { StatusPill, type TomStatus } from "@/components/ui/status-pill";
import { MenuAcoes, ItemMenu, SeparadorMenu } from "@/components/ui/menu-acoes";
import { confirmar, toast } from "@/components/ui/avisos";
import {
  DIAS_DA_SEMANA, FORMATOS_AGENDAMENTO, FREQUENCIAS, MAX_DESTINATARIOS, ROTULO_FORMATO_AGENDAMENTO, ROTULO_FREQUENCIA, ROTULO_SITUACAO_ENVIO,
  nomeDoRelatorio, tamanhoLegivel, textoDoPeriodo, textoFrequencia,
  type AgendamentoTela, type DadosAgendamento, type EnvioAgendadoTela, type RelatorioAgendavel, type SituacaoEnvioAgendado,
} from "@/lib/relatorios/agendador";
import { PrimeiraVez } from "@/components/ui/sem-dado";

const TOM: Record<SituacaoEnvioAgendado, TomStatus> = { ENVIANDO: "previsto", ENVIADO: "ok", PARCIAL: "atencao", FALHOU: "atrasado" };

interface Props {
  inicial: AgendamentoTela[];
  /** Os relatórios que quem está vendo pode agendar (a mesma permissão da tela de cada um) */
  agendaveis: RelatorioAgendavel[];
  /** Somente leitura (o Contador): vê, não mexe */
  somenteLeitura: boolean;
  emailConfigurado: boolean;
  /** "AAAA-MM-DD" de hoje em Brasília */
  hoje: string;
}

const VAZIO: DadosAgendamento = { nome: "", relatorios: [], formato: "PDF", frequencia: "MENSAL", diaSemana: 1, diaMes: 1, destinatarios: [] };

/** "Hoje", "Amanhã" ou a data */
function quando(dia: string, hoje: string): string {
  const amanha = new Date(`${hoje}T12:00:00Z`);
  amanha.setUTCDate(amanha.getUTCDate() + 1);
  if (dia === hoje) return "hoje";
  if (dia === amanha.toISOString().slice(0, 10)) return "amanhã";
  return formatarData(`${dia}T12:00:00`);
}

/** "22/12/2026 às 06:51 (automático) · 3 arquivos · 420 KB" */
function detalheEnvio(e: EnvioAgendadoTela): string {
  const partes = [`${formatarDataHora(e.criadoEm)}${e.automatico ? " (automático)" : e.enviadoPor ? ` por ${e.enviadoPor}` : ""}`];
  if (e.arquivos.length) partes.push(`${e.arquivos.length} ${e.arquivos.length === 1 ? "arquivo" : "arquivos"}`);
  if (e.tamanho) partes.push(tamanhoLegivel(e.tamanho));
  return partes.join(" · ");
}

function Historico({ envios }: { envios: EnvioAgendadoTela[] }) {
  if (!envios.length) return <PrimeiraVez compacto frase="Nenhum envio feito." data-historico-vazio />;
  return (
    <ul className="divide-y divide-surface-border" data-historico>
      {envios.map((e) => (
        <li key={e.id} className="px-4 py-2.5 text-sm" data-envio={e.id}>
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-medium text-ink">{e.periodo}</span>
            <StatusPill tom={TOM[e.situacao]} tamanho="sm">{ROTULO_SITUACAO_ENVIO[e.situacao]}</StatusPill>
          </div>
          <p className="text-ink-muted mt-0.5">{detalheEnvio(e)}</p>
          {e.pendencias.map((p) => <p key={p} className="text-atencao-texto mt-0.5">{p}</p>)}
          {e.erro && <p className="text-atrasado-texto mt-0.5" data-erro-envio>{e.erro}</p>}
        </li>
      ))}
    </ul>
  );
}

function Cartao({ a, hoje, somenteLeitura, ocupado, onEnviar, onEditar, onAtivo, onExcluir }: {
  a: AgendamentoTela; hoje: string; somenteLeitura: boolean; ocupado: boolean;
  onEnviar: () => void; onEditar: () => void; onAtivo: () => void; onExcluir: () => void;
}) {
  const [aberto, setAberto] = useState(false);
  const ultimo = a.envios[0];
  const mexe = !somenteLeitura && a.podeEditar;
  return (
    <section className="rounded-card border border-surface-border bg-white" data-agendamento={a.id}>
      <div className="flex items-start gap-3 px-4 py-3">
        <CalendarClock className={cn("w-5 h-5 mt-0.5 shrink-0", a.ativo ? "text-acento" : "text-ink-subtle")} aria-hidden />
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="font-display text-base font-semibold text-ink">{a.nome}</h2>
            {!a.ativo && <StatusPill tom="previsto" tamanho="sm" data-pausado>Pausado</StatusPill>}
          </div>
          <p className="text-sm text-ink-muted mt-0.5" data-frequencia>
            {textoFrequencia(a)} · {ROTULO_FORMATO_AGENDAMENTO[a.formato]} · {a.destinatarios.length} {a.destinatarios.length === 1 ? "destinatário" : "destinatários"}
          </p>
          <p className="text-sm text-ink mt-1" data-relatorios>{a.relatorios.map(nomeDoRelatorio).join(", ")}</p>
          <p className="text-xs text-ink-subtle mt-1" data-proximo>
            {a.proximo ? `Próximo envio: ${quando(a.proximo, hoje)}, com ${textoDoPeriodo(a.frequencia)}` : "Pausado: não sai sozinho"}
            {ultimo ? ` · Último: ${formatarData(ultimo.criadoEm)}, ${ROTULO_SITUACAO_ENVIO[ultimo.situacao].toLowerCase()}` : ""}
          </p>
        </div>
        {mexe && (
          <div className="flex items-center gap-1 shrink-0">
            <button type="button" onClick={onEnviar} disabled={ocupado} className="btn-secondary inline-flex items-center gap-1.5 text-sm" data-enviar-agora={a.id}>
              <Send className="w-4 h-4" aria-hidden /> <span className="hidden sm:inline">{ocupado ? "Enviando…" : "Enviar agora"}</span>
            </button>
            <MenuAcoes ocupado={ocupado} dadosGatilho={{ "data-acoes-agendamento": a.id }}>
              {(fechar) => (
                <>
                  <ItemMenu id="editar" icone={Pencil} onClick={() => { fechar(); onEditar(); }}>Editar</ItemMenu>
                  <ItemMenu id="ativo" icone={a.ativo ? Pause : Play} onClick={() => { fechar(); onAtivo(); }}>{a.ativo ? "Pausar" : "Ativar"}</ItemMenu>
                  <SeparadorMenu />
                  <ItemMenu id="excluir" icone={Trash2} perigo onClick={() => { fechar(); onExcluir(); }}>Excluir</ItemMenu>
                </>
              )}
            </MenuAcoes>
          </div>
        )}
      </div>
      <button type="button" onClick={() => setAberto((v) => !v)} aria-expanded={aberto} data-abrir-historico={a.id}
        className="w-full flex items-center justify-between gap-2 px-4 py-2 border-t border-surface-border text-sm text-ink-muted hover:bg-surface-alt rounded-b-card">
        <span>Histórico de envios {a.envios.length ? `(${a.envios.length})` : ""}</span>
        <ChevronDown className={cn("w-4 h-4 transition-transform", aberto && "rotate-180")} aria-hidden />
      </button>
      {aberto && <div className="border-t border-surface-border"><Historico envios={a.envios} /></div>}
    </section>
  );
}

function Editor({ aberto, inicial, agendaveis, onFechar, onSalvo, editandoId }: {
  aberto: boolean; inicial: DadosAgendamento; agendaveis: RelatorioAgendavel[]; editandoId: string | null;
  onFechar: () => void; onSalvo: (a: AgendamentoTela) => void;
}) {
  const [d, setD] = useState<DadosAgendamento>(inicial);
  const [erros, setErros] = useState<Record<string, string>>({});
  const [salvando, setSalvando] = useState(false);
  const muda = <K extends keyof DadosAgendamento>(k: K, v: DadosAgendamento[K]) => setD((x) => ({ ...x, [k]: v }));
  const alternar = (id: string) => muda("relatorios", d.relatorios.includes(id) ? d.relatorios.filter((r) => r !== id) : [...d.relatorios, id]);
  const grupos = [...new Set(agendaveis.map((r) => r.grupo))];

  async function salvar() {
    setSalvando(true);
    setErros({});
    try {
      const r = await fetch(editandoId ? `/api/relatorios/agendamentos/${editandoId}` : "/api/relatorios/agendamentos", {
        method: editandoId ? "PATCH" : "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(d),
      });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) {
        if (j.campos) setErros(j.campos);
        toast(j.erro ?? "Não foi possível salvar. Tente de novo.", "erro");
        return;
      }
      toast(editandoId ? "Agendamento salvo." : "Agendamento criado.");
      onSalvo(j.agendamento);
    } finally { setSalvando(false); }
  }

  return (
    <Drawer aberto={aberto} onFechar={onFechar} titulo={editandoId ? "Editar agendamento" : "Novo agendamento"} largura="max-w-xl"
      rodape={(
        <div className="flex justify-end gap-2">
          <button type="button" onClick={onFechar} className="btn-secondary">Cancelar</button>
          <button type="button" onClick={salvar} disabled={salvando} className="btn-primary" data-salvar-agendamento>{salvando ? "Salvando…" : "Salvar"}</button>
        </div>
      )}>
      <div className="space-y-5" data-editor-agendamento>
        <FormField label="Nome" error={erros.nome} required>
          <Input value={d.nome} onChange={(e) => muda("nome", e.target.value)} placeholder="Ex.: Fechamento do mês" maxLength={80} data-campo="nome" />
        </FormField>

        <fieldset data-campo="relatorios">
          <legend className="text-sm font-medium text-ink mb-2">Relatórios <span className="text-atrasado">*</span></legend>
          <div className="space-y-3">
            {grupos.map((g) => (
              <div key={g}>
                <p className="text-xs font-medium uppercase tracking-wide text-ink-subtle mb-1">{g}</p>
                <div className="space-y-1">
                  {agendaveis.filter((r) => r.grupo === g).map((r) => (
                    <label key={r.id} className="flex items-center gap-2 text-sm text-ink min-h-[36px]">
                      <input type="checkbox" checked={d.relatorios.includes(r.id)} onChange={() => alternar(r.id)} data-relatorio-opcao={r.id} className="w-4 h-4" />
                      {r.nome}
                    </label>
                  ))}
                </div>
              </div>
            ))}
          </div>
          {erros.relatorios && <p className="text-sm text-atrasado-texto mt-1">{erros.relatorios}</p>}
        </fieldset>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <FormField label="Frequência" error={erros.frequencia} required>
            <Select value={d.frequencia} onChange={(e) => muda("frequencia", e.target.value as DadosAgendamento["frequencia"])} data-campo="frequencia">
              {FREQUENCIAS.map((f) => <option key={f} value={f}>{ROTULO_FREQUENCIA[f]}</option>)}
            </Select>
          </FormField>
          {d.frequencia === "SEMANAL" && (
            <FormField label="Dia da semana" error={erros.diaSemana} required>
              <Select value={String(d.diaSemana ?? 1)} onChange={(e) => muda("diaSemana", Number(e.target.value))} data-campo="diaSemana">
                {DIAS_DA_SEMANA.map((n, i) => <option key={n} value={i}>{n}</option>)}
              </Select>
            </FormField>
          )}
          {d.frequencia === "MENSAL" && (
            <FormField label="Dia do mês" error={erros.diaMes} required dica="De 1 a 28, para existir em todos os meses.">
              <Select value={String(d.diaMes ?? 1)} onChange={(e) => muda("diaMes", Number(e.target.value))} data-campo="diaMes">
                {Array.from({ length: 28 }, (_, i) => i + 1).map((n) => <option key={n} value={n}>{n}</option>)}
              </Select>
            </FormField>
          )}
        </div>
        <p className="text-sm text-ink-muted -mt-2" data-texto-periodo>Cada envio leva {textoDoPeriodo(d.frequencia)}, de manhã cedo.</p>

        <FormField label="Formato">
          <Select value={d.formato} onChange={(e) => muda("formato", e.target.value as DadosAgendamento["formato"])} data-campo="formato">
            {FORMATOS_AGENDAMENTO.map((f) => <option key={f} value={f}>{ROTULO_FORMATO_AGENDAMENTO[f]}</option>)}
          </Select>
        </FormField>

        <FormField label="Destinatários" error={erros.destinatarios} required dica={`Até ${MAX_DESTINATARIOS} e-mails. Cada um recebe o próprio e-mail, sem ver os outros.`}>
          <EmailsInput value={d.destinatarios} onChange={(v) => muda("destinatarios", v)} placeholder="nome@empresa.com.br" />
        </FormField>
      </div>
    </Drawer>
  );
}

/**
 * Relatórios › Agendador de relatórios (docs/financeiro/relatorios.md): como o do Conta Azul, escolher os relatórios,
 * a frequência e quem recebe por e-mail. "Enviar agora" manda já, com o período que a frequência leva.
 */
export function AgendadorRelatorios({ inicial, agendaveis, somenteLeitura, emailConfigurado, hoje }: Props) {
  const [lista, setLista] = useState(inicial);
  const [editor, setEditor] = useState<{ id: string | null; dados: DadosAgendamento; chave: number } | null>(null);
  const [ocupado, setOcupado] = useState<string | null>(null);
  const podeCriar = !somenteLeitura;

  const trocar = (a: AgendamentoTela) => setLista((l) => (l.some((x) => x.id === a.id) ? l.map((x) => (x.id === a.id ? a : x)) : [...l, a]));
  const novo = () => setEditor({ id: null, dados: VAZIO, chave: Date.now() });

  async function enviar(a: AgendamentoTela) {
    if (!emailConfigurado) { toast("O e-mail da empresa não está configurado (Configurações › E-mail).", "erro"); return; }
    const n = a.destinatarios.length;
    const para = `${n} ${n === 1 ? "destinatário" : "destinatários"}`;
    if (!(await confirmar({ titulo: "Enviar agora", mensagem: `Enviar "${a.nome}" agora para ${para}, com ${textoDoPeriodo(a.frequencia)}?`, confirmarTexto: "Enviar" }))) return;
    setOcupado(a.id);
    try {
      const r = await fetch(`/api/relatorios/agendamentos/${a.id}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ acao: "enviar" }) });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) { toast(j.erro ?? "Não foi possível enviar. Tente de novo.", "erro"); return; }
      const e = j.envio as EnvioAgendadoTela;
      setLista((l) => l.map((x) => (x.id === a.id ? { ...x, envios: [e, ...x.envios].slice(0, 10) } : x)));
      toast(e.situacao === "ENVIADO" ? "Relatórios enviados." : e.situacao === "PARCIAL" ? "Enviado em parte: veja o histórico." : e.erro ?? "Não enviado.", e.situacao === "FALHOU" ? "erro" : "sucesso");
    } finally { setOcupado(null); }
  }

  async function alternarAtivo(a: AgendamentoTela) {
    const r = await fetch(`/api/relatorios/agendamentos/${a.id}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ativo: !a.ativo }) });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) { toast(j.erro ?? "Não foi possível alterar. Tente de novo.", "erro"); return; }
    trocar(j.agendamento);
    toast(a.ativo ? "Agendamento pausado." : "Agendamento ativado.");
  }

  async function excluir(a: AgendamentoTela) {
    if (!(await confirmar({ titulo: "Excluir agendamento", mensagem: `Excluir "${a.nome}"? O histórico de envios vai junto.`, confirmarTexto: "Excluir", perigo: true }))) return;
    const r = await fetch(`/api/relatorios/agendamentos/${a.id}`, { method: "DELETE" });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) { toast(j.erro ?? "Não foi possível excluir. Tente de novo.", "erro"); return; }
    setLista((l) => l.filter((x) => x.id !== a.id));
    toast("Agendamento excluído.");
  }

  return (
    <div className="space-y-4" data-pagina-agendador>
      <Link href="/financeiro/relatorios" className="inline-flex items-center gap-1 text-sm text-ink-muted hover:text-ink" data-voltar-relatorios>
        <ChevronLeft className="w-4 h-4" aria-hidden /> Relatórios
      </Link>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="page-title">Agendador de relatórios</h1>
        {podeCriar && lista.length > 0 && (
          <button type="button" onClick={novo} className="btn-primary inline-flex items-center gap-1.5" data-novo-agendamento>
            <Plus className="w-4 h-4" aria-hidden /> Novo agendamento
          </button>
        )}
      </div>
      {!emailConfigurado && (
        <p className="rounded-card border border-atencao/40 bg-atencao-claro px-4 py-3 text-sm text-atencao-texto" data-sem-email>
          Sem o e-mail da empresa configurado, nada sai. Configure em Configurações › E-mail.
        </p>
      )}

      {lista.length === 0 ? (
        <div className="rounded-card border border-surface-border bg-white px-6 py-12 text-center" data-agendador-vazio>
          <CalendarClock className="w-10 h-10 mx-auto text-acento" aria-hidden />
          <h2 className="font-display text-lg font-semibold text-ink mt-3">Programe o envio automático de relatórios</h2>
          <p className="text-sm text-ink-muted mt-1 max-w-md mx-auto">Escolha os relatórios, a frequência e quem deve recebê-los por e-mail.</p>
          {podeCriar && (
            <button type="button" onClick={novo} className="btn-primary inline-flex items-center gap-1.5 mt-5" data-novo-agendamento>
              <Plus className="w-4 h-4" aria-hidden /> Novo agendamento
            </button>
          )}
        </div>
      ) : (
        <div className="space-y-3" data-lista-agendamentos>
          {lista.map((a) => (
            <Cartao key={a.id} a={a} hoje={hoje} somenteLeitura={somenteLeitura} ocupado={ocupado === a.id}
              onEnviar={() => enviar(a)} onAtivo={() => alternarAtivo(a)} onExcluir={() => excluir(a)}
              onEditar={() => setEditor({ id: a.id, chave: Date.now(), dados: { nome: a.nome, relatorios: a.relatorios, formato: a.formato, frequencia: a.frequencia, diaSemana: a.diaSemana ?? 1, diaMes: a.diaMes ?? 1, destinatarios: a.destinatarios } })} />
          ))}
        </div>
      )}

      {editor && (
        <Editor key={editor.chave} aberto editandoId={editor.id} inicial={editor.dados}
          agendaveis={agendaveis}
          onFechar={() => setEditor(null)} onSalvo={(a) => { trocar(a); setEditor(null); }} />
      )}
    </div>
  );
}
