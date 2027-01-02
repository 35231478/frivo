"use client";

import { useEffect, useState, useTransition, type ReactNode } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { ArrowLeft, CalendarDays, ExternalLink, FileSpreadsheet, Headset, Inbox, MessageCircle, QrCode } from "lucide-react";
import { cn, formatarData, formatarDataHora, LABELS_PRIORIDADE } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Dica } from "@/components/ui/dica";
import { InputData, isoParaBr } from "@/components/ui/input-data";
import { StatusPill } from "@/components/ui/status-pill";
import { BuscaSelect, type OpcaoBusca } from "@/components/ui/busca-select";
import { PrimeiraVez, SemResultado } from "@/components/ui/sem-dado";
import { usePermissoes } from "@/components/providers/permissoes-provider";
import { FiltroTextoUrl, textoIntervalo, type FiltroDef } from "@/components/listagem/barra-filtros";
import { FiltroEscolhas } from "@/components/listagem/filtro-escolhas";
import { Paginacao } from "@/components/listagem/listagem-ui";
import { CabecalhoLista, MaisAcoes } from "@/components/listagem/cabecalho-lista";
import { BotaoFiltros, FiltrosAplicados } from "@/components/listagem/filtros-lista";
import { OsInativarBotao } from "@/components/os/os-inativar";
import { AceitarNaGaveta } from "@/components/calendario/aceitar-na-gaveta";
import { SugestaoDoChamado } from "@/components/solicitacoes/sugestao-do-chamado";
import type { OpcaoDoChamado } from "@/lib/despacho/sugestao-do-chamado";
import { TAMANHO_OPERACIONAL } from "@/lib/listagem";
import {
  PARAMS_FILTROS_SOLICITACOES, ROTULO_SITUACAO_SOLICITACAO, SITUACOES_SOLICITACAO, lerSituacaoSolicitacao,
  type SituacaoSolicitacao, type SolicitacaoDaLista,
} from "@/lib/solicitacoes-lista";
import { etiquetaDeCadastro } from "@/lib/listagem/etiqueta-filtro";
import { soAtivos } from "@/lib/listagem/ativo-ou-escolhido";

const ROTA = "/solicitacoes";
const AJUDA = "Os pedidos dos clientes pelo portal, pelo QR Code e pelo WhatsApp. Aceitar e agendar marca a OS; recusar cancela, com o motivo.";
const TOM: Record<SituacaoSolicitacao, "atencao" | "ok" | "atrasado"> = { PENDENTE: "atencao", ACEITA: "ok", RECUSADA: "atrasado" };
const ABAS = [...SITUACOES_SOLICITACAO, "todas"] as const;
const ROTULO_ABA: Record<(typeof ABAS)[number], string> = { PENDENTE: "Pendentes", ACEITA: "Aceitas", RECUSADA: "Recusadas", todas: "Todas" };
const VAZIO: Record<(typeof ABAS)[number], string> = {
  PENDENTE: "Nenhuma solicitação pendente.", ACEITA: "Nenhuma solicitação aceita.", RECUSADA: "Nenhuma solicitação recusada.", todas: "Nenhuma solicitação recebida.",
};
const ICONE_CANAL: Record<string, typeof Headset> = { "QR Code": QrCode, WhatsApp: MessageCircle };

const Selo = ({ s }: { s: SituacaoSolicitacao }) => <StatusPill tom={TOM[s]} tamanho="sm" data-situacao-solicitacao={s}>{ROTULO_SITUACAO_SOLICITACAO[s]}</StatusPill>;

/** O cartão da lista, como no Field: número e data, cliente, endereço e situação */
function Cartao({ s, aberta, onAbrir }: { s: SolicitacaoDaLista; aberta: boolean; onAbrir: () => void }) {
  return (
    <li>
      <button type="button" onClick={onAbrir} aria-current={aberta || undefined} data-solicitacao={s.id}
        className={cn("block w-full text-left rounded-card border bg-white px-3 py-2 transition-colors", aberta ? "border-acento ring-1 ring-acento" : "border-surface-border hover:border-acento/50")}>
        <span className="flex items-center justify-between gap-2 text-xs text-ink-muted tabular-nums"><span>{s.numero}</span><span>{formatarData(s.criadoEm, "dd/MM/yyyy HH:mm")}</span></span>
        <span className="block mt-0.5 text-sm font-semibold text-ink break-words">{s.cliente}</span>
        {s.endereco && <span className="block text-sm text-ink-muted truncate">{s.endereco}</span>}
        {s.situacao === "PENDENTE" && s.descricao && <span className="mt-0.5 text-sm text-ink break-words line-clamp-2" data-pedido-no-cartao>{s.descricao}</span>}
        <span className="flex flex-wrap items-center gap-2 mt-1">
          <Selo s={s.situacao} />
          {s.urgenciaCliente && s.situacao === "PENDENTE" && <span className="text-xs text-atencao-texto break-words">{s.urgenciaCliente}</span>}
        </span>
      </button>
    </li>
  );
}

