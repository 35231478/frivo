"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { Ban, CalendarPlus, CheckCircle2, FilePlus2, History, Pencil, RotateCcw, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useEnderecoNaHora } from "@/components/listagem/use-endereco-na-hora";
import { ClienteCombobox } from "@/components/ui/cliente-combobox";
import { Dica } from "@/components/ui/dica";
import { Drawer } from "@/components/ui/drawer";
import { FormField } from "@/components/ui/form-field";
import { InputDataHora, MSG_HORA_INVALIDA } from "@/components/ui/input-data-hora";
import { useHoraPadraoAgenda } from "@/hooks/use-hora-padrao-agenda";
import { Modal } from "@/components/ui/modal";
import { Select } from "@/components/ui/select";
import { StatusPill, type TomStatus } from "@/components/ui/status-pill";
import { Tabs } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";
import { toast } from "@/components/ui/avisos";
import { SeletorExecucao, VALOR_EXECUCAO_VAZIO, corpoExecucao, temExecutor, useOpcoesExecucao, type ValorExecucao } from "@/components/os/seletor-execucao";
import { MSG_SEM_EXECUTOR_TELA } from "@/lib/atividade-equipe";
import { cn } from "@/lib/utils";
import { BotaoNovo, CabecalhoLista } from "@/components/listagem/cabecalho-lista";
import { BotaoFiltros, FiltrosAplicados } from "@/components/listagem/filtros-lista";
import { FiltroCanceladosUrl, type FiltroDef } from "@/components/listagem/barra-filtros";
import { CampoBusca } from "@/components/listagem/listagem-ui";
import { TabelaPro, type ColunaPro, type LinhaPro } from "@/components/listagem/tabela-pro";
import {
  ABAS_OCORRENCIAS, ETAPAS, ROTULO_ETAPA, abaDoTipo, ROTULO_EVENTO, ROTULO_TIPO, agruparPorLocal, etapaAberta, podeAgendarCorretiva, podeGerarOrcamento,
  rotuloOrigem, tituloDaOcorrencia, type EtapaOcorrencia, type EventoOcorrencia, type TipoOcorrencia,
} from "@/lib/ocorrencias/regras";
import type { LinhaPainel } from "@/lib/ocorrencias/servidor";
import { useAosPoucos } from "@/components/listagem/mostrar-mais";
import { PrimeiraVez, SemResultado, ErroAoCarregar } from "@/components/ui/sem-dado";
import { LinkSePode } from "@/components/ui/link-se-pode";
import { etiquetaDeOpcao } from "@/lib/listagem/etiqueta-filtro";

const JSON_HEADERS = { "Content-Type": "application/json" };
/** O link com cara do botão secundário pequeno */
const LINK_BOTAO = "btn-secondary px-3 py-1.5 text-xs inline-flex items-center gap-1.5";

const TOM_TIPO: Record<TipoOcorrencia, TomStatus> = { PARADO: "atrasado", ATENCAO: "atencao", RECLAMACAO: "acento", IMPEDIMENTO: "previsto" };
const TOM_ETAPA: Record<EtapaOcorrencia, TomStatus> = {
  A_ORCAR: "atencao", ORCAMENTO_ENVIADO: "previsto", APROVADO: "acento", RECUSADO: "atrasado", CORRETIVA: "acento", CONFIRMAR: "atencao", RESOLVIDA: "ok", DISPENSADA: "previsto",
};

const dias = (n: number) => (n === 0 ? "hoje" : `${n} ${n === 1 ? "dia" : "dias"}`);
const dataHora = (iso: string) => new Date(iso).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit", timeZone: "America/Sao_Paulo" });
const tituloDa = (l: LinhaPainel) => tituloDaOcorrencia(l);

export interface PropsPainel {
  /** Os tipos que a pessoa trata (as abas sem nenhum deles não aparecem) */
  tipos: TipoOcorrencia[];
  abaInicial: string;
  idInicial: string | null;
  aviso: string | null;
  podeOrcar: boolean;
  podeCriarOs: boolean;
  /** O cliente da reclamação que se veio registrar (ficha do cliente › Novo ▾): o registro já abre com ele */
  registrarDe?: string | null;
}

/**
 * A34 — o painel OCORRÊNCIAS (Operacional): as abas por tipo (só as que a pessoa trata), os filtros, a lista com dias
 * em aberto e a etapa, as ações em lote (gerar orçamento juntando o mesmo local, agendar corretiva, dispensar) e a
 * gaveta com o histórico, as fotos do problema e as ações de cada uma.
 */
const AJUDA = "Abre sozinha quando o técnico deixa o equipamento em Atenção ou Parado, ou não consegue concluir. Quem trata cada tipo fica em Configurações › Pendências técnicas.";

