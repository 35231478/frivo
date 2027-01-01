"use client";

import { useEffect, useMemo, useRef, useState, type ComponentProps } from "react";
import { createPortal } from "react-dom";
import dynamic from "next/dynamic";
import { useRouter } from "next/navigation";
import { AlertTriangle, Ban, CheckCircle2, ChevronDown, Download, FileText, Loader2, Printer, QrCode, Receipt, RotateCcw, Tags, Trash2, Undo2, X, XCircle } from "lucide-react";
import { cn } from "@/lib/utils";
import { usePermissoes } from "@/components/providers/permissoes-provider";
import { useModulos } from "@/components/providers/modulos-provider";
import { usePainelGaveta } from "@/components/ui/drawer";
import { ItemMenu, MenuAcoes } from "@/components/ui/menu-acoes";
import { abrirCamada, fecharCamada, noTopo } from "@/components/ui/camadas";
import { usePadraoRodape } from "@/components/ui/padrao-janela";
import { CLASSE_JANELA } from "@/lib/ui/janela";
import { AcaoSelecao, BarraSelecao } from "@/components/listagem/barra-selecao";
import { useSelecaoMassa } from "@/components/acoes-massa/selecao";
import {
  ENTIDADE, LIMITE_CONFIRMACAO_REFORCADA, MAX_SELECAO, TAMANHO_PARTE, podeAcao, podeExportar, type AcaoItem,
} from "@/lib/acoes-massa/acoes";
import { FalhaAoCarregar } from "@/components/ui/falha-ao-carregar";
import { FORM_CATEGORIA_VAZIO, type FormDefinirCategoria } from "@/lib/estoque/definir-categoria-form";
import { dadosDoForm, FORM_VAZIO, totalCampos, type FormAplicarFiscal } from "@/lib/nfse/aplicar-fiscal-form";

/*
 * Os formulários do "Aplicar dados fiscais" (serviços) e do "Definir categoria" (produtos) só baixam na lista que tem a
 * ação, quando alguém seleciona algo (ver `preCarregar`). Antes vinham em toda lista com seleção (OS, clientes...),
 * com a importação de planilha, as tabelas da NFS-e e a lista de bancos junto: ~80 KB com gzip na lista de OS.
 */
const carregarFiscal = () => import("@/components/servicos/aplicar-fiscal-massa");
const carregarCategoria = () => import("@/components/produtos/definir-categoria-massa");
const FormAplicarFiscalMassa = dynamic<ComponentProps<Awaited<ReturnType<typeof carregarFiscal>>["FormAplicarFiscalMassa"]>>(() => carregarFiscal().then((m) => m.FormAplicarFiscalMassa, () => FalhaAoCarregar), { ssr: false, loading: () => null });
const FormDefinirCategoriaMassa = dynamic<ComponentProps<Awaited<ReturnType<typeof carregarCategoria>>["FormDefinirCategoriaMassa"]>>(() => carregarCategoria().then((m) => m.FormDefinirCategoriaMassa, () => FalhaAoCarregar), { ssr: false, loading: () => null });

/**
 * Barra de ação em massa: aparece quando há seleção, mostra "N selecionados", as ações que o
 * perfil pode fazer e o atalho "selecionar todos do filtro". Confirmação obrigatória (reforçada
 * em lote grande), progresso em partes e resultado item a item ("X feitas · Y não puderam").
 */

interface Item { id: string; rotulo: string; ok: boolean; detalhe?: string; codigo?: string; motivo?: string; qrcodeId?: string; desfaz?: boolean }

const ICONE: Record<AcaoItem, React.ComponentType<{ className?: string }>> = { inativar: Ban, reativar: RotateCcw, "gerar-qr": QrCode, "aplicar-fiscal": FileText, "definir-categoria": Tags, cancelar: XCircle, "emitir-nfse": Receipt, excluir: Trash2 };
const fmt = (n: number) => n.toLocaleString("pt-BR");

/** Uma ação aberta de fora da barra para ids escolhidos (ex.: o botão "Inativar" de UMA linha da lista) */
export interface PedidoAcaoMassa { acao: AcaoItem; ids: string[] }

