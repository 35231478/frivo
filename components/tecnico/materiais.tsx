"use client";

import { useEffect, useMemo, useState } from "react";
import { Check, ChevronRight, Minus, Plus, Search, Trash2 } from "lucide-react";
import { passoDaUnidade } from "@/lib/tecnico/materiais-concluir";
import { formatarQtd } from "@/lib/estoque/regras";
import { paraEstoque, paraUso, usoDoProduto, type UsoAtivo } from "@/lib/estoque/unidade-uso";
import { cn } from "@/lib/utils";
import { Modal } from "@/components/ui/modal";
import { CabecalhoSecao } from "@/components/tecnico/abas-os";
import { rotuloCurtoEquipamento } from "@/lib/tecnico/equipamento-na-lista";
import { confirmar, toast } from "@/components/ui/avisos";
import { useTecnico } from "@/components/tecnico/contexto";
import { BotaoPedirMaterial, usePodeGravar } from "@/components/tecnico/pausa";
import { lerNumero } from "@/components/tecnico/equipamento";
import { novoClientId } from "@/lib/tecnico/offline/motor";
import { arred } from "@/lib/estoque/regras";
import {
  andarQuantidade, avisoDoEscritorio, avisoSemSaldo, buscarNoCatalogo, disponivelParaUso, estoqueDoVeiculo, QTD_MAX, quantidadeInicial, textoQuantidade, textoSaldo,
  type MaterialDoEscritorio, type MaterialTela, type ProdutoCatalogo,
} from "@/lib/tecnico/materiais";
import type { ExecucaoTela, NovaOperacao, RetratoAtividade } from "@/lib/tecnico/offline/tipos";
import { PrimeiraVez, SemResultado } from "@/components/ui/sem-dado";

type Registrar = (ops: NovaOperacao[]) => Promise<void>;

/** O catálogo guardado no aparelho (baixa de novo quando há sinal; sem sinal, o que ficou). */
export function useCatalogo(ativo: boolean) {
  const { motor } = useTecnico();
  const [produtos, setProdutos] = useState<ProdutoCatalogo[] | null>(null);
  useEffect(() => {
    if (!ativo || !motor) return;
    let vivo = true;
    void motor.baixarLista<{ produtos: ProdutoCatalogo[] }>("catalogo", "/api/tecnico/catalogo").then((r) => { if (vivo) setProdutos(r.dados?.produtos ?? []); });
    return () => { vivo = false; };
  }, [ativo, motor]);
  return produtos;
}

const mostrarNumero = (n: number) => (Number.isFinite(n) ? String(arred(n)).replace(".", ",") : "");
/**
 * A quantidade do produto com UNIDADE DE USO (tubo estocado em kg, usado em metro): digita-se em metro e o que sobe é o
 * valor em kg. Sem unidade de uso, o campo de sempre. `estoque` é sempre o texto na unidade de estoque.
 */
export function useQuantidadeUso(uso: UsoAtivo | null, estoque: string, onEstoque: (v: string) => void) {
  const [digitado, setDigitado] = useState<{ texto: string; estoque: string } | null>(null);
  if (!uso) return { texto: estoque, mudar: onEstoque };
  // O que a pessoa digitou vale enquanto a quantidade for a dela; o + e o − mudam a quantidade e o texto acompanha
  const n = lerNumero(estoque);
  const texto = digitado?.estoque === estoque ? digitado.texto : n === null || !Number.isFinite(n) ? estoque : mostrarNumero(paraUso(n, uso.fator));
  return {
    texto,
    mudar: (t: string) => {
      const q = lerNumero(t);
      const novo = q === null || !Number.isFinite(q) ? t : mostrarNumero(paraEstoque(q, uso.fator));
      setDigitado({ texto: t, estoque: novo });
      onEstoque(novo);
    },
  };
}
/** "= 0,246 kg", embaixo da quantidade digitada na unidade de uso */
export function EmEstoque({ uso, estoque }: { uso: UsoAtivo | null; estoque: number | null }) {
  if (!uso || estoque === null || !Number.isFinite(estoque)) return null;
  return <span className="text-sm text-ink-muted tabular-nums" data-em-estoque>= {formatarQtd(arred(estoque))} {uso.unidade}</span>;
}

