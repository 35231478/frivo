"use client";

import { useState, type ReactNode } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { AlertTriangle, Calculator, ChevronDown, FileBadge, FileUp, KeyRound, Loader2, Power, RefreshCw } from "lucide-react";
import type { FiltroDef } from "@/components/listagem/barra-filtros";
import { CabecalhoLista, MaisAcoes, type AcaoLista } from "@/components/listagem/cabecalho-lista";
import { BarraDaLista, FiltrosAplicados } from "@/components/listagem/filtros-lista";
import { MaisFiltros } from "@/components/listagem/mais-filtros";
import { BuscaSimplesUrl, ConteudoUrl, FiltroSelectUrl, TabelaProUrl, useListaUrl } from "@/components/listagem/lista-url";
import { BarraPeriodo } from "@/components/listagem/periodo-cards";
import type { ColunaPro } from "@/components/listagem/tabela-pro";
import { ImportarNota } from "@/components/compras/importar-nota";
import { Drawer } from "@/components/ui/drawer";
import { ItemMenu, MenuAcoes } from "@/components/ui/menu-acoes";
import { StatusPill } from "@/components/ui/status-pill";
import { toast } from "@/components/ui/avisos";
import { cn, formatarCpfCnpj, formatarData, formatarDataHora, formatarMoeda } from "@/lib/utils";
import { PLANILHA } from "@/lib/planilha";
import { hrefSecaoConfig } from "@/lib/navegacao/configuracoes";
import type { PeriodoTela } from "@/lib/periodo";
import { LABEL_SITUACAO_RECEBIDA, serieNumero, SITUACOES_RECEBIDA, TOM_SITUACAO_RECEBIDA, type TipoNotaRecebida } from "@/lib/notas-recebidas/regras";
import { LABEL_MANIFESTACAO } from "@/lib/notas-recebidas/nfe";
import { AbasSituacao } from "@/components/listagem/abas-situacao";
import type { DadosRecebidas, NotaRecebidaLinha } from "@/lib/notas-recebidas/servidor";
import { AcoesRecebida, ReprocessarChaves } from "@/components/fiscal/recebidas-acoes";

const SITUACOES = SITUACOES_RECEBIDA.map((s) => ({ value: s, label: LABEL_SITUACAO_RECEBIDA[s] }));
const TOM_PILL = { atencao: "atencao", ok: "ok", info: "acento" } as const;

/**
 * O ALTO DE NOTAS RECEBIDAS (o cabeçalho padrão das listas): título com o ⓘ, total, busca e Filtros (Situação); à
 * direita "Atualizar lista", que busca agora no PlugNotas (só com a busca ligada), e "Importar nota" pelo arquivo XML (a
 * mesma gaveta de Notas de compra) ou pela chave (quem cuida do fiscal; pede a busca das NF-e ligada). Em Mais ações, o
 * "Enviar ao contador" (o pacote do mês já leva as notas recebidas).
 */