/** Uma ação própria da lista no menu Ações em lote (barra fixa) */
export interface ItemLote { id: string; rotulo: string; icone: React.ComponentType<{ className?: string }>; aoEscolher: (ids: string[], limpar: () => void) => void }

/** `aoConcluir`: listas carregadas no cliente recarregam por aqui (padrão: router.refresh()). */
export function BarraAcoesMassa({ aoConcluir, extra, previa, pedido, onPedidoFechado, lugar = "flutuante", esconder, antes, fixa, itensLote = [] }: {
  aoConcluir?: () => void;
  /**
   * Onde a barra fica. "flutuante": embaixo da tela, só com seleção (o padrão). "tabela": no topo da tabela, sempre à
   * vista e apagada sem seleção, como no Conta Azul (passe na `barra` da TabelaPro). "celular": a flutuante, só no
   * celular, para a lista que tem a da tabela no computador.
   */
  lugar?: "flutuante" | "tabela" | "celular";
  /** Ações que não cabem no filtro de agora (ex.: Reativar na lista de ativos) */
  esconder?: readonly AcaoItem[];
  /** Uma ação própria da lista que vem ANTES das outras (ex.: "Atualizar contratos") */
  antes?: React.ReactNode;
  /**
   * Como no Conta Azul: a barra fica na página, acima da tabela, sempre à vista ("0 registros selecionados"), com um botão
   * Ações em lote no lugar dos botões soltos. As ações próprias da lista entram no menu por `itensLote`.
   */
  fixa?: boolean;
  itensLote?: ItemLote[];
  /** Uma ação própria da lista, ao lado das outras (ex.: "Informar pedido do cliente", components/pedido-cliente) */
  extra?: React.ReactNode;
  /**
   * "O que será afetado", no modal de confirmação, ANTES de confirmar (ex.: "12 selecionadas: 8 vinculadas…"). A lista
   * que tem os dados na mão monta o resumo; sem a prop, o modal fica como sempre.
   */
  previa?: (acao: AcaoItem, ids: string[]) => React.ReactNode;
  /**
   * Abre a ação para estes ids sem passar pela seleção — a ação de UMA linha usa o mesmo modal (motivo, prévia,
   * confirmação, resultado) e o mesmo endpoint do lote. `onPedidoFechado` avisa a lista para esquecer o pedido.
   */
  pedido?: PedidoAcaoMassa | null;
  onPedidoFechado?: () => void;
} = {}) {
  const sel = useSelecaoMassa();
  const { permissoes, role, pode } = usePermissoes();
  const modulos = useModulos();
  const temQr = modulos.tem("qrcodes");
  const desligados = useMemo(() => new Set(modulos.desligados), [modulos.desligados]);
  const router = useRouter();
  const def = ENTIDADE[sel.entidade];
  const [montado, setMontado] = useState(false);
  const [acao, setAcao] = useState<AcaoItem | null>(null);
  const [exportando, setExportando] = useState(false);
  const [erro, setErro] = useState("");
  // Lista dentro de uma gaveta (ex.: cadastros em Configurações): barra e modal vão para o painel dela
  const painel = usePainelGaveta();
  useEffect(() => setMontado(true), []);

  // Campo-ponte: "Gerar QR" só existe para quem usa o módulo QR Codes
  const acoes = (Object.keys(def.acoes) as AcaoItem[])
    // módulo desligado: a ação some como o servidor recusaria (ex.: "Aplicar dados fiscais" sem a NFS-e)
    .filter((a) => podeAcao(permissoes, role, sel.entidade, a, desligados))
    .filter((a) => a !== "gerar-qr" || temQr)
    .filter((a) => !esconder?.includes(a));
  const exportar = podeExportar(permissoes, role, sel.entidade);
  const n = sel.selecionados.size;
  // Com algo selecionado na lista que tem a ação, o formulário já desce (abre sem espera quando a pessoa escolher)
  const temFiscal = acoes.includes("aplicar-fiscal"), temCategoria = acoes.includes("definir-categoria");
  const algoSelecionado = n > 0;
  useEffect(() => {
    if (!algoSelecionado) return;
    if (temFiscal) carregarFiscal().catch(() => {});
    if (temCategoria) carregarCategoria().catch(() => {});
  }, [algoSelecionado, temFiscal, temCategoria]);

  async function baixar() {
    setExportando(true); setErro("");
    try {
      const r = await fetch("/api/acoes-massa", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ entidade: sel.entidade, acao: "exportar", ids: [...sel.selecionados] }),
      });
      if (!r.ok) { setErro((await r.json().catch(() => ({}))).erro ?? "Não foi possível exportar. Tente de novo."); return; }
      const blob = await r.blob();
      const nome = /filename="([^"]+)"/.exec(r.headers.get("content-disposition") ?? "")?.[1] ?? `${sel.entidade}.csv`;
      const url = URL.createObjectURL(blob);
      const a = Object.assign(document.createElement("a"), { href: url, download: nome });
      document.body.appendChild(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 2000);
    } catch {
      setErro("Sem conexão: a exportação não foi feita. Tente de novo.");
    } finally {
      setExportando(false);
    }
  }

  const faltam = Math.min(sel.total, MAX_SELECAO) - n;
  const fecharAcao = (houveMudanca: boolean) => { setAcao(null); if (houveMudanca) { sel.limpar(); if (aoConcluir) aoConcluir(); else router.refresh(); } };

  if (lugar === "tabela") {
    const semSelecao = n === 0 ? "Selecione os registros." : null;
    return (
      <>
        <BarraSelecao n={n} onLimpar={sel.limpar}>
          {antes}
          {acoes.map((a) => (
            <AcaoSelecao key={a} onClick={() => setAcao(a)} motivo={semSelecao} perigo={def.acoes[a]!.irreversivel} data-acao-tabela={a}>{def.acoes[a]!.rotulo}</AcaoSelecao>
          ))}
          {extra}
          {exportar && n > 0 && <AcaoSelecao onClick={baixar} motivo={exportando ? "Exportando…" : null} data-acao-tabela="exportar">Exportar</AcaoSelecao>}
          {n > 0 && !sel.todosDoFiltro && faltam > 0 && (
            <button type="button" onClick={sel.selecionarFiltro} disabled={sel.carregandoFiltro} data-acao="selecionar-filtro" className="text-xs text-acento hover:underline disabled:opacity-60">
              {sel.carregandoFiltro ? "Selecionando…" : `Selecionar ${sel.total > MAX_SELECAO ? `os primeiros ${fmt(MAX_SELECAO)}` : `todos os ${fmt(sel.total)}`} do filtro`}
            </button>
          )}
          {(sel.erroFiltro || erro) && <span role="alert" className="text-xs text-atrasado-texto">{sel.erroFiltro || erro}</span>}
        </BarraSelecao>
        {montado && acao && createPortal(
          <ExecucaoMassa acao={acao} ids={[...sel.selecionados]} previa={previa} podeImprimirQr={temQr && pode("qrcodes", "visualizar")} onFechar={fecharAcao} />,
          painel ?? document.body,
        )}
      </>
    );
  }

  const janelas = (
    <>
      {acao && (
        <ExecucaoMassa
          acao={acao} ids={[...sel.selecionados]} previa={previa}
          podeImprimirQr={temQr && pode("qrcodes", "visualizar")}
          onFechar={fecharAcao}
        />
      )}
      {!acao && pedido && (
        <ExecucaoMassa
          acao={pedido.acao} ids={pedido.ids} previa={previa} avulso
          podeImprimirQr={temQr && pode("qrcodes", "visualizar")}
          onFechar={(houveMudanca) => { onPedidoFechado?.(); if (houveMudanca) { if (aoConcluir) aoConcluir(); else router.refresh(); } }}
        />
      )}
    </>
  );
  if (fixa) {
    const nenhuma = !exportar && acoes.length === 0 && itensLote.length === 0;
    return (
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-sm" role="region" aria-label="Ações em lote" data-barra-massa data-barra-fixa data-sem-marcados={n === 0 || undefined}>
        <span className="tabular-nums text-ink" data-contagem aria-live="polite">{fmt(n)} {n === 1 ? "registro selecionado" : "registros selecionados"}</span>
        {!nenhuma && (
          <MenuAcoes rotulo="Ações em lote" ocupado={exportando} dadosGatilho={{ "data-acoes-lote": "" }} desabilitado={n === 0} motivo="Selecionar ao menos um registro"
            gatilho={<>Ações em lote <ChevronDown className="w-3.5 h-3.5" aria-hidden /></>}
            classeGatilho="inline-flex items-center gap-1.5 rounded-lg border border-surface-border bg-white hover:bg-surface-page px-3 py-1.5 text-sm font-medium disabled:opacity-60 disabled:cursor-not-allowed">
            {(fechar) => (
              <>
                {itensLote.map((i) => (
                  <ItemMenu key={i.id} id={`lote-${i.id}`} icone={i.icone} dados={{ "data-acao-massa": i.id }} onClick={() => { fechar(); i.aoEscolher([...sel.selecionados], sel.limpar); }}>{i.rotulo}</ItemMenu>
                ))}
                {exportar && <ItemMenu id="lote-exportar" icone={Download} dados={{ "data-acao-massa": "exportar" }} onClick={() => { fechar(); void baixar(); }}>Exportar</ItemMenu>}
                {acoes.map((a) => (
                  <ItemMenu key={a} id={`lote-${a}`} icone={ICONE[a]} perigo={!!def.acoes[a]!.perigo} dados={{ "data-acao-massa": a }} onClick={() => { fechar(); setAcao(a); }}>{def.acoes[a]!.rotulo}</ItemMenu>
                ))}
              </>
            )}
          </MenuAcoes>
        )}
        {n > 0 && (
          <span className="flex flex-wrap items-center gap-x-3 text-xs">
            {sel.todosDoFiltro
              ? <span className="text-ink-muted">{sel.total > MAX_SELECAO ? `Os primeiros ${fmt(MAX_SELECAO)} dos ${fmt(sel.total)} do filtro (máximo por vez)` : `Todos os ${fmt(sel.total)} do filtro`}</span>
              : faltam > 0 && (
                <button type="button" onClick={sel.selecionarFiltro} disabled={sel.carregandoFiltro} data-acao="selecionar-filtro" className="text-acento hover:text-acento-hover disabled:opacity-60">
                  {sel.carregandoFiltro ? "Selecionando…" : sel.total > MAX_SELECAO ? `Selecionar os primeiros ${fmt(MAX_SELECAO)} dos ${fmt(sel.total)}` : `Selecionar todos os ${fmt(sel.total)}`}
                </button>
              )}
            <button type="button" onClick={sel.limpar} className="text-ink-muted hover:text-ink" data-acao="limpar-selecao">Limpar seleção</button>
          </span>
        )}
        {(sel.erroFiltro || erro) && <p className="text-xs text-atrasado" role="alert">{sel.erroFiltro || erro}</p>}
        {montado && createPortal(janelas, painel ?? document.body)}
      </div>
    );
  }
  if (!montado || (n === 0 && !acao && !pedido)) return null;

  return createPortal(
    <>
      {n > 0 && (
        <div className={cn("fixed z-40 inset-x-2 sm:inset-x-auto sm:left-1/2 sm:-translate-x-1/2 bottom-20 lg:bottom-6 sm:w-max sm:max-w-[min(960px,calc(100%-2rem))] print:hidden", lugar === "celular" && "md:hidden")}
          role="region" aria-label="Ações em massa" data-barra-massa>
          <div className="rounded-card bg-white text-ink border border-surface-border shadow-elevated px-3 sm:px-4 py-2.5 flex flex-col sm:flex-row sm:items-center gap-2 sm:gap-4">
            <div className="flex items-center gap-2 min-w-0">
              <button type="button" onClick={sel.limpar} className="p-1 rounded-md text-ink-muted hover:text-ink hover:bg-surface-page" aria-label="Limpar seleção" title="Limpar seleção">
                <X className="w-4 h-4" />
              </button>
              <div className="min-w-0 text-sm">
                <p className="font-semibold tabular-nums whitespace-nowrap" data-contagem>{fmt(n)} {n === 1 ? "selecionado" : "selecionados"}</p>
                {sel.todosDoFiltro ? (
                  <p className="text-[11px] text-ink-muted">
                    {sel.total > MAX_SELECAO ? `Os primeiros ${fmt(MAX_SELECAO)} dos ${fmt(sel.total)} do filtro (máximo por vez)` : `Todos os ${fmt(sel.total)} do filtro`}
                  </p>
                ) : faltam > 0 ? (
                  <button type="button" onClick={sel.selecionarFiltro} disabled={sel.carregandoFiltro} data-acao="selecionar-filtro"
                    className="text-[11px] text-acento hover:text-acento-hover underline underline-offset-2 disabled:opacity-60 text-left">
                    {sel.carregandoFiltro ? "Selecionando…" : sel.total > MAX_SELECAO
                      ? `Selecionar os primeiros ${fmt(MAX_SELECAO)} dos ${fmt(sel.total)} do filtro`
                      : `Selecionar todos os ${fmt(sel.total)} do filtro`}
                  </button>
                ) : null}
                {(sel.erroFiltro || erro) && <p className="text-[11px] text-atrasado">{sel.erroFiltro || erro}</p>}
              </div>
            </div>
            <div className="flex flex-wrap items-center sm:justify-end gap-1.5 sm:ml-auto">
              {exportar && (
                <button type="button" onClick={baixar} disabled={exportando} data-acao-massa="exportar"
                  className="shrink-0 inline-flex items-center gap-1.5 rounded-lg border border-surface-border bg-white hover:bg-surface-page px-3 py-1.5 text-sm font-medium disabled:opacity-60">
                  {exportando ? <Loader2 className="w-4 h-4 animate-spin" /> : <Download className="w-4 h-4" />} Exportar
                </button>
              )}
              {acoes.map((a) => {
                const d = def.acoes[a]!;
                const Icone = ICONE[a];
                return (
                  <button key={a} type="button" onClick={() => setAcao(a)} data-acao-massa={a}
                    className={cn("shrink-0 inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-sm font-medium whitespace-nowrap",
                      d.perigo ? "bg-atrasado text-white hover:brightness-95" : "border border-surface-border bg-white hover:bg-surface-page")}>
                    <Icone className="w-4 h-4" /> {d.rotulo}
                  </button>
                );
              })}
              {extra}
              {!exportar && acoes.length === 0 && !extra && <span className="text-xs text-ink-muted">Seu perfil não tem ações em massa nesta lista.</span>}
            </div>
          </div>
        </div>
      )}
      {janelas}
    </>,
    painel ?? document.body,
  );
}

