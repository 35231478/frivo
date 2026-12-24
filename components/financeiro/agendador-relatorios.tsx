"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { CalendarClock, Copy, History, Pause, Pencil, Play, Plus, Send, Trash2, X } from "lucide-react";
import { formatarData, formatarDataHora } from "@/lib/utils";
import { Drawer } from "@/components/ui/drawer";
import { StatusPill, type TomStatus } from "@/components/ui/status-pill";
import { AcoesComBotao, MenuAcoes, ItemMenu, SeparadorMenu } from "@/components/ui/menu-acoes";
import { confirmar, toast } from "@/components/ui/avisos";
import { BotaoNovo, CabecalhoLista } from "@/components/listagem/cabecalho-lista";
import { CampoBusca } from "@/components/listagem/listagem-ui";
import { LinhaPesquisa } from "@/components/listagem/linha-pesquisa";
import { PainelDaLista } from "@/components/listagem/painel-lista";
import { CheckboxSelecao, CheckboxSelecaoPagina, SelecaoLinhasProvider, useSelecaoLinhas } from "@/components/listagem/selecao-linhas";
import { TabelaPro, type ColunaPro, type LinhaPro } from "@/components/listagem/tabela-pro";
import {
  ROTULO_SITUACAO_ENVIO, relatoriosDosItens, tamanhoLegivel, textoFrequencia,
  type AgendamentoTela, type EnvioAgendadoTela, type SituacaoEnvioAgendado,
} from "@/lib/relatorios/agendador";
import { nomeDoPeriodo } from "@/lib/relatorios/agendador-periodos";
import { semAcento } from "@/lib/listagem";
import { PrimeiraVez, SemResultado } from "@/components/ui/sem-dado";

const TOM: Record<SituacaoEnvioAgendado, TomStatus> = { ENVIANDO: "previsto", ENVIADO: "ok", PARCIAL: "atencao", FALHOU: "atrasado" };
export const URL_AGENDADOR = "/financeiro/agendador";

interface Props {
  inicial: AgendamentoTela[];
  /** Somente leitura (o Contador): vê, não mexe */
  somenteLeitura: boolean;
  emailConfigurado: boolean;
  /** "AAAA-MM-DD" de hoje em Brasília */
  hoje: string;
}

/** "Hoje", "Amanhã" ou a data */
function quando(dia: string, hoje: string): string {
  const amanha = new Date(`${hoje}T12:00:00Z`);
  amanha.setUTCDate(amanha.getUTCDate() + 1);
  if (dia === hoje) return "Hoje";
  if (dia === amanha.toISOString().slice(0, 10)) return "Amanhã";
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

type Ordem = "nome" | "proximo" | "criadoEm";
/** Os pausados (sem próximo envio) ficam no fim nos dois sentidos */
export function ordenarAgendamentos(lista: AgendamentoTela[], por: Ordem, dir: "asc" | "desc"): AgendamentoTela[] {
  const s = dir === "asc" ? 1 : -1;
  return [...lista].sort((a, b) => {
    if (por === "proximo" && (!a.proximo || !b.proximo)) return a.proximo ? -1 : b.proximo ? 1 : a.nome.localeCompare(b.nome, "pt-BR");
    return s * (por === "nome" ? a.nome.localeCompare(b.nome, "pt-BR") : (a[por] ?? "").localeCompare(b[por] ?? "")) || a.nome.localeCompare(b.nome, "pt-BR");
  });
}

const COLUNAS: ColunaPro[] = [
  { id: "nome", titulo: "Nome", obrigatoria: true, minimo: 180, ordenar: "nome" },
  { id: "relatorios", titulo: "Relatórios", largura: 300, minimo: 140, classe: "truncate" },
  { id: "recorrencia", titulo: "Recorrência", largura: 210, minimo: 120, classe: "truncate" },
  { id: "proximo", titulo: "Próximo envio em", largura: 140, minimo: 110, ordenar: "proximo" },
  { id: "ultimo", titulo: "Último envio", largura: 190, minimo: 120 },
  { id: "criado", titulo: "Criado em", largura: 110, minimo: 95, ordenar: "criadoEm" },
];

/** A barra de seleção: quantos estão marcados e Excluir de uma vez */
function BarraSelecao({ onExcluir, ocupado }: { onExcluir: (ids: string[], limpar: () => void) => void; ocupado: boolean }) {
  const { selecionados, limpar } = useSelecaoLinhas();
  const n = selecionados.size;
  if (!n) return null;
  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 px-3 py-2 text-sm text-ink" data-barra-selecao>
      <span className="font-medium">{n} {n === 1 ? "selecionado" : "selecionados"}</span>
      <button type="button" disabled={ocupado} onClick={() => onExcluir([...selecionados], limpar)} className="btn-secondary inline-flex items-center gap-1.5 text-sm text-atrasado" data-excluir-selecionados>
        <Trash2 className="w-4 h-4" aria-hidden /> Excluir
      </button>
      <button type="button" onClick={limpar} className="ml-auto inline-flex items-center gap-1 text-ink-muted hover:text-ink" data-limpar-selecao><X className="w-4 h-4" aria-hidden /> Limpar seleção</button>
    </div>
  );
}