export function PainelOcorrencias({ tipos, abaInicial, idInicial, aviso, podeOrcar, podeCriarOs, registrarDe = null }: PropsPainel) {
  const router = useRouter();
  const caminho = usePathname();
  const { sp, mudar } = useEnderecoNaHora(caminho);
  const abas = ABAS_OCORRENCIAS.filter((a) => a.tipos.some((t) => tipos.includes(t)));
  const [aba, setAba] = useState(abas.some((a) => a.id === abaInicial) ? abaInicial : abas[0]?.id ?? "equipamentos");
  // Situação, etapa e "só as minhas" ficam na URL (?situacao=encerradas, ?etapa=, ?minhas=1): viram etiquetas no alto da lista
  const situacao: "abertas" | "encerradas" = sp.get("situacao") === "encerradas" ? "encerradas" : "abertas";
  const etapa = sp.get("etapa") ?? "";
  const minhas = sp.get("minhas") === "1";
  const [busca, setBusca] = useState("");
  const [linhas, setLinhas] = useState<LinhaPainel[] | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [marcadas, setMarcadas] = useState<Set<string>>(new Set());
  const [aberta, setAberta] = useState<string | null>(idInicial);
  const [modal, setModal] = useState<null | "dispensar" | "corretiva" | "orcamento" | "registrar" | "editar">(registrarDe ? "registrar" : null);

  // Só a resposta do último pedido vale: trocar de aba logo depois de registrar dispara dois pedidos, e o da aba
  // antiga não pode chegar por último e cobrir a lista certa.
  const ultimoPedido = useRef(0);
  const carregar = useCallback(async () => {
    const pedido = ++ultimoPedido.current;
    setErro(null);
    const qs = new URLSearchParams({ aba, situacao, ...(etapa ? { etapa } : {}), ...(busca.trim() ? { busca: busca.trim() } : {}), ...(minhas ? { minhas: "1" } : {}) });
    try {
      const r = await fetch(`/api/ocorrencias?${qs}`);
      const j = await r.json().catch(() => ({}));
      if (pedido !== ultimoPedido.current) return;
      if (!r.ok) { setErro(j.erro ?? "Não foi possível carregar as pendências. Tente de novo."); setLinhas([]); return; }
      setLinhas(j.linhas);
    } catch { if (pedido === ultimoPedido.current) { setErro("Sem conexão. Tente de novo."); setLinhas([]); } }
  }, [aba, situacao, etapa, busca, minhas]);

  useEffect(() => {
    const t = setTimeout(carregar, busca ? 300 : 0);
    return () => clearTimeout(t);
  }, [carregar, busca]);
  useEffect(() => { setMarcadas(new Set()); }, [aba, situacao, etapa, busca, minhas]);

  // O endereço perde o pedido de registro: atualizar a página não abre o formulário de novo
  useEffect(() => { if (registrarDe) window.history.replaceState(null, "", caminho); }, [registrarDe, caminho]);

  const lista = linhas ?? [];
  const escolhidas = lista.filter((l) => marcadas.has(l.id));
  const alternar = (id: string) => setMarcadas((s) => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  const { visiveis, rodape } = useAosPoucos(lista, [aba, situacao, etapa, busca, minhas].join("|"));
  // "Escolher todas" vale para as que estão na tela
  const todas = visiveis.length > 0 && visiveis.every((l) => marcadas.has(l.id));
  // As colunas da lista (componente único: esconder, arrastar, largura e "Restaurar padrão", salvo por usuário)
  const COLUNAS_OCORRENCIAS: ColunaPro[] = [
    { id: "escolher", titulo: "Escolher", fixa: true, largura: 40,
      cabecalho: <input type="checkbox" aria-label="Escolher todas" checked={todas} onChange={() => setMarcadas(todas ? new Set() : new Set(visiveis.map((l) => l.id)))} /> },
    { id: "pendencia", titulo: "Pendência", obrigatoria: true, minimo: 220 },
    { id: "cliente", titulo: "Cliente", largura: 200 },
    { id: "etapa", titulo: "Etapa", largura: 150 },
    { id: "aberta", titulo: "Em aberto", alinhar: "direita", largura: 110 },
    { id: "com", titulo: "Com", largura: 160 },
  ];
  const paraOrcar = escolhidas.filter((l) => podeGerarOrcamento(l.etapa, l.orcamento));
  const paraCorretiva = escolhidas.filter((l) => podeAgendarCorretiva(l.etapa));
  const linhaAberta = lista.find((l) => l.id === aberta) ?? null;

  function gerarOrcamento() {
    const grupos = agruparPorLocal(paraOrcar);
    if (grupos.length === 1) { router.push(`/orcamentos/novo?ocorrencias=${grupos[0].map((l) => l.id).join(",")}`); return; }
    setModal("orcamento");
  }

  async function aoMudar(msg?: string) {
    if (msg) toast(msg);
    setModal(null);
    setMarcadas(new Set());
    await carregar();
    router.refresh();
  }

  const etapasDaSituacao = ETAPAS.filter((e) => (situacao === "abertas" ? etapaAberta(e) : !etapaAberta(e)));

  const navegar = (m: Record<string, string | null>) => mudar(m, { manterPagina: true });
  const filtros: FiltroDef[] = [
    {
      id: "situacao", label: "Situação", params: ["situacao"], etiqueta: () => "Situação: Encerradas",
      render: () => (
        <Select aria-label="Situação" value={situacao} onChange={(e) => navegar({ situacao: e.target.value === "encerradas" ? "encerradas" : null, etapa: null })} data-filtro-situacao>
          <option value="abertas">Abertas</option>
          <option value="encerradas">Encerradas</option>
        </Select>
      ),
    },
    {
      id: "etapa", label: "Etapa", params: ["etapa"], etiqueta: () => etiquetaDeOpcao("Etapa", etapa, ROTULO_ETAPA),
      render: () => (
        <Select aria-label="Etapa" value={etapa} onChange={(e) => navegar({ etapa: e.target.value || null })} data-filtro-etapa>
          <option value="">Todas as etapas</option>
          {etapasDaSituacao.map((e) => <option key={e} value={e}>{ROTULO_ETAPA[e]}</option>)}
        </Select>
      ),
    },
    { id: "minhas", label: "Só as minhas", params: ["minhas"], etiqueta: () => "Só as minhas", render: () => <FiltroCanceladosUrl navegar={navegar} param="minhas" rotulo="Só as minhas" /> },
  ];

  return (
    <div className="space-y-3" data-painel-ocorrencias>
      <CabecalhoLista
        titulo="Pendências técnicas" total={linhas ? lista.length : undefined} ajuda={<Dica texto={AJUDA} rotulo="Pendências técnicas" lado="direita" />}
        busca={<CampoBusca valor={busca} onChange={setBusca} placeholder="Pesquisar pendências" rotulo="Cliente, equipamento ou descrição" atalho={false} />}
        filtros={<BotaoFiltros tela="ocorrencias" filtros={filtros} navegar={navegar} />}
        novo={<BotaoNovo rotulo="Registrar pendência" onClick={() => setModal("registrar")} dados={{ "data-registrar-ocorrencia": "" }} />}
      />
      <FiltrosAplicados filtros={filtros} navegar={navegar} />
      {aviso && <p role="alert" className="text-sm font-medium text-atrasado" data-aviso-ocorrencias>{aviso}</p>}
      <Tabs tabs={abas.map((a) => ({ id: a.id, label: a.rotulo }))} active={aba} onChange={setAba}>
        {() => (
          <div className="space-y-4 pt-4">
            {escolhidas.length > 0 && (
              <div className="flex flex-wrap items-center gap-2 rounded-lg border border-acento/40 bg-acento-claro/40 px-3 py-2" data-barra-lote>
                <span className="text-sm font-semibold text-ink mr-auto">{escolhidas.length} {escolhidas.length === 1 ? "escolhida" : "escolhidas"}</span>
                {podeOrcar && <Button type="button" size="sm" variant="secondary" disabled={!paraOrcar.length} onClick={gerarOrcamento} data-lote-orcamento><FilePlus2 className="w-4 h-4" /> Gerar orçamento</Button>}
                {podeCriarOs && <Button type="button" size="sm" variant="secondary" disabled={!paraCorretiva.length} onClick={() => setModal("corretiva")} data-lote-corretiva><CalendarPlus className="w-4 h-4" /> Agendar corretiva</Button>}
                {situacao === "abertas" && <Button type="button" size="sm" variant="secondary" onClick={() => setModal("dispensar")} data-lote-dispensar><Ban className="w-4 h-4" /> Dispensar</Button>}
                <Button type="button" size="sm" variant="ghost" onClick={() => setMarcadas(new Set())} aria-label="Limpar a escolha"><X className="w-4 h-4" /></Button>
              </div>
            )}

            {erro && <ErroAoCarregar oque="as pendências" motivo={erro} onTentar={() => void carregar()} />}
            {linhas === null ? (
              <p className="text-sm text-ink-muted py-8 text-center">Carregando…</p>
            ) : !lista.length ? (
              erro ? null : etapa || busca.trim() || minhas
                ? <SemResultado busca={busca.trim()} onLimpar={() => { setBusca(""); router.replace(situacao === "encerradas" ? `${caminho}?situacao=encerradas` : caminho, { scroll: false }); }} data-ocorrencias-vazio />
                : <PrimeiraVez icone={CheckCircle2} frase={situacao === "abertas" ? "Nenhuma pendência aberta." : "Nenhuma pendência encerrada."} data-ocorrencias-vazio />
            ) : (
              <>
                <TabelaPro
                  tela="ocorrencias" colunas={COLUNAS_OCORRENCIAS} atributos={{ "data-tabela-ocorrencias": true }}
                  linhas={visiveis.map((l): LinhaPro => ({
                    id: l.id, aoAbrir: () => setAberta(l.id), atributos: { "data-ocorrencia": l.id },
                    classe: marcadas.has(l.id) ? "bg-acento-claro/30" : undefined,
                    celulas: {
                      escolher: <input type="checkbox" aria-label={`Escolher ${tituloDa(l)}`} checked={marcadas.has(l.id)} onChange={() => alternar(l.id)} />,
                      pendencia: (
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <StatusPill tom={TOM_TIPO[l.tipo]} tamanho="sm">{ROTULO_TIPO[l.tipo]}</StatusPill>
                            {l.reincidente && <StatusPill tom="atrasado-solido" tamanho="sm" data-reincidente>Reincidente</StatusPill>}
                          </div>
                          <p className="font-medium text-ink mt-1">{tituloDa(l)}{l.equipamento?.local ? <span className="text-ink-muted font-normal"> · {l.equipamento.local}</span> : null}</p>
                          {l.equipamento && <p className="text-xs text-ink-muted line-clamp-1">{l.descricao}</p>}
                        </div>
                      ),
                      cliente: <><p className="text-ink">{l.cliente ?? "Sem cliente"}</p>{l.unidade && <p className="text-xs text-ink-muted">{l.unidade}</p>}</>,
                      etapa: (
                        <>
                          <StatusPill tom={TOM_ETAPA[l.etapa]} tamanho="sm" data-etapa={l.etapa}>{ROTULO_ETAPA[l.etapa]}</StatusPill>
                          <p className="text-xs text-ink-muted mt-0.5">{l.diasNaEtapa === 0 ? "desde hoje" : `há ${dias(l.diasNaEtapa)}`}</p>
                        </>
                      ),
                      aberta: <span data-dias-aberta={l.diasAberta}>{dias(l.diasAberta)}</span>,
                      com: <span className="text-xs text-ink-muted">{l.responsaveis.join(", ") || "Ninguém"}</span>,
                    },
                  }))}
                  cartoes={
                  <ul className="md:hidden space-y-2" data-cartoes-ocorrencias>
                    {visiveis.map((l) => (
                      <li key={l.id} className={cn("card p-3 flex gap-3", marcadas.has(l.id) && "ring-2 ring-acento")} data-ocorrencia={l.id}>
                        <input type="checkbox" className="mt-1" aria-label={`Escolher ${tituloDa(l)}`} checked={marcadas.has(l.id)} onChange={() => alternar(l.id)} />
                        <button type="button" className="text-left min-w-0 flex-1" onClick={() => setAberta(l.id)}>
                          <div className="flex flex-wrap items-center gap-1.5">
                            <StatusPill tom={TOM_TIPO[l.tipo]} tamanho="sm">{ROTULO_TIPO[l.tipo]}</StatusPill>
                            {l.reincidente && <StatusPill tom="atrasado-solido" tamanho="sm">Reincidente</StatusPill>}
                          </div>
                          <p className="font-medium text-ink mt-1 break-words">{tituloDa(l)}</p>
                          <p className="text-xs text-ink-muted break-words">{[l.cliente, l.unidade].filter(Boolean).join(" · ")}</p>
                          <p className="text-xs text-ink-muted mt-1">{ROTULO_ETAPA[l.etapa]} · {dias(l.diasAberta)} em aberto</p>
                        </button>
                      </li>
                    ))}
                  </ul>
                  }
                />
                {rodape}
              </>
            )}
          </div>
        )}
      </Tabs>

      {linhaAberta && <GavetaOcorrencia linha={linhaAberta} aoFechar={() => setAberta(null)} aoMudar={aoMudar} podeOrcar={podeOrcar} podeCriarOs={podeCriarOs}
        aoCorretiva={() => { setMarcadas(new Set([linhaAberta.id])); setModal("corretiva"); }}
        aoDispensar={() => { setMarcadas(new Set([linhaAberta.id])); setModal("dispensar"); }}
        aoEditar={() => setModal("editar")} />}
      {modal === "editar" && linhaAberta && <ModalEditar linha={linhaAberta} aoFechar={() => setModal(null)} aoMudar={aoMudar} />}
      {modal === "dispensar" && <ModalDispensar ids={escolhidas.map((l) => l.id)} aoFechar={() => setModal(null)} aoMudar={aoMudar} />}
      {modal === "corretiva" && <ModalCorretiva linhas={paraCorretiva.length ? paraCorretiva : escolhidas} aoFechar={() => setModal(null)} aoMudar={aoMudar} />}
      {modal === "orcamento" && <ModalOrcamentoPorLocal linhas={paraOrcar} aoFechar={() => setModal(null)} />}
      {modal === "registrar" && <ModalRegistrar tipos={tipos} clienteInicial={registrarDe} aoFechar={() => setModal(null)} aoMudar={aoMudar}
        aoRegistrar={(t) => { const a = abaDoTipo(t); if (a && abas.some((x) => x.id === a.id)) setAba(a.id); return a?.rotulo ?? null; }} />}
    </div>
  );
}

/* ───────── a gaveta ───────── */

interface Detalhe {
  reincidenteDe: { id: string; resolvidaEm: string | null } | null;
  eventos: { id: string; tipo: string; texto: string; criadoEm: string; quem: string | null; osId: string | null }[];
  fotos: { id: string; legenda: string | null; criadoEm: string }[];
}

function GavetaOcorrencia({ linha: l, aoFechar, aoMudar, aoCorretiva, aoDispensar, aoEditar, podeOrcar, podeCriarOs }: {
  linha: LinhaPainel; aoFechar: () => void; aoMudar: (msg?: string) => Promise<void>; aoCorretiva: () => void; aoDispensar: () => void; aoEditar: () => void; podeOrcar: boolean; podeCriarOs: boolean;
}) {
  const [d, setD] = useState<Detalhe | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [salvando, setSalvando] = useState(false);
  const [resolvendo, setResolvendo] = useState(false);
  const [texto, setTexto] = useState("");
  useEffect(() => {
    let vivo = true;
    setD(null);
    fetch(`/api/ocorrencias/${l.id}`).then((r) => (r.ok ? r.json() : null)).then((j) => { if (vivo) setD(j); }).catch(() => { if (vivo) setD(null); });
    return () => { vivo = false; };
  }, [l.id, l.eventos]);

  async function agir(corpo: object, msg: string) {
    setSalvando(true); setErro(null);
    try {
      const r = await fetch(`/api/ocorrencias/${l.id}`, { method: "PATCH", headers: JSON_HEADERS, body: JSON.stringify(corpo) });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) { setErro(j.erro ?? "Não foi possível salvar. Tente de novo."); return; }
      setResolvendo(false); setTexto("");
      await aoMudar(msg);
    } catch { setErro("Sem conexão. Tente de novo."); } finally { setSalvando(false); }
  }

  return (
    <Drawer aberto onFechar={aoFechar} titulo={tituloDa(l)} largura="w-full sm:max-w-xl">
      <div className="space-y-5 p-1" data-gaveta-ocorrencia={l.id}>
        <div className="flex flex-wrap items-center gap-1.5">
          <StatusPill tom={TOM_TIPO[l.tipo]} tamanho="sm">{ROTULO_TIPO[l.tipo]}</StatusPill>
          <StatusPill tom={TOM_ETAPA[l.etapa]} tamanho="sm">{ROTULO_ETAPA[l.etapa]}</StatusPill>
          {l.reincidente && <StatusPill tom="atrasado-solido" tamanho="sm">Reincidente</StatusPill>}
        </div>
        <dl className="grid grid-cols-2 gap-x-4 gap-y-2 text-sm">
          <dt className="text-ink-muted">Cliente</dt><dd className="text-ink break-words">{[l.cliente, l.unidade].filter(Boolean).join(" · ") || "Sem cliente"}</dd>
          <dt className="text-ink-muted">Origem</dt><dd className="text-ink">{rotuloOrigem(l.origem)}</dd>
          <dt className="text-ink-muted">Aberta</dt><dd className="text-ink">{dataHora(l.criadoEm)} ({dias(l.diasAberta)})</dd>
          <dt className="text-ink-muted">Com</dt><dd className="text-ink">{l.responsaveis.join(", ") || "Ninguém"}</dd>
          {l.os && <><dt className="text-ink-muted">OS de origem</dt><dd><Link href={`/ordens/${l.os.id}`} className="text-primary-600 hover:underline font-mono">{l.os.numero}</Link></dd></>}
          {l.orcamento && <><dt className="text-ink-muted">Orçamento</dt><dd><LinkSePode href={`/orcamentos/${l.orcamento.id}`} className="text-primary-600 hover:underline font-mono">{l.orcamento.codigo}</LinkSePode></dd></>}
          {l.corretiva && <><dt className="text-ink-muted">Corretiva</dt><dd><Link href={`/ordens/${l.corretiva.id}`} className="text-primary-600 hover:underline font-mono">{l.corretiva.numero}</Link></dd></>}
          {l.dispensaMotivo && <><dt className="text-ink-muted">Dispensada</dt><dd className="text-ink break-words">{l.dispensaMotivo}</dd></>}
        </dl>
        <p className="text-sm text-ink whitespace-pre-wrap break-words" data-descricao-ocorrencia>{l.descricao}</p>

        {l.confirmar && (
          <div className="rounded-lg border border-atencao/40 bg-atencao/10 p-3 space-y-2" data-confirmar-resolucao>
            <p className="text-sm font-medium text-ink">Uma visita achou o equipamento em Normal. Resolvida?</p>
            <div className="flex gap-2">
              <Button type="button" size="sm" loading={salvando} onClick={() => agir({ acao: "confirmar", resolvida: true }, "Pendência resolvida.")} data-confirmar-sim><CheckCircle2 className="w-4 h-4" /> Sim, resolvida</Button>
              <Button type="button" size="sm" variant="secondary" disabled={salvando} onClick={() => agir({ acao: "confirmar", resolvida: false }, "Pendência segue aberta.")} data-confirmar-nao>Ainda não</Button>
            </div>
          </div>
        )}

        {l.aberta ? (
          <div className="flex flex-wrap gap-2">
            {podeOrcar && podeGerarOrcamento(l.etapa, l.orcamento) && <Link href={`/orcamentos/novo?ocorrencias=${l.id}`} className={LINK_BOTAO} data-gerar-orcamento><FilePlus2 className="w-4 h-4" /> Gerar orçamento</Link>}
            {podeCriarOs && podeAgendarCorretiva(l.etapa) && <Button type="button" size="sm" variant="secondary" onClick={aoCorretiva} data-agendar-corretiva><CalendarPlus className="w-4 h-4" /> Agendar corretiva</Button>}
            {!resolvendo && <Button type="button" size="sm" variant="secondary" onClick={() => setResolvendo(true)} data-resolver><CheckCircle2 className="w-4 h-4" /> Resolver</Button>}
            {!resolvendo && <Button type="button" size="sm" variant="secondary" onClick={aoEditar} data-editar-ocorrencia><Pencil className="w-4 h-4" /> Editar</Button>}
            {!resolvendo && <Button type="button" size="sm" variant="secondary" onClick={aoDispensar} data-dispensar><Ban className="w-4 h-4" /> Dispensar</Button>}
          </div>
        ) : (
          <Button type="button" size="sm" variant="secondary" loading={salvando} onClick={() => agir({ acao: "reabrir" }, "Pendência reaberta.")} data-reabrir><RotateCcw className="w-4 h-4" /> Reabrir</Button>
        )}
        {resolvendo && (
          <div className="space-y-2" data-resolver-form>
            <FormField label="O que foi feito" required>
              <Textarea value={texto} onChange={(e) => setTexto(e.target.value)} rows={3} maxLength={2000} aria-label="O que foi feito" />
            </FormField>
            <div className="flex justify-end gap-2">
              <Button type="button" size="sm" variant="secondary" onClick={() => setResolvendo(false)} disabled={salvando}>Cancelar</Button>
              <Button type="button" size="sm" loading={salvando} onClick={() => agir({ acao: "resolver", texto }, "Pendência resolvida.")}>Resolver</Button>
            </div>
          </div>
        )}
        {erro && <p role="alert" className="text-sm font-medium text-atrasado">{erro}</p>}

        {d?.fotos.length ? (
          <section className="space-y-2">
            <h3 className="section-title">Fotos do problema</h3>
            <div className="grid grid-cols-3 sm:grid-cols-4 gap-2" data-fotos-ocorrencia>
              {d.fotos.map((f) => (
                <a key={f.id} href={`/api/ocorrencias/${l.id}/fotos/${f.id}`} target="_blank" rel="noreferrer" className="block aspect-square rounded-lg overflow-hidden border border-surface-border bg-surface-alt">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={`/api/ocorrencias/${l.id}/fotos/${f.id}?tam=mini`} alt={f.legenda ?? "Foto do problema"} className="w-full h-full object-cover" loading="lazy" />
                </a>
              ))}
            </div>
          </section>
        ) : null}

        <section className="space-y-2">
          <h3 className="section-title flex items-center gap-1.5"><History className="w-4 h-4" aria-hidden /> Histórico</h3>
          {d?.reincidenteDe && <p className="text-xs text-ink-muted">Volta da pendência resolvida em {d.reincidenteDe.resolvidaEm ? new Date(d.reincidenteDe.resolvidaEm).toLocaleDateString("pt-BR", { timeZone: "UTC" }) : "data sem registro"}.</p>}
          {!d ? <p className="text-sm text-ink-muted">Carregando…</p> : (
            <ol className="space-y-2 border-l-2 border-surface-border pl-3" data-historico-ocorrencia>
              {d.eventos.map((e) => (
                <li key={e.id} className="text-sm" data-evento={e.tipo}>
                  <p className="text-xs text-ink-muted">{dataHora(e.criadoEm)}{e.quem ? ` · ${e.quem}` : ""} · {ROTULO_EVENTO[e.tipo as EventoOcorrencia] ?? e.tipo}</p>
                  <p className="text-ink break-words">{e.texto}</p>
                </li>
              ))}
            </ol>
          )}
        </section>
      </div>
    </Drawer>
  );
}