/** A solicitação aberta: o pedido do cliente e o que fazer com ele */
function Detalhe({ s, veConversas, onAceitar, onTratada, onVoltar }: {
  s: SolicitacaoDaLista; veConversas: boolean; onAceitar: (opcao: OpcaoDoChamado | null) => void; onTratada: () => void; onVoltar: () => void;
}) {
  const { pode } = usePermissoes();
  const linha = (rotulo: string, valor: ReactNode) => valor ? (
    <div className="grid grid-cols-1 sm:grid-cols-[11rem_minmax(0,1fr)] gap-x-4 gap-y-0.5 py-2 border-b border-surface-linha last:border-b-0">
      <dt className="text-sm text-ink-muted">{rotulo}</dt><dd className="text-sm text-ink break-words">{valor}</dd>
    </div>
  ) : null;
  const Icone = ICONE_CANAL[s.canal] ?? Headset;
  const pendente = s.situacao === "PENDENTE";
  const aceita = pendente && pode("ordens", "editar");
  return (
    <article className="flex flex-col min-h-0 h-full" data-solicitacao-aberta={s.id}>
      <header className="p-4 border-b border-surface-border space-y-3">
        <button type="button" onClick={onVoltar} className="lg:hidden inline-flex items-center gap-1 py-1 text-sm font-medium text-acento" data-voltar-lista><ArrowLeft className="w-4 h-4" aria-hidden /> Voltar às solicitações</button>
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            <h2 className="text-base font-semibold text-ink break-words">{s.numero} - {s.cliente}</h2>
            <p className="mt-1 flex flex-wrap items-center gap-2 text-sm text-ink-muted">
              <Selo s={s.situacao} /><span className="inline-flex items-center gap-1" data-canal={s.canal}><Icone className="w-3.5 h-3.5" aria-hidden /> {s.canal}</span>
            </p>
          </div>
          {/* No celular, sem os ícones, as três ações cabem numa linha */}
          <div className="flex flex-wrap items-center gap-2 max-sm:gap-1.5 max-sm:[&>*]:px-2.5 max-sm:[&>*>svg]:hidden" data-acoes-solicitacao>
            {aceita && <Button variant="secondary" onClick={() => onAceitar(null)} data-aceitar-solicitacao={s.id}><CalendarDays className="w-4 h-4" aria-hidden /> Escolher horário</Button>}
            {pendente && <OsInativarBotao osId={s.id} numero={s.numero} status="AGUARDANDO_ATENDIMENTO" modo="recusar" onAlterado={onTratada} />}
            <Link href={`/ordens/${s.id}`} prefetch={false} className="btn-secondary" data-abrir-os><ExternalLink className="w-4 h-4" aria-hidden /> Abrir a OS</Link>
          </div>
        </div>
      </header>
      <div className="flex-1 min-h-0 overflow-y-auto p-4 space-y-4">
        {/* O que o cliente pediu vem antes da sugestão: no celular, ela sozinha enche a tela */}
        <div>
          <h3 className="text-sm font-semibold text-ink mb-1">Descrição</h3>
          {pendente && s.urgenciaCliente && <p className="mb-1 text-sm font-medium text-atencao-texto break-words" data-urgencia-aberta>{s.urgenciaCliente}</p>}
          <p className="text-sm text-ink whitespace-pre-line break-words" data-pedido-cliente>{s.descricao}</p>
        </div>
        {aceita && <SugestaoDoChamado key={s.id} id={s.id} onEscolher={onAceitar} onAceita={onTratada} onTratada={onTratada} />}
        {s.recusa && (
          <p className="rounded-lg border border-surface-border bg-surface-alt/60 px-3 py-2 text-sm text-ink break-words" data-recusa>
            Recusada por {s.recusa.por} em {formatarDataHora(s.recusa.em)}. {s.recusa.motivo ? `Motivo: ${s.recusa.motivo}` : "Sem motivo informado."}
          </p>
        )}
        <dl>
          {linha("Recebida em", formatarDataHora(s.criadoEm))}
          {linha("Agendada para", s.situacao === "ACEITA" && s.agendadaPara && formatarDataHora(s.agendadaPara))}
          {linha("Localização", s.endereco)}
          {linha("Contato", s.contato)}
          {linha("Equipamento", s.equipamento)}
          {linha("Urgência do cliente", !pendente && s.urgenciaCliente)}
          {linha("Prioridade", LABELS_PRIORIDADE[s.prioridade] ?? s.prioridade)}
          {linha("Tipo de OS", s.tipoOs)}
          {linha("Responsável", s.responsavel)}
          {linha("Fotos e anexos", s.fotos > 0 && <Link href={`/ordens/${s.id}`} prefetch={false} className="text-acento hover:underline">{s.fotos}, na OS</Link>)}
          {linha("Conversa", veConversas && s.conversaId && <Link href={`/atendimento?c=${encodeURIComponent(s.conversaId)}`} className="text-acento hover:underline" data-abrir-conversa-os={s.conversaId}>Abrir conversa</Link>)}
        </dl>
      </div>
    </article>
  );
}

