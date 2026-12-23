"use client";

import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { DollarSign, History, Tag, Undo2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Modal } from "@/components/ui/modal";
import { FormField } from "@/components/ui/form-field";
import { Select } from "@/components/ui/select";
import { Input } from "@/components/ui/input";
import { confirmar, toast } from "@/components/ui/avisos";
import { usePermissoes } from "@/components/providers/permissoes-provider";
import { useSelecaoMassa } from "@/components/acoes-massa/selecao";
import { usePainelGaveta } from "@/components/ui/drawer";
import { cn, formatarMoeda } from "@/lib/utils";
import { hrefEtiquetasProduto, MAX_ETIQUETAS_PRODUTO } from "@/lib/produtos/etiqueta";
import type { TipoReajuste } from "@/lib/produtos/reajuste";
import { PrimeiraVez, ErroAoCarregar } from "@/components/ui/sem-dado";

/**
 * Frente F (item 4): as ações próprias da lista de produtos.
 *  - Etiqueta: na linha (um produto) e no lote; abre a impressão em outra aba.
 *  - Atualizar preço de venda (lote): percentual, valor em R$ ou um preço só, com prévia e "Desfazer".
 *  - Reajustes de preço: os últimos lotes, com quem fez e o "Desfazer".
 */

const BOTAO_BARRA = "shrink-0 inline-flex items-center gap-1.5 rounded-lg border border-surface-border bg-white hover:bg-surface-page px-3 py-1.5 text-sm font-medium whitespace-nowrap";
const abrirEtiquetas = (ids: string[]) => window.open(hrefEtiquetasProduto(ids), "_blank", "noopener");

/** Na linha: a etiqueta deste produto */
export function EtiquetaDaLinha({ id, nome }: { id: string; nome: string }) {
  return (
    <button type="button" onClick={() => abrirEtiquetas([id])} data-etiqueta-linha={id}
      className="p-1.5 text-ink-muted hover:text-primary-600 hover:bg-primary-50 rounded" title="Gerar etiqueta" aria-label={`Gerar etiqueta de ${nome}`}>
      <Tag className="w-4 h-4" />
    </button>
  );
}

/** No lote: a etiqueta dos selecionados */
export function EtiquetaDoLote() {
  const sel = useSelecaoMassa();
  const ids = [...sel.selecionados];
  return (
    <button type="button" className={BOTAO_BARRA} data-acao-massa="etiqueta"
      onClick={() => {
        if (ids.length > MAX_ETIQUETAS_PRODUTO) toast(`A etiqueta sai para os primeiros ${MAX_ETIQUETAS_PRODUTO} produtos (o máximo por impressão).`, "info");
        abrirEtiquetas(ids);
      }}>
      <Tag className="w-4 h-4" /> Etiqueta
    </button>
  );
}

interface Linha { produtoId: string; nome: string; codigo: number | null; antes: number | null; depois: number | null; motivo?: string }
interface Calculo { mudam: Linha[]; ficam: Linha[]; naoEncontrados: number; reajusteId?: string }

type Como = "MAIS_PCT" | "MENOS_PCT" | "MAIS_RS" | "MENOS_RS" | "DEFINIR";
const COMO: { id: Como; rotulo: string; campo: string }[] = [
  { id: "MAIS_PCT", rotulo: "Aumentar em %", campo: "Percentual (%)" },
  { id: "MENOS_PCT", rotulo: "Diminuir em %", campo: "Percentual (%)" },
  { id: "MAIS_RS", rotulo: "Somar valor em R$", campo: "Valor (R$)" },
  { id: "MENOS_RS", rotulo: "Subtrair valor em R$", campo: "Valor (R$)" },
  { id: "DEFINIR", rotulo: "Definir o mesmo preço para todos", campo: "Preço de venda (R$)" },
];
/** A escolha da tela → tipo e valor da API (diminuir/subtrair vão negativos) */
export function tipoEValor(como: Como, digitado: string): { tipo: TipoReajuste; valor: number } | null {
  const n = Number(digitado.replace(/\./g, "").replace(",", "."));
  if (!digitado.trim() || !Number.isFinite(n) || n < 0) return null;
  if (como === "DEFINIR") return { tipo: "DEFINIR", valor: n };
  if (n === 0) return null;
  const sinal = como === "MENOS_PCT" || como === "MENOS_RS" ? -1 : 1;
  return { tipo: como.endsWith("PCT") ? "PERCENTUAL" : "VALOR", valor: sinal * n };
}