/* ───────── os modais ───────── */

/** OP M5 (18/12, Edione): corrigir a descrição e o equipamento de uma pendência aberta (o equipamento é do cliente dela) */
function ModalEditar({ linha: l, aoFechar, aoMudar }: { linha: LinhaPainel; aoFechar: () => void; aoMudar: (msg?: string) => Promise<void> }) {
  const [equipamentoId, setEquipamentoId] = useState(l.equipamento?.id ?? "");
  const [equipamentos, setEquipamentos] = useState<EquipamentoOpcao[]>([]);
  const [descricao, setDescricao] = useState(l.descricao);
  const [erros, setErros] = useState<Record<string, string>>({});
  const [erro, setErro] = useState<string | null>(null);
  const [salvando, setSalvando] = useState(false);
  useEffect(() => {
    if (!l.clienteId) return;
    let vivo = true;
    fetch(`/api/equipamentos?clienteId=${encodeURIComponent(l.clienteId)}&resumo=1`).then((r) => (r.ok ? r.json() : [])).then((x) => { if (vivo) setEquipamentos(Array.isArray(x) ? x : []); }).catch(() => {});
    return () => { vivo = false; };
  }, [l.clienteId]);
  async function salvar() {
    setSalvando(true); setErro(null); setErros({});
    try {
      const r = await fetch(`/api/ocorrencias/${l.id}`, { method: "PATCH", headers: JSON_HEADERS, body: JSON.stringify({ acao: "editar", descricao, equipamentoId: equipamentoId || null }) });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) { setErros(j.campos ?? {}); setErro(j.campos ? null : j.erro ?? "Não foi possível salvar. Tente de novo."); return; }
      aoFechar();
      await aoMudar("Pendência salva.");
    } catch { setErro("Sem conexão. Tente de novo."); } finally { setSalvando(false); }
  }
  // o equipamento atual fica na lista mesmo que a busca do cliente ainda não tenha voltado (ou não o traga)
  const opcoes = l.equipamento && !equipamentos.some((e) => e.id === l.equipamento!.id) ? [{ id: l.equipamento.id, rotulo: l.equipamento.nome }] : [];
  return (
    <Modal aberto onFechar={() => { if (!salvando) aoFechar(); }} titulo="Editar pendência">
      <div className="space-y-4" data-modal-editar-ocorrencia>
        <p className="text-sm text-ink-muted">{[ROTULO_TIPO[l.tipo], l.cliente, l.unidade].filter(Boolean).join(" · ")}</p>
        <FormField label="Equipamento" error={erros.equipamentoId}>
          <Select aria-label="Equipamento" value={equipamentoId} onChange={(e) => setEquipamentoId(e.target.value)} disabled={!l.clienteId && !l.equipamento}>
            <option value="">Sem equipamento</option>
            {opcoes.map((o) => <option key={o.id} value={o.id}>{o.rotulo}</option>)}
            {equipamentos.map((e) => <option key={e.id} value={e.id}>{rotuloEquipamentoOpcao(e)}</option>)}
          </Select>
        </FormField>
        <FormField label="O problema" required error={erros.descricao}>
          <Textarea value={descricao} onChange={(e) => setDescricao(e.target.value)} rows={4} maxLength={2000} aria-label="O problema" />
        </FormField>
        {erro && <p role="alert" className="text-sm font-medium text-atrasado">{erro}</p>}
        <div className="flex justify-end gap-2 pt-2 border-t border-surface-border">
          <Button type="button" variant="secondary" onClick={aoFechar} disabled={salvando}>Cancelar</Button>
          <Button type="button" loading={salvando} onClick={salvar} data-confirmar-editar-ocorrencia>Salvar</Button>
        </div>
      </div>
    </Modal>
  );
}