function ExecucaoMassa({ acao, ids, podeImprimirQr, onFechar, previa, avulso }: {
  acao: AcaoItem; ids: string[]; podeImprimirQr: boolean; onFechar: (houveMudanca: boolean) => void;
  previa?: (acao: AcaoItem, ids: string[]) => React.ReactNode;
  /** Aberta de uma linha (não da seleção): nada de "todos do filtro" */
  avulso?: boolean;
}) {
  const sel = useSelecaoMassa();
  const { permissoes, role } = usePermissoes();
  const modulos = useModulos();
  const ent = ENTIDADE[sel.entidade];
  const def = ent.acoes[acao]!;
  // Desfazer (Inativar e Reativar): a ação contrária, com a permissão dela, só para o que mudou agora e volta inteiro
  const reversa = def.reversa && podeAcao(permissoes, role, sel.entidade, def.reversa, new Set(modulos.desligados)) ? def.reversa : null;
  const [desfazendo, setDesfazendo] = useState(false);
  const [naVez, setNaVez] = useState(ids.length);
  const total = ids.length;
  // Irreversível: sempre digitar a quantidade, mesmo para um item só
  const reforcada = total >= LIMITE_CONFIRMACAO_REFORCADA || !!def.irreversivel;
  const [etapa, setEtapa] = useState<"confirmar" | "executando" | "resultado">("confirmar");
  const [digitado, setDigitado] = useState("");
  const [motivo, setMotivo] = useState("");
  const [feitos, setFeitos] = useState(0);
  const [itens, setItens] = useState<Item[]>([]);
  // Formulário da ação (ex.: dados fiscais): só os campos preenchidos vão junto com cada parte do lote
  const [form, setForm] = useState<FormAplicarFiscal>(FORM_VAZIO);
  const [formCategoria, setFormCategoria] = useState<FormDefinirCategoria>(FORM_CATEGORIA_VAZIO);
  const dados = def.formulario === "categoria-produto" ? { categoriaProdutoId: formCategoria.categoriaProdutoId ?? null } : def.formulario ? dadosDoForm(form) : undefined;

  // É uma camada: com ela aberta, o Esc e o Tab não vão para a gaveta de baixo (se houver)
  const [camada] = useState(() => abrirCamada());
  // O rodapé no padrão das janelas (Cancelar à esquerda, a ação à direita, preso embaixo)
  const corpoRef = useRef<HTMLDivElement>(null);
  usePadraoRodape(true, corpoRef);
  useEffect(() => () => fecharCamada(camada), [camada]);
  useEffect(() => {
    const fechar = (e: KeyboardEvent) => { if (e.key === "Escape" && etapa === "confirmar" && noTopo(camada)) onFechar(false); };
    document.addEventListener("keydown", fechar);
    return () => document.removeEventListener("keydown", fechar);
  }, [etapa, onFechar, camada]);

  async function executar(qual: AcaoItem = acao, alvo: string[] = ids) {
    const volta = qual !== acao;
    setDesfazendo(volta); setNaVez(alvo.length); setFeitos(0); setItens([]);
    setEtapa("executando");
    const partes: string[][] = [];
    const tamanho = def.tamanhoParte ?? TAMANHO_PARTE;
    for (let i = 0; i < alvo.length; i += tamanho) partes.push(alvo.slice(i, i + tamanho));
    const loteId = Math.random().toString(36).slice(2, 10);
    const acumulado: Item[] = [];
    let parar = "";
    for (let p = 0; p < partes.length; p++) {
      const parte = partes[p];
      if (parar) {
        acumulado.push(...parte.map((id) => ({ id, rotulo: id, ok: false, codigo: "nao_processado", motivo: `Não processado: ${parar}` })));
      } else {
        try {
          const r = await fetch("/api/acoes-massa", {
            method: "POST", headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ entidade: sel.entidade, acao: qual, ids: parte, motivo: volta ? undefined : motivo.trim() || undefined, dados: volta ? undefined : dados, lote: { id: loteId, parte: p + 1, partes: partes.length } }),
          });
          const d = await r.json().catch(() => ({}));
          if (r.ok) acumulado.push(...(d.resultados as Item[]));
          else {
            const msg = d.erro ?? `erro ${r.status}`;
            acumulado.push(...parte.map((id) => ({ id, rotulo: id, ok: false, codigo: "erro", motivo: msg })));
            if (r.status === 401 || r.status === 403) parar = msg; // não adianta continuar
          }
        } catch {
          acumulado.push(...parte.map((id) => ({ id, rotulo: id, ok: false, codigo: "erro", motivo: "Sem conexão nesta parte. Tente de novo." })));
        }
      }
      setFeitos(acumulado.length);
      setItens([...acumulado]);
    }
    setEtapa("resultado");
  }

  const ok = itens.filter((i) => i.ok);
  const falhas = itens.filter((i) => !i.ok);
  const jaEstavam = ok.filter((i) => i.detalhe?.startsWith("Já")).length;
  const qrIds = useMemo(() => itens.map((i) => i.qrcodeId).filter(Boolean) as string[], [itens]);
  const pct = naVez ? Math.round((feitos / naVez) * 100) : 0;
  const paraDesfazer = desfazendo || !reversa ? [] : ok.filter((i) => i.desfaz).map((i) => i.id);
  // Desfeito também muda a lista, mesmo quando nenhum voltou
  const mudou = ok.length > 0 || desfazendo;
  const podeConfirmar = (!reforcada || digitado.replace(/\D/g, "") === String(total)) && (!def.motivoObrigatorio || motivo.trim().length > 0) && (!def.formulario || (def.formulario === "categoria-produto" ? formCategoria.categoriaProdutoId !== undefined : totalCampos(form) > 0));
  const quadroPrevia = previa?.(acao, ids);
  const [um, varios] = desfazendo ? ["desfeita", "desfeitas"] : def.resultado ?? ["feita", "feitas"];

  return (
    <div className="fixed inset-0 z-[70] flex items-end sm:items-center justify-center sm:p-4" role="dialog" aria-modal="true" aria-label={`${def.rotulo} em massa`} data-modal-massa={etapa}>
      <div className="absolute inset-0 bg-ink/40" onClick={() => etapa === "confirmar" && onFechar(false)} />
      <div className={cn("relative bg-white w-full rounded-t-card sm:rounded-card border border-surface-border shadow-elevated max-h-[92vh] flex flex-col overflow-hidden pb-[var(--area-segura-baixo)] sm:pb-0",
        def.formulario ? CLASSE_JANELA.media : CLASSE_JANELA.pequena)}>
        <div className="px-5 py-4 border-b border-surface-border flex items-center justify-between gap-3 shrink-0 bg-white">
          <h3 className="font-display text-base font-semibold text-ink">
            {etapa === "resultado" ? "Resultado" : `${def.titulo ?? def.rotulo} ${fmt(total)} ${total === 1 ? ent.singular : ent.plural}`}
          </h3>
          {etapa !== "executando" && (
            <button type="button" onClick={() => onFechar(etapa === "resultado" && mudou)} className="text-ink-muted hover:text-ink" aria-label="Fechar"><X className="w-5 h-5" /></button>
          )}
        </div>

        <div ref={corpoRef} className="flex-1 min-h-0 overflow-y-auto overscroll-contain p-5 space-y-4" data-corpo-janela>
          {etapa === "confirmar" && (
            <>
              <p className="text-sm text-ink">{def.impacto}</p>
              {quadroPrevia && <div className="rounded-lg border border-surface-border bg-surface-page px-3 py-2 text-sm text-ink" data-previa-massa>{quadroPrevia}</div>}
              {def.formulario === "fiscal-servico" && <FormAplicarFiscalMassa valor={form} onChange={setForm} />}
              {def.formulario === "categoria-produto" && <FormDefinirCategoriaMassa valor={formCategoria} onChange={setFormCategoria} />}
              {sel.todosDoFiltro && !avulso && <p className="text-xs text-ink-muted">Inclui registros de outras páginas (todos os do filtro atual).</p>}
              {def.comMotivo && (
                <label className="block text-sm font-semibold text-ink space-y-1.5">
                  <span>Motivo <span className="font-normal text-ink-muted">{def.motivoObrigatorio ? "(obrigatório, fica registrado)" : "(opcional, vai para o histórico)"}</span></span>
                  <textarea value={motivo} onChange={(e) => setMotivo(e.target.value)} maxLength={500} rows={2} required={def.motivoObrigatorio} data-motivo-massa
                    className="w-full rounded-lg border border-surface-border px-3 py-2 text-sm font-normal focus:outline-none focus:border-acento focus:ring-4 focus:ring-acento/15" />
                </label>
              )}
              {reforcada && (
                <div className="rounded-lg border border-atencao/20 bg-atencao-claro p-3 space-y-2" data-confirmacao-reforcada>
                  <p className="flex gap-2 text-sm text-atencao-texto"><AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                    {def.irreversivel ? <span><strong>Esta ação não pode ser desfeita.</strong> {fmt(total)} {total === 1 ? ent.singular : ent.plural} de uma vez.</span> : <>Lote grande: {fmt(total)} registros de uma vez.</>}
                  </p>
                  <label className="block text-sm text-atencao-texto">
                    Para confirmar, digite <strong>{total}</strong>:
                    <input value={digitado} onChange={(e) => setDigitado(e.target.value)} inputMode="numeric" autoFocus aria-label="Digite a quantidade para confirmar"
                      className="mt-1 block w-32 rounded-lg border border-atencao/40 bg-white px-3 py-1.5 text-sm focus:outline-none focus:border-atencao" />
                  </label>
                </div>
              )}
              <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-2 pt-1">
                <button type="button" onClick={() => onFechar(false)} className="btn-secondary text-sm">Cancelar</button>
                <button type="button" onClick={() => void executar()} disabled={!podeConfirmar} data-acao="confirmar-massa"
                  className={cn("inline-flex items-center justify-center gap-1.5 rounded-lg px-4 py-2.5 text-sm font-medium text-white disabled:opacity-50",
                    def.perigo ? "bg-atrasado hover:brightness-95" : "bg-primary-600 hover:bg-primary-700")}>
                  {def.titulo ?? def.rotulo} {fmt(total)}
                </button>
              </div>
            </>
          )}

          {etapa === "executando" && (
            <div className="space-y-2 py-2" aria-live="polite">
              <div className="flex items-center justify-between text-sm text-ink">
                <span className="flex items-center gap-2"><Loader2 className="w-4 h-4 animate-spin" /> Processando…</span>
                <span className="tabular-nums">{fmt(feitos)} de {fmt(naVez)}</span>
              </div>
              <div className="h-2 rounded-full bg-surface-alt overflow-hidden" role="progressbar" aria-valuemin={0} aria-valuemax={naVez} aria-valuenow={feitos}>
                <div className="h-full bg-primary-500 transition-all" style={{ width: `${pct}%` }} />
              </div>
              <p className="text-xs text-ink-muted">Não feche esta janela. Cada registro passa pelas mesmas regras da ação individual.</p>
            </div>
          )}

          {etapa === "resultado" && (
            <div className="space-y-4" data-resultado-massa>
              <div className="flex flex-wrap gap-x-4 gap-y-1 text-sm">
                <span className="flex items-center gap-1.5 font-semibold text-success-700"><CheckCircle2 className="w-4 h-4" /> {fmt(ok.length)} {ok.length === 1 ? um : varios}</span>
                <span className={cn("flex items-center gap-1.5 font-semibold", falhas.length ? "text-atrasado-texto" : "text-ink-muted")}><XCircle className="w-4 h-4" /> {fmt(falhas.length)} não {falhas.length === 1 ? "pôde" : "puderam"}</span>
              </div>
              {jaEstavam > 0 && <p className="text-xs text-ink-muted">{jaEstavam === 1 ? `1 já estava assim (conta como ${um}; nada mudou).` : `${fmt(jaEstavam)} já estavam assim (contam como ${varios}; nada mudou).`}</p>}
              {falhas.length > 0 && (
                <div className="rounded-lg border border-atrasado/20">
                  <p className="px-3 py-2 text-xs font-semibold uppercase tracking-wider text-atrasado-texto border-b border-atrasado/20 bg-atrasado-claro">Não puderam: motivo de cada um</p>
                  <ul className="divide-y divide-surface-border max-h-72 overflow-y-auto">
                    {falhas.map((f) => (
                      <li key={f.id} className="px-3 py-2 text-sm">
                        <p className="font-medium text-ink break-words">{f.rotulo}</p>
                        <p className="text-xs text-atrasado-texto break-words">{f.motivo}</p>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
              {acao === "gerar-qr" && qrIds.length > 0 && podeImprimirQr && (
                <div className="flex flex-wrap gap-2">
                  {Array.from({ length: Math.ceil(qrIds.length / 100) }, (_, i) => (
                    <a key={i} href={`/qrcodes/imprimir?ids=${qrIds.slice(i * 100, (i + 1) * 100).join(",")}`} target="_blank" rel="noreferrer"
                      className="btn-secondary inline-flex items-center gap-1.5 text-sm">
                      <Printer className="w-4 h-4" /> Imprimir etiquetas{qrIds.length > 100 ? ` (${i * 100 + 1}–${Math.min((i + 1) * 100, qrIds.length)})` : ""}
                    </a>
                  ))}
                </div>
              )}
              <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-2">
                {paraDesfazer.length > 0 && (
                  <button type="button" onClick={() => void executar(reversa!, paraDesfazer)} data-acao="desfazer-massa" className="btn-secondary inline-flex items-center justify-center gap-1.5 text-sm">
                    <Undo2 className="w-4 h-4" aria-hidden /> Desfazer {fmt(paraDesfazer.length)}
                  </button>
                )}
                <button type="button" onClick={() => onFechar(mudou)} className="btn-primary text-sm" data-acao="fechar-resultado">Fechar</button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