export function TopoRecebidas({ total, ajuda, podeAtualizar, podeReprocessar = false, podeChave = false, podeXml = false, podeContador = false }: {
  total: number; ajuda?: ReactNode; podeAtualizar: boolean; podeReprocessar?: boolean;
  /** Mostra o "Pela chave" (sem a busca das NF-e, desabilitado com o porquê) e o "Pelo arquivo XML" */
  podeChave?: boolean; podeXml?: boolean;
  /** Configurações › Gerenciar: quem envia o pacote do mês ao contador */
  podeContador?: boolean;
}) {
  const { navegar, pendente } = useListaUrl();
  const sp = useSearchParams();
  const router = useRouter();
  const [atualizando, setAtualizando] = useState(false);
  const [reprocessando, setReprocessando] = useState(false);
  const [importando, setImportando] = useState(false);
  const filtros: FiltroDef[] = [{
    id: "situacao", label: "Situação", params: ["situacao"],
    etiqueta: () => `Situação: ${SITUACOES.find((o) => o.value === sp.get("situacao"))?.label ?? ""}`,
    render: () => <FiltroSelectUrl param="situacao" vazio="Todas as situações" rotulo="Situação" className="w-full" opcoes={SITUACOES} />,
  }];

  const acoes: AcaoLista[] = [
    ...(podeContador ? [{ id: "contador", rotulo: "Enviar ao contador", icone: Calculator, href: hrefSecaoConfig("contador"), dados: { "data-enviar-contador": "" } }] : []),
  ];

  async function atualizar() {
    setAtualizando(true);
    try {
      const r = await fetch("/api/fiscal/recebidas/atualizar", { method: "POST" });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) { toast(d.erro ?? "Não foi possível buscar as notas agora. Tente de novo.", "erro"); router.refresh(); return; }
      toast(d.motivo === "cedo" ? "A lista acabou de ser atualizada." : mensagemDaBusca(d.novas ?? 0, !!d.incompleta, d.importadas ?? 0));
      router.refresh();
    } catch {
      toast("Sem conexão. Tente de novo.", "erro");
    } finally {
      setAtualizando(false);
    }
  }

  return (
    <>
      <CabecalhoLista
        titulo="Notas recebidas" ajuda={ajuda} total={total} carregando={pendente}
        busca={<BuscaSimplesUrl placeholder="Pesquisar notas" rotulo="Pesquisar fornecedor, CNPJ ou número" />}
        maisFiltros={<MaisFiltros filtros={filtros} navegar={navegar} />}
        maisAcoes={podeXml || podeChave || acoes.length ? (
          <>
            {(podeXml || podeChave) && <MenuAcoes rotulo="Importar nota" largura="min-w-52" dadosGatilho={{ "data-importar-nota": "" }}
              classeGatilho="inline-flex items-center gap-1.5 h-9 px-3 rounded-lg text-sm font-semibold border bg-white border-surface-border text-ink hover:bg-surface-alt"
              gatilho={<><FileUp className="w-4 h-4" aria-hidden /><span className="hidden sm:inline">Importar nota</span><ChevronDown className="w-4 h-4" aria-hidden /></>}>
              {(fechar) => (
                <>
                  {podeXml && <ItemMenu id="importar-xml" icone={FileUp} onClick={() => { fechar(); setImportando(true); }}>Pelo arquivo XML</ItemMenu>}
                  {podeChave && <ItemMenu id="importar-chave" icone={KeyRound} onClick={() => { fechar(); setReprocessando(true); }}
                    desabilitado={!podeReprocessar} motivo={podeReprocessar ? null : "Ligue a busca das notas recebidas para importar pela chave."} dados={{ "data-reprocessar-chave": "" }}>Pela chave</ItemMenu>}
                </>
              )}
            </MenuAcoes>}
            {acoes.length > 0 && <MaisAcoes acoes={acoes} />}
          </>
        ) : null}
        novo={podeAtualizar ? (
          <button type="button" onClick={atualizar} disabled={atualizando} className="btn-primary shrink-0 h-9 py-0" data-atualizar-recebidas>
            {atualizando ? <Loader2 className="w-4 h-4 animate-spin" aria-hidden /> : <RefreshCw className="w-4 h-4" aria-hidden />}
            <span className="hidden sm:inline">Atualizar lista</span><span className="sm:hidden">Atualizar</span>
          </button>
        ) : null}
      />
      <FiltrosAplicados unicoAVista filtros={filtros} navegar={navegar} />
      <div className="contents">
      {podeXml && (
        <Drawer aberto={importando} onFechar={() => setImportando(false)} titulo="Importar NF de compra">
          <ImportarNota />
        </Drawer>
      )}
      {reprocessando && <ReprocessarChaves onFechar={() => setReprocessando(false)} />}
      </div>
    </>
  );
}

export function mensagemDaBusca(novas: number, incompleta: boolean, importadas = 0) {
  const base = novas === 0 ? "Nenhuma nota nova." : novas === 1 ? "1 nota nova." : `${novas} notas novas.`;
  const contas = importadas === 0 ? "" : importadas === 1 ? " 1 conta a pagar gerada." : ` ${importadas} contas a pagar geradas.`;
  return `${base}${contas}${incompleta ? " As demais entram na próxima atualização." : ""}`;
}

/**
 * A faixa da busca: o aviso do certificado (vencido, recusado, vencendo), a busca ainda desligada (com o botão para
 * ligar) e o último erro do PlugNotas. A lista das notas que já entraram continua aparecendo embaixo.
 */