function ModalDispensar({ ids, aoFechar, aoMudar }: { ids: string[]; aoFechar: () => void; aoMudar: (msg?: string) => Promise<void> }) {
  const [motivo, setMotivo] = useState("");
  const [erro, setErro] = useState<string | null>(null);
  const [salvando, setSalvando] = useState(false);
  async function salvar() {
    setSalvando(true); setErro(null);
    try {
      const r = await fetch("/api/ocorrencias/lote", { method: "POST", headers: JSON_HEADERS, body: JSON.stringify({ acao: "dispensar", ids, motivo }) });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) { setErro(j.campos?.motivo ?? j.erro ?? "Não foi possível dispensar. Tente de novo."); return; }
      await aoMudar(`${j.dispensadas} ${j.dispensadas === 1 ? "pendência dispensada" : "pendências dispensadas"}.`);
    } catch { setErro("Sem conexão. Tente de novo."); } finally { setSalvando(false); }
  }
  return (
    <Modal aberto onFechar={() => { if (!salvando) aoFechar(); }} titulo={`Dispensar ${ids.length} ${ids.length === 1 ? "pendência" : "pendências"}`}>
      <div className="space-y-4" data-modal-dispensar>
        <FormField label="Motivo" required dica="Fica no histórico de cada uma.">
          <Textarea value={motivo} onChange={(e) => setMotivo(e.target.value)} rows={3} maxLength={1000} aria-label="Motivo" />
        </FormField>
        {erro && <p role="alert" className="text-sm font-medium text-atrasado">{erro}</p>}
        <div className="flex justify-end gap-2 pt-2 border-t border-surface-border">
          <Button type="button" variant="secondary" onClick={aoFechar} disabled={salvando}>Cancelar</Button>
          <Button type="button" variant="danger" loading={salvando} onClick={salvar} data-confirmar-dispensar>Dispensar</Button>
        </div>
      </div>
    </Modal>
  );
}

