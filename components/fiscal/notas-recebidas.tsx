"use client";

import { useState, type ReactNode } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { AlertTriangle, Download, FileBadge, Loader2, Power, RefreshCw } from "lucide-react";
import type { FiltroDef } from "@/components/listagem/barra-filtros";
import { CabecalhoLista } from "@/components/listagem/cabecalho-lista";
import { BarraDaLista, BotaoFiltros, FiltrosAplicados } from "@/components/listagem/filtros-lista";
import { BuscaUrl, ConteudoUrl, FiltroSelectUrl, TabelaProUrl, useListaUrl } from "@/components/listagem/lista-url";
import { BarraPeriodo } from "@/components/listagem/periodo-cards";
import type { ColunaPro } from "@/components/listagem/tabela-pro";
import { ItemMenu, MenuAcoes } from "@/components/ui/menu-acoes";
import { StatusPill } from "@/components/ui/status-pill";
import { toast } from "@/components/ui/avisos";
import { cn, formatarCpfCnpj, formatarData, formatarDataHora, formatarMoeda } from "@/lib/utils";
import { PLANILHA } from "@/lib/planilha";
import type { PeriodoTela } from "@/lib/periodo";
import { LABEL_SITUACAO_RECEBIDA, serieNumero, SITUACOES_RECEBIDA, TOM_SITUACAO_RECEBIDA } from "@/lib/notas-recebidas/regras";
import type { DadosRecebidas, NotaRecebidaLinha } from "@/lib/notas-recebidas/servidor";

const SITUACOES = SITUACOES_RECEBIDA.map((s) => ({ value: s, label: LABEL_SITUACAO_RECEBIDA[s] }));
const TOM_PILL = { atencao: "atencao", ok: "ok", info: "acento" } as const;

/**
 * O ALTO DE NOTAS RECEBIDAS (o cabeçalho padrão das listas): título com o ⓘ, total, busca e Filtros (Situação); à
 * direita "Atualizar lista", que busca agora no PlugNotas (só com a busca ligada).
 */
export function TopoRecebidas({ total, ajuda, podeAtualizar }: { total: number; ajuda?: ReactNode; podeAtualizar: boolean }) {
  const { navegar, pendente } = useListaUrl();
  const sp = useSearchParams();
  const router = useRouter();
  const [atualizando, setAtualizando] = useState(false);
  const filtros: FiltroDef[] = [{
    id: "situacao", label: "Situação", params: ["situacao"],
    etiqueta: () => `Situação: ${SITUACOES.find((o) => o.value === sp.get("situacao"))?.label ?? ""}`,
    render: () => <FiltroSelectUrl param="situacao" vazio="Todas as situações" rotulo="Situação" className="w-full" opcoes={SITUACOES} />,
  }];

  async function atualizar() {
    setAtualizando(true);
    try {
      const r = await fetch("/api/fiscal/recebidas/atualizar", { method: "POST" });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) { toast(d.erro ?? "Não foi possível buscar as notas agora.", "erro"); router.refresh(); return; }
      toast(d.motivo === "cedo" ? "A lista acabou de ser atualizada." : mensagemDaBusca(d.novas ?? 0, !!d.incompleta));
      router.refresh();
    } catch {
      toast("Sem conexão. Tente novamente.", "erro");
    } finally {
      setAtualizando(false);
    }
  }

  return (
    <>
      <CabecalhoLista
        titulo="Notas recebidas" ajuda={ajuda} total={total} carregando={pendente}
        busca={<BuscaUrl lista="notas-recebidas" placeholder="Pesquisar notas" rotulo="Pesquisar fornecedor, CNPJ ou número" />}
        filtros={<BotaoFiltros tela="notas-recebidas" filtros={filtros} navegar={navegar} />}
        novo={podeAtualizar ? (
          <button type="button" onClick={atualizar} disabled={atualizando} className="btn-primary shrink-0 h-9 py-0" data-atualizar-recebidas>
            {atualizando ? <Loader2 className="w-4 h-4 animate-spin" aria-hidden /> : <RefreshCw className="w-4 h-4" aria-hidden />}
            <span className="hidden sm:inline">Atualizar lista</span><span className="sm:hidden">Atualizar</span>
          </button>
        ) : null}
      />
      <FiltrosAplicados filtros={filtros} navegar={navegar} />
    </>
  );
}

export function mensagemDaBusca(novas: number, incompleta: boolean) {
  const base = novas === 0 ? "Nenhuma nota nova." : novas === 1 ? "1 nota nova." : `${novas} notas novas.`;
  return incompleta ? `${base} As demais entram na próxima atualização.` : base;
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
      if (!r.ok) { toast(d.erro ?? "Não foi possível ligar a busca.", "erro"); return; }
      toast(d.ok ? `Busca ligada. ${mensagemDaBusca(d.novas ?? 0, !!d.incompleta)}` : `Busca ligada. ${d.erro ?? ""}`.trim(), d.ok ? "sucesso" : "info");
      router.refresh();
    } catch {
      toast("Sem conexão. Tente novamente.", "erro");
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
                ? "Ligada, as NFS-e emitidas contra a empresa chegam todo dia, sem importar XML."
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

function Situacao({ n }: { n: NotaRecebidaLinha }) {
  return (
    <span className="inline-flex flex-wrap items-center gap-1">
      <StatusPill tom={TOM_PILL[TOM_SITUACAO_RECEBIDA[n.situacao]]} tamanho="sm" data-situacao={n.situacao}>{n.situacaoLabel}</StatusPill>
      {n.cancelada && <StatusPill tom="atrasado" tamanho="sm" data-cancelada>Cancelada</StatusPill>}
    </span>
  );
}

function Acoes({ n }: { n: NotaRecebidaLinha }) {
  return (
    <MenuAcoes>
      {() => (
        <>
          <ItemMenu icone={Download} href={`/api/fiscal/recebidas/${n.id}/arquivo?tipo=xml`} download desabilitado={!n.temXml} motivo="O XML desta nota não está guardado." id="xml">Baixar XML</ItemMenu>
          <ItemMenu icone={Download} href={`/api/fiscal/recebidas/${n.id}/arquivo?tipo=pdf`} novaAba desabilitado={!n.temPdf} motivo="O PDF desta nota não está disponível." id="pdf">Baixar PDF</ItemMenu>
        </>
      )}
    </MenuAcoes>
  );
}

export function RecebidasLista({ notas, periodo, vazio, paginacao }: {
  notas: NotaRecebidaLinha[]; periodo: PeriodoTela; vazio: ReactNode; paginacao: ReactNode;
}) {
  const { navegar } = useListaUrl();
  const periodoUi = <BarraPeriodo rotulo="Emissão" periodo={periodo} navegar={navegar} permitirTodos dica="Pela data de emissão da nota." />;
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
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-sm font-semibold tabular-nums">{formatarMoeda(n.valor)}</span>
                        <Situacao n={n} />
                      </div>
                    </div>
                    <Acoes n={n} />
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
                valor: <span className={cn(PLANILHA.numero, "font-semibold text-ink")} data-valor>{formatarMoeda(n.valor).replace("R$", "").trim()}</span>,
                situacao: <Situacao n={n} />,
                acoes: <span data-celula-acoes><Acoes n={n} /></span>,
              },
            }))}
          />
        </>)}
      </ConteudoUrl>
      <div className="px-4 py-3 border-t border-surface-border">{paginacao}</div>
    </div>
  );
}