/**
 * Relatórios › Agendador de relatórios (docs/financeiro/relatorios.md): os agendamentos em tabela, com pesquisa, ordem,
 * seleção e o menu de cada linha. Criar, editar e clonar abrem o formulário em tela cheia (/novo e /[id]).
 */
export function AgendadorRelatorios({ inicial, somenteLeitura, emailConfigurado, hoje }: Props) {
  const router = useRouter();
  const [lista, setLista] = useState(inicial);
  // A tela volta do formulário com a lista nova do servidor
  const [veio, setVeio] = useState(inicial);
  if (veio !== inicial) { setVeio(inicial); setLista(inicial); }
  const [busca, setBusca] = useState("");
  const [ordem, setOrdem] = useState<{ por: Ordem; dir: "asc" | "desc" }>({ por: "proximo", dir: "asc" });
  const [historico, setHistorico] = useState<string | null>(null);
  const [ocupado, setOcupado] = useState<string | null>(null);

  const mexe = (a: AgendamentoTela) => !somenteLeitura && a.podeEditar;
  const nomesDe = (a: AgendamentoTela) => relatoriosDosItens(a.itens).map((r) => a.nomes[r] ?? r).join(", ");
  const visiveis = useMemo(() => {
    const alvo = semAcento(busca.trim());
    const nomes = (a: AgendamentoTela) => [a.nome, ...Object.values(a.nomes), ...a.destinatarios].join(" ");
    return ordenarAgendamentos(alvo ? lista.filter((a) => semAcento(nomes(a)).includes(alvo)) : lista, ordem.por, ordem.dir);
  }, [lista, busca, ordem]);
  const idsMarcaveis = useMemo(() => (somenteLeitura ? [] : visiveis.filter((a) => a.podeEditar).map((a) => a.id)), [visiveis, somenteLeitura]);
  const comHistorico = lista.find((a) => a.id === historico) ?? null;
  const trocar = (a: AgendamentoTela) => setLista((l) => l.map((x) => (x.id === a.id ? a : x)));

  async function enviar(a: AgendamentoTela) {
    if (!emailConfigurado) { toast("O e-mail da empresa não está configurado (Configurações › E-mail).", "erro"); return; }
    const n = a.destinatarios.length, para = `${n} ${n === 1 ? "destinatário" : "destinatários"}`;
    if (!(await confirmar({ titulo: "Enviar agora", mensagem: `Enviar "${a.nome}" para ${para}? O período conta de hoje.`, confirmarTexto: "Enviar" }))) return;
    setOcupado(a.id);
    try {
      const r = await fetch(`/api/relatorios/agendamentos/${a.id}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ acao: "enviar" }) });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) { toast(j.erro ?? "Relatórios não enviados. Tente de novo.", "erro"); return; }
      const e = j.envio as EnvioAgendadoTela;
      setLista((l) => l.map((x) => (x.id === a.id ? { ...x, envios: [e, ...x.envios].slice(0, 10) } : x)));
      router.refresh();
      toast(e.situacao === "ENVIADO" ? "Relatórios enviados." : e.situacao === "PARCIAL" ? "Enviado em parte: veja o histórico." : e.erro ?? "Não enviado.", e.situacao === "FALHOU" ? "erro" : "sucesso");
    } finally { setOcupado(null); }
  }

  async function alternarAtivo(a: AgendamentoTela) {
    const r = await fetch(`/api/relatorios/agendamentos/${a.id}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ativo: !a.ativo }) });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) { toast(j.erro ?? "Agendamento não alterado. Tente de novo. Tente de novo.", "erro"); return; }
    trocar(j.agendamento);
    toast(a.ativo ? "Agendamento pausado." : "Agendamento ativado.");
    router.refresh();
  }

  async function excluir(ids: string[], limpar?: () => void) {
    const um = ids.length === 1 ? lista.find((a) => a.id === ids[0]) : null;
    if (!(await confirmar({
      titulo: um ? "Excluir agendamento" : `Excluir ${ids.length} agendamentos`,
      mensagem: um ? `Excluir "${um.nome}"? O histórico de envios vai junto.` : "Excluir os agendamentos selecionados? O histórico de envios vai junto.", confirmarTexto: "Excluir", perigo: true,
    }))) return;
    setOcupado(ids[0]);
    try {
      const r = await fetch("/api/relatorios/agendamentos", { method: "DELETE", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ids }) });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) { toast(j.erro ?? "Agendamento não excluído. Tente de novo.", "erro"); return; }
      setLista((l) => l.filter((x) => !ids.includes(x.id)));
      limpar?.();
      router.refresh();
      toast(ids.length === 1 ? "Agendamento excluído." : `${ids.length} agendamentos excluídos.`);
    } finally { setOcupado(null); }
  }

  const ultimo = (a: AgendamentoTela) => {
    const e = a.envios[0];
    return e ? <span className="inline-flex items-center gap-2">{formatarData(e.criadoEm)}<StatusPill tom={TOM[e.situacao]} tamanho="sm">{ROTULO_SITUACAO_ENVIO[e.situacao]}</StatusPill></span> : <span className="text-ink-subtle">Nenhum envio</span>;
  };
  const proximo = (a: AgendamentoTela) => (a.proximo ? quando(a.proximo, hoje) : a.ativo ? "Sem data" : <StatusPill tom="previsto" tamanho="sm">Pausado</StatusPill>);
  const acoes = (a: AgendamentoTela) => (
    <MenuAcoes semIcones ocupado={ocupado === a.id} rotulo={`Ações de ${a.nome}`} dadosGatilho={{ "data-acoes-agendamento": a.id }}>
      {(fechar) => (
        <>
          {mexe(a) && <ItemMenu id="editar" icone={Pencil} href={`${URL_AGENDADOR}/${a.id}`}>Editar</ItemMenu>}
          {mexe(a) && <ItemMenu id="clonar" icone={Copy} href={`${URL_AGENDADOR}/novo?copiar=${a.id}`}>Clonar</ItemMenu>}
          {mexe(a) && <ItemMenu id="ativo" icone={a.ativo ? Pause : Play} onClick={() => { fechar(); alternarAtivo(a); }}>{a.ativo ? "Pausar" : "Ativar"}</ItemMenu>}
          {mexe(a) && <ItemMenu id="enviar" icone={Send} onClick={() => { fechar(); enviar(a); }}>Enviar agora</ItemMenu>}
          <ItemMenu id="historico" icone={History} onClick={() => { fechar(); setHistorico(a.id); }}>Histórico de envios</ItemMenu>
          {mexe(a) && <SeparadorMenu />}
          {mexe(a) && <ItemMenu id="excluir" icone={Trash2} perigo onClick={() => { fechar(); excluir([a.id]); }}>Excluir</ItemMenu>}
        </>
      )}
    </MenuAcoes>
  );

  const comSelecao = !somenteLeitura && lista.some(mexe);
  const colunas: ColunaPro[] = [
    ...(comSelecao ? [{ id: "sel", titulo: "Selecionar", cabecalho: <CheckboxSelecaoPagina />, largura: 44, fixa: true }] : []),
    ...COLUNAS,
    { id: "acoes", titulo: "Ações", largura: 96, fixa: true, grudada: true, alinhar: "direita" },
  ];
  const linhas: LinhaPro[] = visiveis.map((a) => ({
    id: a.id, atributos: { "data-agendamento": a.id }, ...(mexe(a) && { href: `${URL_AGENDADOR}/${a.id}` }),
    titulos: { relatorios: a.itens.map((i) => `${a.nomes[i.relatorio] ?? i.relatorio}: ${nomeDoPeriodo(i.periodo).toLowerCase()}`).join("\n"), recorrencia: textoFrequencia(a) },
    celulas: {
      sel: mexe(a) ? <CheckboxSelecao id={a.id} rotulo={a.nome} /> : null,
      nome: <span className="font-medium text-ink">{a.nome}</span>,
      relatorios: nomesDe(a), recorrencia: textoFrequencia(a),
      proximo: <span data-proximo>{proximo(a)}</span>, ultimo: ultimo(a), criado: formatarData(a.criadoEm), acoes: <AcoesComBotao>{acoes(a)}</AcoesComBotao>,
    },
  }));
  const novo = (
    <Link href={`${URL_AGENDADOR}/novo`} className="btn-primary inline-flex items-center gap-1.5" data-novo-agendamento>
      <Plus className="w-4 h-4" aria-hidden /> Novo agendamento
    </Link>
  );

  return (
    <div className="space-y-4" data-pagina-agendador>
      <CabecalhoLista titulo="Agendador de relatórios" voltar="/financeiro/relatorios" total={lista.length} atualizarSozinha={false}
        novo={!somenteLeitura && lista.length > 0 ? <BotaoNovo rotulo="Novo agendamento" href={`${URL_AGENDADOR}/novo`} dados={{ "data-novo-agendamento": "" }} /> : undefined} />
      {!emailConfigurado && (
        <p className="rounded-card border border-atencao/40 bg-atencao-claro px-4 py-3 text-sm text-atencao-texto" data-sem-email>
          Sem o e-mail da empresa configurado, nada sai. Configure em Configurações › E-mail.
        </p>
      )}

      {lista.length === 0 ? (
        <div className="rounded-card border border-surface-border bg-white px-6 py-12 text-center" data-agendador-vazio>
          <CalendarClock className="w-10 h-10 mx-auto text-acento" aria-hidden />
          <h2 className="font-display text-lg font-semibold text-ink mt-3">Programe o envio automático de relatórios</h2>
          <p className="text-sm text-ink-muted mt-1 max-w-md mx-auto">Escolha os relatórios, a recorrência e quem deve recebê-los por e-mail.</p>
          {!somenteLeitura && <div className="mt-5">{novo}</div>}
        </div>
      ) : (
        <SelecaoLinhasProvider idsPagina={idsMarcaveis}>
          <PainelDaLista>
          <div className="p-3"><LinhaPesquisa busca={<CampoBusca valor={busca} onChange={setBusca} placeholder="Pesquisar" rotulo="Pesquisar agendamentos" />} /></div>
          <BarraSelecao ocupado={ocupado !== null} onExcluir={excluir} />
          {visiveis.length === 0
            ? <div><SemResultado compacto busca={busca} rotulo="Limpar pesquisa" onLimpar={() => setBusca("")} data-pesquisa-vazia /></div>
            : (
              <TabelaPro tela="agendador-relatorios" colunasNoCabecalho colunas={colunas} linhas={linhas} atributos={{ "data-lista-agendamentos": true }}
                ordenacao={{ ativa: ordem.por, dir: ordem.dir, onOrdenar: (k) => setOrdem((o) => ({ por: k as Ordem, dir: o.por === k && o.dir === "asc" ? "desc" : "asc" })) }}
                cartoes={(
                  <ul className="divide-y divide-surface-border">
                    {visiveis.map((a) => (
                      <li key={a.id} className="px-4 py-3 flex items-start gap-3" data-cartao-agendamento={a.id}>
                        {mexe(a) && <CheckboxSelecao id={a.id} rotulo={a.nome} />}
                        <button type="button" className="min-w-0 flex-1 text-left" onClick={() => (mexe(a) ? router.push(`${URL_AGENDADOR}/${a.id}`) : setHistorico(a.id))}>
                          <span className="block font-medium text-ink">{a.nome}</span>
                          <span className="block text-sm text-ink-muted truncate">{nomesDe(a)}</span>
                          <span className="block text-sm text-ink-muted">{textoFrequencia(a)}</span>
                          <span className="block text-sm text-ink mt-1">Próximo envio: {proximo(a)}</span>
                        </button>
                        {acoes(a)}
                      </li>
                    ))}
                  </ul>
                )} />
            )}
          </PainelDaLista>
        </SelecaoLinhasProvider>
      )}

      <Drawer aberto={!!comHistorico} onFechar={() => setHistorico(null)} titulo={`Histórico de envios: ${comHistorico?.nome ?? ""}`} largura="max-w-xl">
        {comHistorico && <Historico envios={comHistorico.envios} />}
      </Drawer>
    </div>
  );
}