function ModalCorretiva({ linhas, aoFechar, aoMudar }: { linhas: LinhaPainel[]; aoFechar: () => void; aoMudar: (msg?: string) => Promise<void> }) {
  const [execucao, setExecucao] = useState<ValorExecucao>(VALOR_EXECUCAO_VAZIO);
  const [agendarPara, setAgendarPara] = useState("");
  const horaPadrao = useHoraPadraoAgenda();
  const [horaRuim, setHoraRuim] = useState<string | null>(null);
  const [faltaExecutor, setFaltaExecutor] = useState(false);
  const [erro, setErro] = useState("");
  const [salvando, setSalvando] = useState(false);
  const opcoes = useOpcoesExecucao(true);
  const locais = useMemo(() => agruparPorLocal(linhas), [linhas]);
  async function salvar() {
    if (!temExecutor(execucao)) { setFaltaExecutor(true); setErro(MSG_SEM_EXECUTOR_TELA); return; }
    if (horaRuim) { setErro(horaRuim); return; }
    setErro(""); setSalvando(true);
    try {
      const r = await fetch("/api/ocorrencias/lote", {
        method: "POST", headers: JSON_HEADERS,
        body: JSON.stringify({ acao: "corretiva", ids: linhas.map((l) => l.id), execucao: { dataAgendada: agendarPara || null, ...corpoExecucao(execucao) } }),
      });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) { setErro(j.erro ?? "Não foi possível agendar. Tente de novo."); if (j.campos?.execucao) setFaltaExecutor(true); return; }
      const ordens = (j.ordens ?? []) as { numero: string }[];
      await aoMudar(`Corretiva agendada: ${ordens.map((o) => o.numero).join(", ")}.`);
    } catch { setErro("Sem conexão. Tente de novo."); } finally { setSalvando(false); }
  }
  return (
    <Modal aberto onFechar={() => { if (!salvando) aoFechar(); }} titulo="Agendar corretiva">
      <div className="space-y-4" data-modal-corretiva>
        <p className="text-sm text-ink-muted flex items-center gap-1">
          {locais.length === 1 ? "Uma OS corretiva" : `${locais.length} OS corretivas (uma por local)`} com {linhas.length} {linhas.length === 1 ? "pendência" : "pendências"}.
          <Dica texto="A OS vai com o cliente, o local, os equipamentos e a descrição de cada pendência. Concluída com o equipamento em Normal, a pendência resolve sozinha." />
        </p>
        <FormField label="Quem executa" required>
          <SeletorExecucao opcoes={opcoes} tipoOsId="" valor={execucao}
            onChange={(v) => { setExecucao(v); if (temExecutor(v)) { setFaltaExecutor(false); setErro(""); } }} erro={faltaExecutor} />
        </FormField>
        <FormField label="Agendar para" dica="Opcional. Data e hora da primeira atividade.">
          <InputDataHora aria-label="Agendar para" value={agendarPara} onChange={setAgendarPara} horaPadrao={horaPadrao}
            onProblema={(p) => { setHoraRuim(p); if (!p) setErro((e) => (e === MSG_HORA_INVALIDA ? "" : e)); }} />
        </FormField>
        {erro && <p role="alert" className="text-sm font-medium text-atrasado">{erro}</p>}
        <div className="flex justify-end gap-2 pt-2 border-t border-surface-border">
          <Button type="button" variant="secondary" onClick={aoFechar} disabled={salvando}>Cancelar</Button>
          <Button type="button" loading={salvando} onClick={salvar} data-confirmar-corretiva><CalendarPlus className="w-4 h-4" /> Agendar</Button>
        </div>
      </div>
    </Modal>
  );
}