const preco = (v: number | null) => (v == null ? "—" : formatarMoeda(v));
const MSG_SEM_MUDANCA = "Nenhum preço muda com esse reajuste.";

/** No lote: "Atualizar preço de venda" */
export function ReajustePrecoDoLote({ recarregar }: { recarregar: () => void }) {
  const sel = useSelecaoMassa();
  const { pode } = usePermissoes();
  // A janela sai da barra (que é fixa e deslocada): vai para o painel da gaveta, como a confirmação das outras ações
  const painel = usePainelGaveta();
  const [aberto, setAberto] = useState(false);
  const [como, setComo] = useState<Como>("MAIS_PCT");
  const [valor, setValor] = useState("");
  const [motivo, setMotivo] = useState("");
  const [previa, setPrevia] = useState<Calculo | null>(null);
  const [erro, setErro] = useState("");
  const [ocupado, setOcupado] = useState(false);
  const [feito, setFeito] = useState<{ id: string; n: number } | null>(null);
  const ids = [...sel.selecionados];
  const tv = tipoEValor(como, valor);

  // Prévia ao vivo (o servidor calcula com os preços de agora; só os produtos da empresa)
  useEffect(() => {
    if (!aberto || feito) return;
    setPrevia(null); setErro("");
    if (!tv) return;
    const t = setTimeout(async () => {
      const r = await fetch("/api/produtos/reajustes-preco", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ids, ...tv, previa: true }) }).catch(() => null);
      const d = await r?.json().catch(() => null);
      if (!r?.ok) { setErro(d?.erro ?? "Não foi possível calcular a prévia. Tente de novo."); return; }
      setPrevia(d);
    }, 350);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [aberto, como, valor, feito, ids.join(",")]);

  if (!pode("configuracoes", "gerenciar")) return null;

  function abrir() { setComo("MAIS_PCT"); setValor(""); setMotivo(""); setPrevia(null); setErro(""); setFeito(null); setAberto(true); }
  function fechar() { setAberto(false); if (feito) { sel.limpar(); recarregar(); } }

  async function aplicar() {
    if (!tv || !previa?.mudam.length) return;
    setOcupado(true); setErro("");
    try {
      const r = await fetch("/api/produtos/reajustes-preco", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ids, ...tv, motivo }) });
      const d = await r.json().catch(() => null);
      if (!r.ok) { setErro(d?.erro ?? "Não foi possível atualizar os preços. Tente de novo."); return; }
      setFeito({ id: d.reajusteId, n: d.mudam.length });
      recarregar();
    } catch { setErro("Sem conexão: nada foi alterado. Tente de novo."); } finally { setOcupado(false); }
  }

  async function desfazer() {
    if (!feito) return;
    setOcupado(true);
    const msg = await desfazerReajuste(feito.id);
    setOcupado(false);
    if (msg) { toast(msg); setFeito(null); setAberto(false); sel.limpar(); recarregar(); }
  }

  const campo = COMO.find((c) => c.id === como)!;
  return (
    <>
      <button type="button" onClick={abrir} className={BOTAO_BARRA} data-acao-massa="atualizar-preco">
        <DollarSign className="w-4 h-4" /> Atualizar preço de venda
      </button>
      {aberto && createPortal(<Modal aberto={aberto} onFechar={fechar} titulo="Atualizar preço de venda" tamanho="lg">
        {feito ? (
          <div className="space-y-4" data-reajuste-feito>
            <p className="text-sm">Preço de venda atualizado em <strong>{feito.n}</strong> {feito.n === 1 ? "produto" : "produtos"}. Fica no histórico em “Reajustes de preço”.</p>
            <div className="flex justify-end gap-2">
              <Button type="button" variant="secondary" onClick={() => void desfazer()} loading={ocupado} data-desfazer-reajuste><Undo2 className="w-4 h-4" /> Desfazer</Button>
              <Button type="button" onClick={fechar}>Concluir</Button>
            </div>
          </div>
        ) : (
          <div className="space-y-4" data-form-reajuste>
            <p className="text-sm text-ink-muted">{ids.length} {ids.length === 1 ? "produto selecionado" : "produtos selecionados"}. Muda o preço de venda do cadastro; orçamentos e OS já feitos ficam como estão.</p>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <FormField label="Como mudar" required>
                <Select value={como} onChange={(e) => setComo(e.target.value as Como)} data-reajuste-como>
                  {COMO.map((c) => <option key={c.id} value={c.id}>{c.rotulo}</option>)}
                </Select>
              </FormField>
              <FormField label={campo.campo} required>
                <Input inputMode="decimal" value={valor} onChange={(e) => setValor(e.target.value)} placeholder={como.endsWith("PCT") ? "Ex.: 10" : "Ex.: 49,90"} data-reajuste-valor />
              </FormField>
            </div>
            <FormField label="Motivo (opcional)">
              <Input value={motivo} onChange={(e) => setMotivo(e.target.value)} maxLength={200} placeholder="Ex.: reajuste do fornecedor de janeiro" data-reajuste-motivo />
            </FormField>
            {previa && (
              <div className="border border-surface-border rounded-lg overflow-hidden" data-previa-reajuste>
                <p className="text-xs font-semibold text-ink-muted uppercase tracking-wider px-3 py-2 bg-surface-page border-b border-surface-border">
                  Prévia: {previa.mudam.length} {previa.mudam.length === 1 ? "muda" : "mudam"}{previa.ficam.length ? ` · ${previa.ficam.length} ${previa.ficam.length === 1 ? "fica" : "ficam"} como está` : ""}
                </p>
                <ul className="max-h-56 overflow-y-auto divide-y divide-surface-linha text-sm">
                  {previa.mudam.slice(0, 50).map((l) => (
                    <li key={l.produtoId} className="flex items-center justify-between gap-3 px-3 py-1.5" data-previa-linha={l.produtoId}>
                      <span className="truncate">{l.nome}</span>
                      <span className="tabular-nums whitespace-nowrap text-ink-muted">{preco(l.antes)} → <strong className="text-ink">{preco(l.depois)}</strong></span>
                    </li>
                  ))}
                  {previa.ficam.slice(0, 20).map((l) => (
                    <li key={l.produtoId} className="flex items-center justify-between gap-3 px-3 py-1.5 text-ink-muted" data-previa-fica={l.produtoId}>
                      <span className="truncate">{l.nome}</span><span className="text-xs text-right">{l.motivo}</span>
                    </li>
                  ))}
                </ul>
                {previa.mudam.length > 50 && <p className="text-xs text-ink-muted px-3 py-1.5 border-t border-surface-border">E mais {previa.mudam.length - 50}.</p>}
              </div>
            )}
            {previa && !previa.mudam.length && <p className="text-sm text-atencao-texto">{MSG_SEM_MUDANCA}</p>}
            {erro && <p className="text-sm text-atrasado" role="alert">{erro}</p>}
            <div className="flex justify-end gap-2">
              <Button type="button" variant="secondary" onClick={fechar}>Cancelar</Button>
              <Button type="button" onClick={() => void aplicar()} loading={ocupado} disabled={!previa?.mudam.length} data-aplicar-reajuste>
                {previa?.mudam.length ? `Atualizar ${previa.mudam.length} ${previa.mudam.length === 1 ? "preço" : "preços"}` : "Atualizar preços"}
              </Button>
            </div>
          </div>
        )}
      </Modal>, painel ?? document.body)}
    </>
  );
}