/** O que o escritório já separou ou usou nesta OS: à vista antes de lançar, para não baixar duas vezes */
export function MateriaisDoEscritorio({ lista }: { lista: readonly MaterialDoEscritorio[] | null | undefined }) {
  if (!lista?.length) return null;
  return (
    <div className="rounded-card border border-surface-border bg-white overflow-hidden" data-materiais-escritorio>
      <p className="px-3 pt-2 text-sm font-semibold text-ink-muted">Lançado pelo escritório</p>
      <ul className="divide-y divide-surface-border">
        {lista.map((m, i) => (
          <li key={`${m.produtoId ?? m.descricao}|${i}`} className="px-3 py-2 min-h-[48px] flex items-center gap-3" data-material-escritorio={m.produtoId ?? ""}>
            <span className="min-w-0 flex-1 leading-snug">
              <span className="block text-base text-ink break-words">{m.descricao}</span>
              <span className="block text-sm text-ink-muted">{m.usado > 0 ? "Usado" : "Separado"}</span>
            </span>
            <span className="shrink-0 text-base font-semibold text-ink tabular-nums">{textoQuantidade(m.usado > 0 ? m.usado : m.separado, m.unidade, m)}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** g2-25: o (i) dos materiais, curto (o resto a tela já mostra: a busca, o saldo, a quantidade) */
export const DICA_MATERIAIS = "Passou do saldo, lança assim mesmo e o escritório é avisado. O separado para esta OS é abatido.";

/**
 * MATERIAIS USADOS — um lugar só, na OS e em cada equipamento. Com `equipamentoId`, mostra e lança os
 * daquele equipamento; sem, todos da atividade. O técnico corrige ou tira o que ELE lançou, com a atividade aberta.
 */
export function MateriaisUsados({ x, registrar, equipamentoId, nomeEquipamento, r, aoPedir }: {
  x: ExecucaoTela; registrar: Registrar;
  /** Com o retrato, o atalho "Pedir material" (a pausa por falta de material) */ r?: RetratoAtividade | null;
  /** Depois de pedir: a folha de materiais do equipamento fecha */ aoPedir?: () => void;
  /** undefined = todos da atividade; string = só os deste equipamento */ equipamentoId?: string;
  nomeEquipamento?: (id: string) => string | null;
}) {
  // Quem só consulta a OS (OS › Visualizar, o Auxiliar) vê a lista: o catálogo e o lançamento o servidor recusa
  const podeGravar = usePodeGravar();
  const so = x.bloqueada || !podeGravar;
  const todos = x.materiais ?? [];
  const lista = equipamentoId === undefined ? todos : todos.filter((m) => m.equipamentoId === equipamentoId);
  const [aberto, setAberto] = useState<MaterialTela | "novo" | null>(null);
  // O lançado sem sinal ainda não traz a unidade de uso (vem do servidor): o catálogo do aparelho diz qual é
  const catalogo = useCatalogo(lista.some((m) => m.pendente && m.produtoId && !m.unidadeUso));
  const usoDe = (m: MaterialTela) => (m.unidadeUso ? m : catalogo?.find((p) => p.id === m.produtoId));
  return (
    <section className="space-y-2" data-materiais={equipamentoId ?? "atividade"}>
      {/* g2-24: o cabeçalho das abas (sem o ícone de enfeite, o (i) à direita); g2-25: o (i) curto */}
      <CabecalhoSecao titulo="Materiais usados" dica={DICA_MATERIAIS}
        contagem={lista.length > 0 && <span data-contagem-materiais>{lista.length}</span>} />

      {equipamentoId === undefined && <MateriaisDoEscritorio lista={x.doEscritorio} />}
      {lista.length > 0 && (
        <ul className="rounded-card border border-surface-border bg-white divide-y divide-surface-border">
          {lista.map((m) => {
            const pode = !so && m.meu;
            const equip = equipamentoId === undefined && m.equipamentoId ? nomeEquipamento?.(m.equipamentoId) : null;
            return (
              <li key={m.clientId}>
                <button type="button" disabled={!pode} onClick={() => setAberto(m)} data-material={m.clientId} data-pendente={m.pendente || undefined}
                  className="w-full text-left px-3 py-3 flex items-center gap-3 disabled:cursor-default active:bg-surface-alt touch-target">
                  <span className="min-w-0 flex-1">
                    <span className="block font-semibold text-ink truncate">{m.descricao}</span>
                    <span className="block text-xs text-ink-muted truncate">{[equip, m.doCliente && "Do cliente", !m.meu && m.criadoPor, m.pendente && "no celular"].filter(Boolean).join(" · ")}</span>
                  </span>
                  <span className="text-base font-bold text-ink tabular-nums shrink-0" data-qtd>{textoQuantidade(m.quantidade, m.unidade, usoDe(m))}</span>
                  {pode && <ChevronRight className="w-5 h-5 text-ink-subtle shrink-0" />}
                </button>
              </li>
            );
          })}
        </ul>
      )}
      {!so && (
        <button type="button" onClick={() => setAberto("novo")} data-novo-material
          className="w-full rounded-card border border-surface-border bg-white text-ink py-3 text-sm font-semibold inline-flex items-center justify-center gap-2 touch-target active:bg-surface-alt">
          <Plus className="w-5 h-5 text-primary-700" aria-hidden /> Adicionar material
        </button>
      )}
      {r && <BotaoPedirMaterial r={r} x={x} registrar={registrar} aoPedir={aoPedir} />}
      {aberto && <ModalMaterial x={x} registrar={registrar} linha={aberto === "novo" ? null : aberto} equipamentoId={equipamentoId} onFechar={() => setAberto(null)} />}
    </section>
  );
}

/**
 * A17: "Do cliente" — o material era do cliente (não baixa estoque). Botão de alternar, o escolhido em neutro (borda
 * escura, fundo cinza claro), como o OK / Atenção do checklist.
 */
export function BotaoDoCliente({ ativo, onTrocar, chave, compacto = false }: { ativo: boolean; onTrocar: () => void; chave: string; compacto?: boolean }) {
  return (
    <button type="button" onClick={onTrocar} aria-pressed={ativo} data-do-cliente={chave}
      className={cn("inline-flex items-center gap-1.5 rounded-card border font-semibold touch-target",
        compacto ? "min-h-[36px] px-2 text-xs" : "min-h-[44px] px-3 text-sm",
        ativo ? "border-ink bg-surface-alt text-ink" : "border-surface-border bg-white text-ink-muted")}>
      {ativo && <Check className={compacto ? "w-3.5 h-3.5" : "w-4 h-4"} aria-hidden />} Do cliente
    </button>
  );
}

/** g2-14: o mesmo rótulo do serviço extra e das fotos ("Split Sala 101 · VR-01") */
const rotuloEquip = rotuloCurtoEquipamento;

/**
 * D5 — o saldo para este uso: o do catálogo guardado + o separado para esta OS − o que o aparelho lançou deste produto e
 * ainda não enviou. `jaNoEstoque` = o que a linha corrigida já tirou do estoque (o aviso olha só a diferença).
 * null = material avulso, produto que não controla estoque, Estoque desligado ou catálogo antigo.
 */
export function saldoDoUso(x: ExecucaoTela, catalogo: ProdutoCatalogo[] | null, linha: MaterialTela | null, produto: ProdutoCatalogo | null) {
  const produtoId = linha?.produtoId ?? produto?.id ?? null;
  if (!produtoId) return null;
  const doCatalogo = produto?.id === produtoId ? produto : catalogo?.find((p) => p.id === produtoId);
  const separado = x.separado?.[produtoId] ?? 0;
  const pendentes = (x.materiais ?? []).filter((m) => m.produtoId === produtoId && m.pendente && !m.id && m.clientId !== linha?.clientId)
    .reduce((t, m) => t + m.quantidade, 0);
  const disponivel = disponivelParaUso(doCatalogo?.saldo, separado, pendentes);
  if (disponivel == null) return null;
  return { disponivel, separado, jaNoEstoque: linha?.id ? linha.quantidade : 0 };
}

/** Escolher no catálogo (ou descrever) → quantidade → equipamento. Grava no aparelho. */
export function ModalMaterial({ x, registrar, linha, equipamentoId, onFechar }: {
  x: ExecucaoTela; registrar: Registrar; linha: MaterialTela | null; equipamentoId?: string; onFechar: () => void;
}) {
  const atividadeId = x.atividade.id;
  // O catálogo também na correção de um material do catálogo: é dele que vem o saldo (D5)
  const catalogo = useCatalogo(!linha || !!linha.produtoId);
  const [busca, setBusca] = useState("");
  const [produto, setProduto] = useState<ProdutoCatalogo | null>(null);
  const [avulso, setAvulso] = useState(false);
  const [descricao, setDescricao] = useState("");
  const [unidade, setUnidade] = useState("un");
  const [qtd, setQtd] = useState(linha ? String(linha.quantidade).replace(".", ",") : "1");
  const [equip, setEquip] = useState<string>(linha ? (linha.equipamentoId ?? "") : (equipamentoId
    // 23/12: com um equipamento só na OS, o material é dele (dá para trocar para "Geral da OS")
    ?? (x.equipamentos.length === 1 ? x.equipamentos[0].equipamento.id : "")));
  // A17: o material era do cliente (não baixa estoque nem é cobrado)
  const [doCliente, setDoCliente] = useState(!!linha?.doCliente);
  const [gravando, setGravando] = useState(false);
  const achados = useMemo(() => buscarNoCatalogo(catalogo ?? [], busca), [catalogo, busca]);
  // Sem nada digitado, a lista é o que está no veículo (um toque para escolher)
  const noVeiculo = useMemo(() => (busca.trim() ? [] : estoqueDoVeiculo(catalogo ?? [])), [catalogo, busca]);
  const lista = busca.trim() ? achados : noVeiculo;
  const escolhido = !!linha || !!produto || (avulso && descricao.trim().length >= 2);
  const n = lerNumero(qtd);
  const qtdOk = n !== null && Number.isFinite(n) && n > 0 && n <= QTD_MAX;
  const saldo = saldoDoUso(x, catalogo, linha, produto);
  const unid = linha?.unidade ?? produto?.unidade ?? (unidade || "un");
  // Do cliente: não sai do estoque, então não há saldo a avisar
  // Unidade de uso do cadastro: a linha lançada traz a dela; a nova, a do catálogo
  const comUso = linha?.unidadeUso ? linha : produto ?? catalogo?.find((p) => p.id === linha?.produtoId) ?? null;
  const uso = usoDoProduto({ ...comUso, unidade: unid });
  const campo = useQuantidadeUso(uso, qtd, setQtd);
  const aviso = qtdOk && saldo && !doCliente ? avisoSemSaldo(arred(n! - saldo.jaNoEstoque), saldo.disponivel, unid, comUso) : null;
  // O que o escritório já baixou desta OS, lançado de novo em campo, sairia duas vezes do estoque
  const avisoEscritorio = !linha && !doCliente ? avisoDoEscritorio(x.doEscritorio, produto?.id) : null;
  // A17: o − e o + andam de meio em meio nas unidades contínuas (L, m, kg…) e de um em um nas outras
  const passo = (d: 1 | -1) => setQtd(mostrarNumero(andarQuantidade(Number.isFinite(n ?? NaN) ? n ?? 0 : 0, unid, comUso, d)));
  const rotuloPasso = String(passoDaUnidade(uso?.unidadeUso ?? unid)).replace(".", ",");
  // Ao escolher, a quantidade começa em 1 da unidade em que se digita (1 m, não 1 kg de tubo)
  const escolher = (p: ProdutoCatalogo) => { setProduto(p); if (usoDoProduto(p)) setQtd(mostrarNumero(quantidadeInicial(p.unidade, p))); };

  async function salvar() {
    if (!escolhido || !qtdOk) return;
    setGravando(true);
    try {
      await registrar([{
        tipo: "material", atividadeId,
        dados: {
          clientId: linha?.clientId ?? novoClientId(), quantidade: arred(n!), equipamentoId: equip || null,
          ...((linha ? doCliente !== !!linha.doCliente : doCliente) && { doCliente }),
          ...(linha ? {} : produto
            // O nome e a unidade vão junto para o aparelho mostrar já (o servidor usa os do cadastro)
            ? { produtoId: produto.id, descricao: produto.nome.slice(0, 160), unidade: produto.unidade.slice(0, 12) }
            : { produtoId: null, descricao: descricao.trim(), unidade: unidade.trim() || "un" }),
        },
      }]);
      toast(`${linha ? "Quantidade corrigida." : "Material lançado."}${aviso ? " O escritório será avisado do estoque negativo." : ""}`);
      onFechar();
    } finally { setGravando(false); }
  }
  async function remover() {
    if (!linha) return;
    const fim = "Sai desta OS; para voltar, lance de novo.";
    const okExcluir = await confirmar({ titulo: "Excluir material?", mensagem: `${linha.descricao} · ${textoQuantidade(linha.quantidade, linha.unidade, comUso)}. ${fim}`, perigo: true, confirmarTexto: "Excluir" });
    if (!okExcluir) return;
    await registrar([{ tipo: "materialRemover", atividadeId, dados: linha.id && !linha.pendente ? { id: linha.id } : { clientId: linha.clientId } }]);
    toast("Material excluído.");
    onFechar();
  }

  return (
    <Modal aberto titulo={linha ? "Material usado" : "Adicionar material"} onFechar={onFechar}>
      <div className="space-y-4" data-modal-material>
        {!escolhido && !avulso && (
          <div className="space-y-3">
            <div className="relative">
              <Search className="w-5 h-5 absolute left-3 top-1/2 -translate-y-1/2 text-ink-subtle" />
              <input value={busca} onChange={(e) => setBusca(e.target.value)} autoFocus placeholder="Nome ou código" aria-label="Pesquisar no catálogo" data-busca-material
                className="w-full rounded-card border border-surface-border pl-10 pr-3 py-3.5 text-base" />
            </div>
            {catalogo === null && <p className="text-sm text-ink-muted">Carregando o catálogo…</p>}
            {catalogo !== null && !catalogo.length && <PrimeiraVez compacto frase="Catálogo indisponível no celular." texto="Abra com sinal uma vez ou descreva o material." data-catalogo-vazio />}
            {busca.trim() && catalogo !== null && !achados.length && <SemResultado compacto busca={busca.trim()} rotulo="Limpar pesquisa" onLimpar={() => setBusca("")} />}
            {noVeiculo.length > 0 && <p className="text-xs font-semibold uppercase tracking-wide text-ink-muted" data-titulo-no-veiculo>No veículo</p>}
            <ul className="divide-y divide-surface-border max-h-[45vh] overflow-y-auto" data-resultados-material>
              {lista.map((p) => (
                <li key={p.id}>
                  <button type="button" onClick={() => escolher(p)} data-produto={p.id} className="w-full text-left py-3 flex items-center gap-3 active:bg-surface-alt touch-target">
                    <span className="min-w-0 flex-1">
                      <span className="block font-semibold text-ink">{p.nome}</span>
                      <span className="block text-xs text-ink-muted">{[p.codigo != null && `Cód. ${p.codigo}`, p.unidade].filter(Boolean).join(" · ")}</span>
                      {!busca.trim() && typeof p.saldo === "number" && <span className="block text-xs text-ink-muted tabular-nums" data-saldo-veiculo>{textoQuantidade(p.saldo, p.unidade, p)} no veículo</span>}
                    </span>
                    <ChevronRight className="w-5 h-5 text-ink-subtle shrink-0" />
                  </button>
                </li>
              ))}
            </ul>
            <button type="button" onClick={() => { setAvulso(true); setDescricao(busca.trim()); }} data-material-avulso className="w-full py-3 text-sm font-semibold text-primary-700 touch-target">
              Não está no catálogo
            </button>
          </div>
        )}
        {avulso && !produto && !linha && (
          <div className="grid grid-cols-[1fr_6rem] gap-2">
            <label className="block space-y-1">
              <span className="text-sm font-semibold text-ink">Material</span>
              <input value={descricao} onChange={(e) => setDescricao(e.target.value)} maxLength={160} aria-label="Descrição do material" data-descricao-material
                className="w-full rounded-card border border-surface-border px-3 py-3 text-base" />
            </label>
            <label className="block space-y-1">
              <span className="text-sm font-semibold text-ink">Unidade</span>
              <input value={unidade} onChange={(e) => setUnidade(e.target.value)} maxLength={12} aria-label="Unidade" className="w-full rounded-card border border-surface-border px-3 py-3 text-base" />
            </label>
          </div>
        )}
        {escolhido && (
          <>
            <div className="rounded-card bg-surface-alt border border-surface-border px-3 py-2.5 flex items-center justify-between gap-2" data-material-escolhido>
              <span className="font-semibold text-ink">{linha?.descricao ?? produto?.nome ?? descricao}</span>
              {!linha && <button type="button" onClick={() => { setProduto(null); setAvulso(false); }} className="shrink-0 whitespace-nowrap text-sm font-semibold text-primary-700 px-2 touch-target">Trocar</button>}
            </div>
            <div className="space-y-1">
              <span className="text-sm font-semibold text-ink">Quantidade ({uso?.unidadeUso ?? unid})</span>
              <div className="flex items-stretch gap-2">
                <button type="button" onClick={() => passo(-1)} aria-label={`Menos ${rotuloPasso}`} className="w-16 rounded-card border border-surface-border bg-white inline-flex items-center justify-center touch-target"><Minus className="w-6 h-6" /></button>
                <input value={campo.texto} onChange={(e) => campo.mudar(e.target.value)} inputMode="decimal" aria-label="Quantidade" data-qtd-material
                  className={cn("flex-1 min-w-0 rounded-card border px-3 py-3 text-center text-2xl font-bold tabular-nums", qtdOk ? "border-surface-border" : "border-atrasado")} />
                <button type="button" onClick={() => passo(1)} aria-label={`Mais ${rotuloPasso}`} className="w-16 rounded-card border border-surface-border bg-white inline-flex items-center justify-center touch-target"><Plus className="w-6 h-6" /></button>
              </div>
              {uso && qtdOk && <p><EmEstoque uso={uso} estoque={n} /></p>}
              <BotaoDoCliente ativo={doCliente} onTrocar={() => setDoCliente((v) => !v)} chave="material" />
              {!qtdOk && <p className="text-xs text-atrasado-texto" data-qtd-invalida>Informe uma quantidade maior que zero.</p>}
              {saldo && !aviso && <p className="text-sm text-ink-muted" data-saldo-material>{textoSaldo(saldo.disponivel, saldo.separado, unid, comUso)}</p>}
              {avisoEscritorio && <p className="rounded-card bg-surface-alt border border-surface-border text-ink px-3 py-2 text-sm font-semibold" role="status" data-aviso-escritorio>{avisoEscritorio}</p>}
              {aviso && <p className="rounded-card bg-surface-alt border border-surface-border text-ink px-3 py-2 text-sm font-semibold" role="status" data-aviso-sem-saldo>{aviso}</p>}
            </div>
            {x.equipamentos.length > 0 && (
              <label className="block space-y-1">
                <span className="text-sm font-semibold text-ink">Equipamento</span>
                <select value={equip} onChange={(e) => setEquip(e.target.value)} aria-label="Equipamento do material" data-equipamento-material
                  className="w-full rounded-card border border-surface-border bg-white px-3 py-3 text-base">
                  <option value="">Geral da OS</option>
                  {x.equipamentos.map((e) => <option key={e.equipamento.id} value={e.equipamento.id}>{rotuloEquip(e.equipamento)}</option>)}
                </select>
              </label>
            )}
            <button type="button" disabled={!qtdOk || gravando} onClick={salvar} data-salvar-material
              className="w-full rounded-card bg-primary-600 text-white py-4 text-base font-bold disabled:opacity-40 touch-target">{linha ? "Salvar" : "Lançar"}</button>
            {linha && (
              <button type="button" onClick={remover} data-remover-material className="w-full inline-flex items-center justify-center gap-1.5 text-sm font-semibold text-atrasado py-2 touch-target">
                <Trash2 className="w-4 h-4" /> Excluir
              </button>
            )}
          </>
        )}
      </div>
    </Modal>
  );
}