export function PainelBusca({ busca, podeAtivar }: { busca: DadosRecebidas["busca"]; podeAtivar: boolean }) {
  const router = useRouter();
  const [ligando, setLigando] = useState(false);
  const aviso = busca.aviso;

  async function ligar() {
    setLigando(true);
    try {
      const r = await fetch("/api/fiscal/recebidas/ativar", { method: "POST" });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) { toast(d.erro ?? "Não foi possível ligar a busca. Tente de novo.", "erro"); return; }
      toast(d.ok ? `Busca ligada. ${mensagemDaBusca(d.novas ?? 0, !!d.incompleta, d.importadas ?? 0)}` : `Busca ligada. ${d.erro ?? ""}`.trim(), d.ok ? "sucesso" : "info");
      router.refresh();
    } catch {
      toast("Sem conexão. Tente de novo.", "erro");
    } finally {
      setLigando(false);
    }
  }

  const linkDadosFiscais = podeAtivar
    ? <Link href="/financeiro/fiscal" className="btn-secondary h-9 py-0 shrink-0" data-ir-dados-fiscais><FileBadge className="w-4 h-4" aria-hidden />Abrir Dados fiscais</Link>
    : <p className="text-xs text-ink-muted">Peça a quem cuida dos dados fiscais da empresa.</p>;
  const outroErro = busca.erro && aviso?.tipo !== "recusado" && aviso?.tipo !== "vencido" ? busca.erro : null;

  return (
    <div className="space-y-2" data-painel-busca>
      {aviso && (
        <div role={aviso.bloqueia ? "alert" : "status"} data-aviso-certificado={aviso.tipo}
          className={cn("card px-4 py-3 flex flex-col sm:flex-row sm:items-center gap-3 border", aviso.bloqueia ? "border-atrasado/30 bg-atrasado-claro" : "border-atencao/30 bg-atencao-claro")}>
          <AlertTriangle className={cn("w-5 h-5 shrink-0", aviso.bloqueia ? "text-atrasado-texto" : "text-atencao-texto")} aria-hidden />
          <div className="min-w-0 flex-1">
            <p className={cn("text-sm font-semibold", aviso.bloqueia ? "text-atrasado-texto" : "text-atencao-texto")}>{aviso.titulo}</p>
            <p className="text-sm text-ink">{aviso.passo}</p>
          </div>
          {linkDadosFiscais}
        </div>
      )}

      {!busca.ativa && (
        <div className="card px-4 py-3 flex flex-col sm:flex-row sm:items-center gap-3" data-busca-desligada>
          <div className="min-w-0 flex-1">
            <p className="text-sm font-semibold text-ink">Busca automática desligada</p>
            <p className="text-sm text-ink-muted">
              {busca.temEmitente
                ? "Ligada, as NFS-e e as NF-e emitidas contra a empresa chegam todo dia, sem importar XML."
                : "Cadastre a empresa como emitente em Dados fiscais para ligar a busca."}
            </p>
          </div>
          {podeAtivar && busca.temEmitente && !aviso?.bloqueia && (
            <button type="button" onClick={ligar} disabled={ligando} className="btn-primary h-9 py-0 shrink-0" data-ligar-busca>
              {ligando ? <Loader2 className="w-4 h-4 animate-spin" aria-hidden /> : <Power className="w-4 h-4" aria-hidden />}Ligar busca
            </button>
          )}
          {!busca.temEmitente && linkDadosFiscais}
        </div>
      )}

      {busca.ativa && outroErro && (
        <p role="alert" className="text-sm text-atrasado-texto flex gap-1.5" data-erro-busca>
          <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden />A última busca não deu certo: {outroErro}
        </p>
      )}
      {busca.ativa && (
        <p className="text-xs text-ink-muted" data-ultima-busca>
          {busca.buscaEm ? `Última busca em ${formatarDataHora(busca.buscaEm)}. A próxima roda sozinha amanhã cedo.` : "A primeira busca pode levar até 24 horas para trazer as notas."}
        </p>
      )}
    </div>
  );
}

/** As colunas pedidas (as do Conta Azul): Emissão, Fornecedor, Série-número, Valor e Situação; CNPJ e serviço opcionais */
export const COLUNAS_RECEBIDAS: ColunaPro[] = [
  { id: "emissao", titulo: "Emissão", largura: 104 },
  { id: "fornecedor", titulo: "Fornecedor", minimo: 200, obrigatoria: true, classe: "truncate" },
  { id: "cnpj", titulo: "CNPJ do fornecedor", largura: 156, oculta: true },
  { id: "numero", titulo: "Série-número", largura: 130 },
  { id: "servico", titulo: "Serviço", minimo: 160, oculta: true, classe: "truncate" },
  { id: "valor", titulo: "Valor (R$)", alinhar: "direita", largura: 120, obrigatoria: true },
  { id: "situacao", titulo: "Situação", largura: 200, obrigatoria: true },
  { id: "acoes", titulo: "Ações", fixa: true, largura: 56, semTitulo: true, alinhar: "direita", classe: "py-0.5" },
];