export function SolicitacoesClient({ linhas, doLink, total, pendentes, pagina, porPagina, opcoes, veConversas }: {
  linhas: SolicitacaoDaLista[]; doLink: SolicitacaoDaLista | null; total: number; pendentes: number; pagina: number; porPagina: number;
  opcoes: { clientes: OpcaoBusca[]; tiposOs: OpcaoBusca[]; responsaveis: OpcaoBusca[] };
  veConversas: boolean;
}) {
  const router = useRouter();
  const { pode } = usePermissoes();
  const sp = useSearchParams();
  const get = (k: string) => sp.get(k) ?? "";
  const [pendente, startTransition] = useTransition();
  const naUrl = get("id");
  // Abrir é na hora (os dados já vieram com a lista); o endereço acompanha, para o link e o recarregar
  const [abertaId, setAbertaId] = useState(naUrl);
  useEffect(() => { setAbertaId(naUrl); }, [naUrl]);
  // ?aceitar=1 (endereço antigo da conversa do WhatsApp, 24/12): chega com o aceite aberto
  const [aceitando, setAceitando] = useState(() => get("aceitar") === "1");
  const [opcao, setOpcao] = useState<OpcaoDoChamado | null>(null);
  const aberta = linhas.find((s) => s.id === abertaId) ?? (doLink?.id === abertaId ? doLink : null);

  function setParams(updates: Record<string, string | null>) {
    const novo = new URLSearchParams(sp.toString());
    for (const [k, v] of Object.entries(updates)) { if (v) novo.set(k, v); else novo.delete(k); }
    // Trocar de aba, filtro ou página fecha a aberta
    novo.delete("aceitar");
    if (!("id" in updates)) novo.delete("id");
    if (!("pagina" in updates) && !("id" in updates)) novo.delete("pagina");
    const q = novo.toString();
    startTransition(() => router.replace(q ? `${ROTA}?${q}` : ROTA, { scroll: false }));
  }
  function abrir(id: string | null) { setAceitando(false); setOpcao(null); setAbertaId(id ?? ""); setParams({ id }); }
  /** Aceita ou recusada: sai das pendentes e a lista é lida de novo */
  function tratada() { abrir(null); router.refresh(); }

  const situacao = lerSituacaoSolicitacao(get("situacao"));
  const filtros: FiltroDef[] = [
    { id: "numero", label: "Identificador", params: ["numero"], etiqueta: () => `Identificador: ${get("numero")}`, render: () => <FiltroTextoUrl param="numero" navegar={setParams} placeholder="O número da solicitação ou parte dele" rotulo="Identificador" /> },
    { id: "clienteId", label: "Cliente", params: ["clienteId"], etiqueta: () => etiquetaDeCadastro("Cliente", get("clienteId"), opcoes.clientes), render: () => <BuscaSelect value={get("clienteId")} onChange={(v) => setParams({ clienteId: v || null })} options={opcoes.clientes} placeholder="Todos" /> },
    { id: "tipoOsId", label: "Tipo de OS", params: ["tipoOsId"], etiqueta: () => etiquetaDeCadastro("Tipo de OS", get("tipoOsId"), opcoes.tiposOs),
      render: () => <FiltroEscolhas opcoes={opcoes.tiposOs} valor={get("tipoOsId")} onChange={(v) => setParams({ tipoOsId: v })} rotulo="Tipo de OS" /> },
    { id: "recebida", label: "Data de abertura", params: ["de", "ate"], etiqueta: () => textoIntervalo("Abertura", get("de"), get("ate"), isoParaBr), render: () => (
      <div className="grid grid-cols-2 gap-2">
        <label className="flex flex-col gap-1 text-xs text-ink-muted">De<InputData value={get("de")} onChange={(v) => setParams({ de: v || null })} aria-label="Aberta de" /></label>
        <label className="flex flex-col gap-1 text-xs text-ink-muted">Até<InputData value={get("ate")} onChange={(v) => setParams({ ate: v || null })} aria-label="Aberta até" /></label>
      </div>
    ) },
    { id: "responsavelId", label: "Responsável", params: ["responsavelId"], etiqueta: () => etiquetaDeCadastro("Responsável", get("responsavelId"), opcoes.responsaveis), render: () => <BuscaSelect value={get("responsavelId")} onChange={(v) => setParams({ responsavelId: v || null })} options={opcoes.responsaveis} placeholder="Todos" /> },
  ];
  const filtrado = PARAMS_FILTROS_SOLICITACOES.some((k) => get(k) !== "");
  const limpar = () => setParams(Object.fromEntries(PARAMS_FILTROS_SOLICITACOES.map((k) => [k, null])));
  const doEndereco = new URLSearchParams(sp.toString());
  for (const k of ["id", "aceitar", "pagina", "por"]) doEndereco.delete(k);

  return (
    <div className="space-y-3" data-pagina-solicitacoes>
      <CabecalhoLista
        titulo="Solicitações" ajuda={<Dica texto={AJUDA} rotulo="Solicitações" lado="direita" />} total={total} carregando={pendente}
        filtros={<BotaoFiltros tela="solicitacoes" filtros={filtros} navegar={setParams} />}
        maisAcoes={<MaisAcoes acoes={[{ id: "exportar", rotulo: "Exportar para o Excel", icone: FileSpreadsheet, href: `/api/solicitacoes/export?${doEndereco}`, download: true, dados: { "data-exportar-solicitacoes": "" } }]} />}
      />
      <div className="flex flex-wrap items-center gap-1 sm:gap-1.5" role="group" aria-label="Situação">
        {ABAS.map((a) => (
          <button key={a} type="button" aria-pressed={situacao === a} onClick={() => setParams({ situacao: a === "PENDENTE" ? null : a })} data-aba-situacao={a}
            className={cn("inline-flex items-center gap-1.5 h-9 px-2.5 sm:px-3 rounded-lg border text-sm", situacao === a ? "bg-acento-claro border-acento/40 text-acento font-semibold" : "bg-white border-surface-border text-ink hover:bg-surface-alt")}>
            {ROTULO_ABA[a]}{a === "PENDENTE" && pendentes > 0 && <span className="tabular-nums" data-pendentes>{pendentes}</span>}
          </button>
        ))}
      </div>
      <FiltrosAplicados filtros={filtros} navegar={setParams} onLimpar={limpar} />

      <div className="card overflow-hidden lg:grid lg:grid-cols-[23rem_minmax(0,1fr)] lg:h-[calc(100dvh-14.5rem)] lg:min-h-[28rem]">
        <section aria-label="Lista de solicitações" className={cn("flex flex-col min-h-0 lg:border-r border-surface-border", aberta && "max-lg:hidden")}>
          <div className={cn("flex-1 min-h-0 overflow-y-auto p-3 bg-surface-alt/40 transition-opacity", pendente && "opacity-60")} aria-busy={pendente}>
            {linhas.length > 0 ? <ul className="space-y-2">{linhas.map((s) => <Cartao key={s.id} s={s} aberta={s.id === abertaId} onAbrir={() => abrir(s.id)} />)}</ul>
              : filtrado ? <SemResultado onLimpar={limpar} />
                : <PrimeiraVez icone={Inbox} frase={VAZIO[situacao]} texto="Os pedidos do portal, do QR Code e do WhatsApp aparecem aqui." />}
          </div>
          {total > 0 && (
            <div className="px-3 py-2 border-t border-surface-border">
              <Paginacao total={total} pagina={pagina} porPagina={porPagina} rotulo={total === 1 ? "solicitação" : "solicitações"} onNavegar={setParams} estilo="field" estreita padrao={TAMANHO_OPERACIONAL} />
            </div>
          )}
        </section>
        <section aria-label="Solicitação aberta" className={cn("min-w-0 min-h-0 flex flex-col", !aberta && "max-lg:hidden")}>
          {!aberta ? <div className="m-auto"><PrimeiraVez icone={Inbox} frase="Nenhuma solicitação selecionada" texto="Os detalhes da solicitação escolhida na lista aparecem aqui." data-nenhuma-selecionada /></div>
            : aceitando && aberta.situacao === "PENDENTE" && pode("ordens", "editar") ? <AceitarNaGaveta id={aberta.id} inicial={opcao} tiposOs={soAtivos(opcoes.tiposOs).map((t) => ({ id: t.value, nome: t.label }))} onVoltar={() => setAceitando(false)} onAceito={tratada} />
              : <Detalhe s={aberta} veConversas={veConversas} onAceitar={(o) => { setOpcao(o); setAceitando(true); }} onTratada={tratada} onVoltar={() => abrir(null)} />}
        </section>
      </div>
    </div>
  );
}