/** A seleção tem mais de um local: um orçamento por local (cada um abre o construtor de orçamento) */
function ModalOrcamentoPorLocal({ linhas, aoFechar }: { linhas: LinhaPainel[]; aoFechar: () => void }) {
  const grupos = agruparPorLocal(linhas);
  return (
    <Modal aberto onFechar={aoFechar} titulo="Um orçamento por local">
      <div className="space-y-3" data-modal-orcamento-locais>
        <p className="text-sm text-ink-muted">As escolhidas são de {grupos.length} locais. Abra o orçamento de cada um.</p>
        <ul className="divide-y divide-surface-border">
          {grupos.map((g) => (
            <li key={`${g[0].clienteId}:${g[0].unidadeId}`} className="flex items-center justify-between gap-3 py-2">
              <span className="text-sm text-ink min-w-0 break-words">{[g[0].cliente, g[0].unidade].filter(Boolean).join(" · ")} <span className="text-ink-muted">({g.length})</span></span>
              <LinkSePode semAcesso={null} href={`/orcamentos/novo?ocorrencias=${g.map((l) => l.id).join(",")}`} target="_blank" className={cn(LINK_BOTAO, "shrink-0")}><FilePlus2 className="w-4 h-4" /> Orçamento</LinkSePode>
            </li>
          ))}
        </ul>
        <div className="flex justify-end pt-2 border-t border-surface-border"><Button type="button" variant="secondary" onClick={aoFechar}>Fechar</Button></div>
      </div>
    </Modal>
  );
}