/**
 * A situação (as do Conta Azul) e, embaixo, o que ajuda a decidir: a conta a pagar ligada (com o link) ou, na nota
 * "A informar", a conta que parece ser a mesma (mesmo fornecedor e valor).
 */
function Situacao({ n }: { n: NotaRecebidaLinha }) {
  return (
    <span className="inline-flex flex-col items-start gap-0.5">
      <span className="inline-flex flex-wrap items-center gap-1">
        <StatusPill tom={TOM_PILL[TOM_SITUACAO_RECEBIDA[n.situacao]]} tamanho="sm" data-situacao={n.situacao}>{n.situacaoLabel}</StatusPill>
        {n.cancelada && <StatusPill tom="atrasado" tamanho="sm" data-cancelada>Cancelada</StatusPill>}
      </span>
      {n.conta ? (
        <Link prefetch={false} href={`/financeiro/contas-pagar/${n.conta.id}`} className="text-[11px] text-acento hover:underline whitespace-nowrap" data-conta-ligada={n.conta.numero}>
          {n.conta.numero}{n.conta.cancelada ? " (cancelada)" : ""}
        </Link>
      ) : n.compra ? (
        <Link href={`/estoque/notas/${n.compra.id}`} className="text-[11px] text-acento hover:underline whitespace-nowrap" data-compra-ligada={n.compra.situacao}>
          Nota de compra · {n.compra.situacao.toLowerCase()}
        </Link>
      ) : n.parecidas[0] ? (
        <span className="text-[11px] text-atencao-texto whitespace-nowrap" data-parecida-com={n.parecidas[0].numero}>Parece com {n.parecidas[0].numero}</span>
      ) : null}
      {n.manifestacao && <Manifestacao n={n} />}
    </span>
  );
}

/** NF-e: a manifestação (a ciência é do PlugNotas; a conclusiva, da empresa) e o XML completo que ainda não chegou */
function Manifestacao({ n }: { n: NotaRecebidaLinha }) {
  const m = n.manifestacao!;
  const nome = m.atual ? LABEL_MANIFESTACAO[m.atual] : "Sem manifestação";
  const sufixo = m.situacao === "PROCESSANDO" && m.atual !== "CIENCIA" ? " · enviada" : m.situacao === "REJEITADA" ? " · recusada pela SEFAZ" : "";
  return (
    <>
      <span className={cn("text-[11px] whitespace-nowrap", m.situacao === "REJEITADA" ? "text-atrasado-texto" : "text-ink-muted")}
        title={m.resposta ?? undefined} data-manifestacao={m.atual ?? "NENHUMA"} data-manifestacao-situacao={m.situacao ?? ""}>
        {nome}{sufixo}
      </span>
      {!n.temXml && !n.cancelada && <span className="text-[11px] text-ink-subtle whitespace-nowrap" data-so-resumo>XML completo a caminho</span>}
    </>
  );
}

/** O valor da nota e, quando há retenção, o que a conta paga (o líquido) */
function Valor({ n, celula }: { n: NotaRecebidaLinha; celula?: boolean }) {
  return (
    <span className={cn("inline-flex flex-col", celula ? "items-end" : "items-start")}>
      <span className={cn(celula ? PLANILHA.numero : "text-sm tabular-nums", "font-semibold text-ink")} data-valor>
        {celula ? formatarMoeda(n.valor).replace("R$", "").trim() : formatarMoeda(n.valor)}
      </span>
      {n.valorLiquido != null && <span className="text-[11px] text-ink-subtle whitespace-nowrap tabular-nums" data-valor-liquido>líquido {formatarMoeda(n.valorLiquido)}</span>}
    </span>
  );
}

const ABAS_TIPO = [{ id: "NFSE", label: "NFS-e" }, { id: "NFE", label: "NF-e" }] as const;