/** Desfaz e devolve a mensagem do resultado (null = não desfez; o erro já foi avisado) */
async function desfazerReajuste(id: string): Promise<string | null> {
  const r = await fetch(`/api/produtos/reajustes-preco/${id}/desfazer`, { method: "POST" }).catch(() => null);
  const d = await r?.json().catch(() => null);
  if (!r?.ok) { toast(d?.erro ?? "Não foi possível desfazer. Tente de novo.", "erro"); return null; }
  const base = `Reajuste desfeito: ${d.voltaram} ${d.voltaram === 1 ? "preço voltou" : "preços voltaram"}.`;
  return d.mantidos ? `${base} ${d.mantidos} ${d.mantidos === 1 ? "ficou" : "ficaram"} como está (mudou depois do reajuste).` : base;
}

interface ReajusteTela { id: string; criadoEm: string; texto: string; motivo: string | null; produtos: number; usuario: string | null; desfeitoEm: string | null; desfeitoPor: string | null }

/** Acima da lista: "Reajustes de preço" (o histórico, com Desfazer) */
export function HistoricoReajustes({ recarregar }: { recarregar: () => void }) {
  const { pode } = usePermissoes();
  const [aberto, setAberto] = useState(false);
  const [lista, setLista] = useState<ReajusteTela[] | null>(null);
  const [erro, setErro] = useState("");
  const [ocupado, setOcupado] = useState<string | null>(null);
  async function carregar() {
    setErro("");
    const r = await fetch("/api/produtos/reajustes-preco", { cache: "no-store" }).catch(() => null);
    const d = await r?.json().catch(() => null);
    if (!r?.ok || !Array.isArray(d)) { setErro(d?.erro ?? "Não foi possível carregar os reajustes. Tente de novo."); return; }
    setLista(d);
  }
  useEffect(() => { if (aberto) void carregar(); }, [aberto]);
  if (!pode("configuracoes", "gerenciar")) return null;

  async function desfazer(r: ReajusteTela) {
    const ok = await confirmar({ titulo: "Desfazer reajuste", mensagem: `Os produtos voltam ao preço de antes (${r.texto}). Quem mudou de preço depois fica como está.`, confirmarTexto: "Desfazer" });
    if (!ok) return;
    setOcupado(r.id);
    const msg = await desfazerReajuste(r.id);
    setOcupado(null);
    if (msg) { toast(msg); recarregar(); void carregar(); }
  }

  const data = (iso: string) => new Date(iso).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" });
  return (
    <div className="flex justify-end -mt-1 mb-2">
      <button type="button" onClick={() => setAberto(true)} className="inline-flex items-center gap-1.5 text-sm text-acento hover:text-acento-hover" data-abrir-reajustes>
        <History className="w-4 h-4" aria-hidden /> Reajustes de preço
      </button>
      <Modal aberto={aberto} onFechar={() => setAberto(false)} titulo="Reajustes de preço" tamanho="lg">
        <div data-lista-reajustes>
          {erro && (lista ? <p role="alert" className="text-sm text-atrasado-texto">{erro}</p> : <ErroAoCarregar compacto oque="os reajustes" motivo={erro} onTentar={() => void carregar()} />)}
          {!erro && !lista && <p className="text-sm text-ink-muted">Carregando…</p>}
          {lista && !lista.length && <PrimeiraVez compacto frase="Nenhum reajuste feito." texto="O reajuste sai da seleção de produtos na lista, em Atualizar preço de venda." />}
          {lista && lista.length > 0 && (
            <ul className="divide-y divide-surface-linha">
              {lista.map((r) => (
                <li key={r.id} className="py-2.5 flex items-start justify-between gap-3" data-reajuste={r.id}>
                  <div className="min-w-0 text-sm">
                    <p className={cn("font-medium", r.desfeitoEm && "line-through text-ink-muted")}>{r.texto} · {r.produtos} {r.produtos === 1 ? "produto" : "produtos"}</p>
                    <p className="text-xs text-ink-muted">{data(r.criadoEm)}{r.usuario ? ` · ${r.usuario}` : ""}{r.motivo ? ` · ${r.motivo}` : ""}</p>
                    {r.desfeitoEm && <p className="text-xs text-ink-muted">Desfeito em {data(r.desfeitoEm)}{r.desfeitoPor ? ` por ${r.desfeitoPor}` : ""}</p>}
                  </div>
                  {!r.desfeitoEm && (
                    <Button type="button" size="sm" variant="secondary" loading={ocupado === r.id} onClick={() => void desfazer(r)} data-desfazer={r.id}>
                      <Undo2 className="w-4 h-4" /> Desfazer
                    </Button>
                  )}
                </li>
              ))}
            </ul>
          )}
        </div>
      </Modal>
    </div>
  );
}