interface EquipamentoOpcao { id: string; nome: string | null; marca: string | null; modelo: string | null; patrimonio: string | null; unidadeId: string; unidade: { nome: string } | null }
const rotuloEquipamentoOpcao = (e: EquipamentoOpcao) => [e.nome || [e.marca, e.modelo].filter(Boolean).join(" ") || "Equipamento", e.patrimonio, e.unidade?.nome].filter(Boolean).join(" · ");

function ModalRegistrar({ tipos, clienteInicial, aoFechar, aoMudar, aoRegistrar }: {
  tipos: TipoOcorrencia[]; clienteInicial?: string | null; aoFechar: () => void; aoMudar: (msg?: string) => Promise<void>;
  /** Leva o painel para a aba do tipo registrado (devolve o nome da aba, para o aviso) */
  aoRegistrar?: (tipo: TipoOcorrencia) => string | null;
}) {
  const [tipo, setTipo] = useState<TipoOcorrencia>(tipos.includes("RECLAMACAO") ? "RECLAMACAO" : tipos[0]);
  const [clienteId, setClienteId] = useState(clienteInicial ?? "");
  const [equipamentoId, setEquipamentoId] = useState("");
  const [equipamentos, setEquipamentos] = useState<EquipamentoOpcao[]>([]);
  const [descricao, setDescricao] = useState("");
  const [erros, setErros] = useState<Record<string, string>>({});
  const [erro, setErro] = useState<string | null>(null);
  const [salvando, setSalvando] = useState(false);
  useEffect(() => {
    setEquipamentoId(""); setEquipamentos([]);
    if (!clienteId) return;
    let vivo = true;
    fetch(`/api/equipamentos?clienteId=${encodeURIComponent(clienteId)}&resumo=1`).then((r) => (r.ok ? r.json() : [])).then((l) => { if (vivo) setEquipamentos(Array.isArray(l) ? l : []); }).catch(() => {});
    return () => { vivo = false; };
  }, [clienteId]);
  async function salvar() {
    setSalvando(true); setErro(null); setErros({});
    try {
      const r = await fetch("/api/ocorrencias", { method: "POST", headers: JSON_HEADERS, body: JSON.stringify({ tipo, clienteId, equipamentoId: equipamentoId || null, descricao }) });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) { setErros(j.campos ?? {}); setErro(j.campos ? null : j.erro ?? "Não foi possível registrar. Tente de novo."); return; }
      // Cobertura do operacional VO-19: a pendência nova aparece na aba do tipo dela (antes a lista ficava na aba
      // em que estava e, com uma reclamação registrada em "Equipamentos parados", mostrava 0).
      const rotulo = aoRegistrar?.(tipo) ?? null;
      await aoMudar(rotulo ? `Pendência registrada em ${rotulo}.` : "Pendência registrada.");
    } catch { setErro("Sem conexão. Tente de novo."); } finally { setSalvando(false); }
  }
  return (
    <Modal aberto onFechar={() => { if (!salvando) aoFechar(); }} titulo="Registrar pendência">
      <div className="space-y-4" data-modal-registrar>
        <FormField label="Tipo" required>
          <Select aria-label="Tipo" value={tipo} onChange={(e) => setTipo(e.target.value as TipoOcorrencia)}>
            {tipos.map((t) => <option key={t} value={t}>{ROTULO_TIPO[t]}</option>)}
          </Select>
        </FormField>
        <FormField label="Cliente" required error={erros.clienteId}>
          <ClienteCombobox soDoTipo value={clienteId} onChange={(id) => setClienteId(id)} error={!!erros.clienteId} />
        </FormField>
        <FormField label="Equipamento">
          <Select aria-label="Equipamento" value={equipamentoId} onChange={(e) => setEquipamentoId(e.target.value)} disabled={!clienteId}>
            <option value="">Sem equipamento</option>
            {equipamentos.map((e) => <option key={e.id} value={e.id}>{rotuloEquipamentoOpcao(e)}</option>)}
          </Select>
        </FormField>
        <FormField label="O problema" required error={erros.descricao}>
          <Textarea value={descricao} onChange={(e) => setDescricao(e.target.value)} rows={4} maxLength={2000} aria-label="O problema" />
        </FormField>
        {erro && <p role="alert" className="text-sm font-medium text-atrasado">{erro}</p>}
        <div className="flex justify-end gap-2 pt-2 border-t border-surface-border">
          <Button type="button" variant="secondary" onClick={aoFechar} disabled={salvando}>Cancelar</Button>
          <Button type="button" loading={salvando} onClick={salvar} data-confirmar-registrar>Registrar</Button>
        </div>
      </div>
    </Modal>
  );
}