export function RecebidasLista({ notas, periodo, vazio, paginacao, podeLancar, podeManifestar = false, podeGerarCompra = false, tipo = "NFSE", porTipo }: {
  notas: NotaRecebidaLinha[]; periodo: PeriodoTela; vazio: ReactNode; paginacao: ReactNode;
  /** Gerar, Vincular e Desfazer vínculo: Financeiro › fluxo de caixa, fora do perfil somente leitura */
  podeLancar: boolean;
  /** A manifestação da NF-e: Financeiro › Fiscal, fora do perfil somente leitura */
  podeManifestar?: boolean;
  /** PR4: a NF-e vira nota de compra (Estoque › gerenciar e o módulo Estoque, fora do perfil somente leitura) */
  podeGerarCompra?: boolean;
  /** A aba (NFS-e ou NF-e) e o número de cada uma */
  tipo?: TipoNotaRecebida;
  porTipo?: Record<TipoNotaRecebida, number>;
}) {
  const { navegar } = useListaUrl();
  const periodoUi = (
    <div className="flex flex-wrap items-end gap-3">
      <AbasSituacao abas={ABAS_TIPO} valor={tipo} contagem={porTipo} rotulo="Tipo de nota" className="sm:self-end"
        onChange={(t) => navegar({ tipo: t === "NFE" ? "nfe" : null, situacao: null })} />
      <BarraPeriodo rotulo="Emissão" periodo={periodo} navegar={navegar} permitirTodos dica="Pela data de emissão da nota." />
    </div>
  );
  return (
    <div className="card overflow-hidden">
      <ConteudoUrl>
        {notas.length === 0 ? <><BarraDaLista esquerda={periodoUi} />{vazio}</> : (<>
          <BarraDaLista esquerda={periodoUi} className="md:hidden" />
          <TabelaProUrl
            tela="notas-recebidas" barra={periodoUi}
            atributos={{ "data-tabela-recebidas": true }}
            cartoes={
              <ul className="divide-y divide-surface-border" data-cartoes>
                {notas.map((n) => (
                  <li key={n.id} data-recebida={n.id} className="px-4 py-3 flex items-start gap-2">
                    <div className="min-w-0 flex-1 space-y-1">
                      <p className="font-semibold text-ink truncate">{n.emitenteNome}</p>
                      <p className="text-xs text-ink-muted">{formatarData(n.dataEmissao)} · {serieNumero(n.serie, n.numero)}</p>
                      <div className="flex flex-wrap items-start gap-2">
                        <Valor n={n} />
                        <Situacao n={n} />
                      </div>
                    </div>
                    <AcoesRecebida n={n} podeLancar={podeLancar} podeManifestar={podeManifestar} podeGerarCompra={podeGerarCompra} />
                  </li>
                ))}
              </ul>
            }
            colunas={COLUNAS_RECEBIDAS}
            linhas={notas.map((n) => ({
              id: n.id,
              atributos: { "data-recebida": n.id, "data-situacao-linha": n.situacao },
              titulos: { fornecedor: n.emitenteNome, servico: n.descricao ?? undefined },
              celulas: {
                emissao: <span className={cn(PLANILHA.data, PLANILHA.apagado)}>{formatarData(n.dataEmissao)}</span>,
                fornecedor: (
                  <>
                    <p className={cn(PLANILHA.nome, "truncate")}>{n.emitenteNome}</p>
                    <p className="text-[11px] text-ink-subtle whitespace-nowrap tabular-nums">{formatarCpfCnpj(n.emitenteCnpj)}</p>
                  </>
                ),
                cnpj: <span className="tabular-nums text-ink-muted">{formatarCpfCnpj(n.emitenteCnpj)}</span>,
                numero: <span className={cn(PLANILHA.codigo, "text-ink")}>{serieNumero(n.serie, n.numero)}</span>,
                servico: <span className="text-ink-muted">{n.descricao ?? "—"}</span>,
                valor: <Valor n={n} celula />,
                situacao: <Situacao n={n} />,
                acoes: <span data-celula-acoes><AcoesRecebida n={n} podeLancar={podeLancar} podeManifestar={podeManifestar} podeGerarCompra={podeGerarCompra} /></span>,
              },
            }))}
          />
        </>)}
      </ConteudoUrl>
      <div className="px-4 py-3 border-t border-surface-border">{paginacao}</div>
    </div>
  );
}
