"use client";

import { useEffect, useMemo, useState } from "react";
import { Undo2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Drawer } from "@/components/ui/drawer";
import { Modal } from "@/components/ui/modal";
import { FormField } from "@/components/ui/form-field";
import { Select } from "@/components/ui/select";
import { Input } from "@/components/ui/input";
import { confirmar, toast } from "@/components/ui/avisos";
import { usePermissoes } from "@/components/providers/permissoes-provider";
import { cn, formatarMoeda } from "@/lib/utils";
import { podeVerCustoDeCompra } from "@/lib/estoque/custo-acesso";
import { arred2, margemSobreVenda, precoPorMargem } from "@/lib/estoque/preco";
import { hrefEtiquetasProduto, MAX_ETIQUETAS_PRODUTO } from "@/lib/produtos/etiqueta";
import { ARREDONDAMENTOS, LABEL_ARREDONDAMENTO, type Arredondamento, type TipoReajuste } from "@/lib/produtos/reajuste";
import { PrimeiraVez, ErroAoCarregar } from "@/components/ui/sem-dado";
import { numeroDigitado } from "@/lib/forms/erros";
import { FUSO_OPERACAO } from "@/lib/fuso";

/**
 * Frente F (item 4): as ações próprias da lista de produtos.
 *  - Etiqueta: na linha (um produto) e no lote; abre a impressão em outra aba.
 *  - Atualizar preço de venda (lote), em tela cheia: percentual, margem, valor em R$ ou um preço só, com arredondamento e
 *    ajuste da margem ou do preço linha a linha; tem "Desfazer".
 *  - Reajustes de preço: os últimos lotes, com quem fez e o "Desfazer".
 */

/** A impressão das etiquetas dos produtos, em outra aba */
export function abrirEtiquetas(ids: string[]) {
  if (ids.length > MAX_ETIQUETAS_PRODUTO) toast(`A etiqueta sai para os primeiros ${MAX_ETIQUETAS_PRODUTO} produtos (o máximo por impressão).`, "info");
  window.open(hrefEtiquetasProduto(ids), "_blank", "noopener");
}

interface Linha { produtoId: string; nome: string; codigo: string | number | null; antes: number | null; depois: number | null; custo?: number | null; motivo?: string }
interface Calculo { mudam: Linha[]; ficam: Linha[]; naoEncontrados: number; reajusteId?: string }

type Como = "MAIS_PCT" | "MENOS_PCT" | "MAIS_RS" | "MENOS_RS" | "MARGEM" | "DEFINIR";
const COMO: { id: Como; rotulo: string; campo: string }[] = [
  { id: "MAIS_PCT", rotulo: "Aumentar em %", campo: "Percentual (%)" },
  { id: "MENOS_PCT", rotulo: "Diminuir em %", campo: "Percentual (%)" },
  { id: "MARGEM", rotulo: "Margem sobre a venda", campo: "Margem (%)" },
  { id: "MAIS_RS", rotulo: "Somar valor em R$", campo: "Valor (R$)" },
  { id: "MENOS_RS", rotulo: "Subtrair valor em R$", campo: "Valor (R$)" },
  { id: "DEFINIR", rotulo: "Definir o mesmo preço para todos", campo: "Preço de venda (R$)" },
];
/** O número digitado em português ("1.234,50"); vazio ou inválido = null */
const lerNumero = (t: string) => { const n = numeroDigitado(t); return n != null && n >= 0 ? n : null; };
/** A escolha da tela → tipo e valor da API (diminuir/subtrair vão negativos) */
export function tipoEValor(como: Como, digitado: string): { tipo: TipoReajuste; valor: number } | null {
  const n = lerNumero(digitado);
  if (n == null) return null;
  if (como === "DEFINIR" || como === "MARGEM") return { tipo: como, valor: n };
  if (n === 0) return null;
  const sinal = como === "MENOS_PCT" || como === "MENOS_RS" ? -1 : 1;
  return { tipo: como.endsWith("PCT") ? "PERCENTUAL" : "VALOR", valor: sinal * n };
}

const preco = (v: number | null) => (v == null ? "—" : formatarMoeda(v));
const numeroBR = (v: number, casas = 2) => v.toLocaleString("pt-BR", { minimumFractionDigits: casas, maximumFractionDigits: casas, useGrouping: false });
const porcento = (v: number | null) => (v == null ? "—" : `${numeroBR(v, 1)}%`);
const LINHAS_POR_VEZ = 100;
/** O digitado numa linha: o texto do campo e o preço que ele dá (vazio ou inválido = vale a conta para todos) */
interface Ajuste { preco: number | undefined; campo: "margem" | "preco"; texto: string }

/** "Atualizar preço de venda" dos produtos escolhidos: tela cheia com a conta para todos e o ajuste linha a linha */
export function ReajustePrecoDoLote({ ids, onFechar, limpar, recarregar }: { ids: string[]; onFechar: () => void; limpar: () => void; recarregar: () => void }) {
  const { pode } = usePermissoes();
  const veCusto = podeVerCustoDeCompra(pode);
  const [como, setComo] = useState<Como>("MAIS_PCT");
  const [valor, setValor] = useState("");
  const [arredondar, setArredondar] = useState<Arredondamento>("NENHUM");
  const [motivo, setMotivo] = useState("");
  const [previa, setPrevia] = useState<Calculo | null>(null);
  const [ajustes, setAjustes] = useState<Record<string, Ajuste>>({});
  const [mostrar, setMostrar] = useState(LINHAS_POR_VEZ);
  const [erro, setErro] = useState("");
  const [ocupado, setOcupado] = useState(false);
  const [feito, setFeito] = useState<{ id: string; n: number } | null>(null);
  // Sem conta para todos, a tabela abre com os preços de agora, para digitar linha a linha
  const conta = { ...(tipoEValor(como, valor) ?? { tipo: "INDIVIDUAL" as const, valor: 0 }), ...(arredondar !== "NENHUM" && { arredondar }) };

  // O servidor calcula com os preços e o custo de agora (só os produtos da empresa)
  useEffect(() => {
    if (feito) return;
    let vivo = true;
    setErro("");
    const t = setTimeout(async () => {
      const r = await fetch("/api/produtos/reajustes-preco", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ids, ...conta, previa: true }) }).catch(() => null);
      const d = await r?.json().catch(() => null);
      if (!vivo) return;
      if (!r?.ok) { setErro(d?.erro ?? "Não foi possível calcular os preços. Tente de novo."); return; }
      setPrevia(d);
    }, previa ? 350 : 0);
    return () => { vivo = false; clearTimeout(t); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [como, valor, arredondar, feito, ids.join(",")]);

  const linhas = useMemo(() => (previa ? [...previa.mudam, ...previa.ficam].sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR")) : []), [previa]);
  const precoFinal = (l: Linha) => ajustes[l.produtoId]?.preco ?? l.depois;
  const mudam = linhas.filter((l) => { const p = precoFinal(l); return p != null && p !== l.antes; }).length;
  const ajustar = (l: Linha, campo: Ajuste["campo"], texto: string) => {
    const n = lerNumero(texto);
    setAjustes((a) => ({ ...a, [l.produtoId]: { campo, texto, preco: n == null ? undefined : campo === "preco" ? arred2(n) : precoPorMargem(l.custo, n) ?? undefined } }));
  };
  /** Ao sair do campo vazio ou inválido, a linha volta para a conta de todos */
  const conferirAjuste = (id: string) => setAjustes((a) => { if (!a[id] || a[id].preco !== undefined) return a; const { [id]: _sai, ...resto } = a; return resto; });

  function fechar() { onFechar(); if (feito) { limpar(); recarregar(); } }

  async function aplicar() {
    if (!mudam) return;
    setOcupado(true); setErro("");
    const precos = Object.fromEntries(Object.entries(ajustes).flatMap(([id, a]) => (a.preco != null ? [[id, a.preco]] : [])));
    try {
      const r = await fetch("/api/produtos/reajustes-preco", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ids, ...conta, ...(Object.keys(precos).length && { precos }), motivo }) });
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
    if (msg) { toast(msg); limpar(); recarregar(); onFechar(); }
  }

  const campo = COMO.find((c) => c.id === como)!;
  // No celular cada produto vira um cartão: nome em cima, os valores de hoje e os dois campos, sem rolar para o lado
  const cel = "px-3 py-2 align-middle max-sm:p-0 max-sm:min-w-0";
  const lido = "max-sm:col-span-2 max-sm:text-left", aDigitar = "max-sm:col-span-3";
  const nomeNoCartao = (nome: string) => <span className="block text-xs text-ink-muted sm:hidden" data-nome-no-cartao>{nome}</span>;
  return (
    <Drawer
      aberto onFechar={fechar} telaCheia titulo="Atualizar preço de venda"
      alteracoesNaoSalvas={!feito && (Object.keys(ajustes).length > 0 || !!valor.trim())}
      rodape={feito ? (
        <>
          <Button type="button" variant="secondary" onClick={() => void desfazer()} loading={ocupado} className="mr-auto" data-desfazer-reajuste><Undo2 className="w-4 h-4" /> Desfazer</Button>
          <Button type="button" onClick={fechar}>Concluir</Button>
        </>
      ) : (
        <>
          <Button type="button" variant="secondary" onClick={fechar} className="mr-auto">Cancelar</Button>
          <Button type="button" onClick={() => void aplicar()} loading={ocupado} disabled={!mudam} data-aplicar-reajuste>
            {mudam ? `Atualizar ${mudam} ${mudam === 1 ? "preço" : "preços"}` : "Atualizar preços"}
          </Button>
        </>
      )}
    >
      {feito ? (
        <p className="text-sm" data-reajuste-feito>Preço de venda atualizado em <strong>{feito.n}</strong> {feito.n === 1 ? "produto" : "produtos"}. Fica no histórico em “Reajustes de preço”.</p>
      ) : (
        <div className="space-y-5" data-form-reajuste>
          <p className="text-sm text-ink-muted">{ids.length} {ids.length === 1 ? "produto selecionado" : "produtos selecionados"}, com as variações. Orçamentos e OS já feitos ficam como estão.</p>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            <FormField label="Reajuste para todos">
              <Select value={como} onChange={(e) => setComo(e.target.value as Como)} data-reajuste-como>
                {COMO.filter((c) => c.id !== "MARGEM" || veCusto).map((c) => <option key={c.id} value={c.id}>{c.rotulo}</option>)}
              </Select>
            </FormField>
            <FormField label={campo.campo} dica={como === "MARGEM" ? "Preço = custo médio ÷ (1 − margem). Produto sem custo fica como está." : undefined}>
              <Input inputMode="decimal" value={valor} onChange={(e) => setValor(e.target.value)} placeholder={campo.campo.endsWith("(%)") ? "Ex.: 10" : "Ex.: 49,90"} data-reajuste-valor />
            </FormField>
            <FormField label="Arredondamento" dica="O preço calculado sobe até o final escolhido. O preço digitado na linha não muda.">
              <Select value={arredondar} onChange={(e) => setArredondar(e.target.value as Arredondamento)} data-reajuste-arredondar>
                {ARREDONDAMENTOS.map((a) => <option key={a} value={a}>{LABEL_ARREDONDAMENTO[a]}</option>)}
              </Select>
            </FormField>
            <FormField label="Motivo (opcional)">
              <Input value={motivo} onChange={(e) => setMotivo(e.target.value)} maxLength={200} placeholder="Ex.: reajuste do fornecedor" data-reajuste-motivo />
            </FormField>
          </div>
          {erro && <p className="text-sm text-atrasado-texto" role="alert">{erro}</p>}
          {!previa ? !erro && <p className="text-sm text-ink-muted">Carregando…</p> : (
            <div className="border border-surface-border rounded-lg overflow-x-auto" data-previa-reajuste>
              <table className="w-full text-sm max-sm:block">
                <thead className="bg-surface-page text-xs text-ink-muted border-b border-surface-border max-sm:hidden">
                  <tr>
                    <th className={`${cel} text-left font-semibold sticky left-0 z-10 bg-surface-page`}>Produto</th>
                    {veCusto && <th className={`${cel} text-right font-semibold whitespace-nowrap`}>Custo médio</th>}
                    {veCusto && <th className={`${cel} text-right font-semibold whitespace-nowrap`}>Margem atual</th>}
                    <th className={`${cel} text-right font-semibold whitespace-nowrap`}>Preço atual</th>
                    {veCusto && <th className={`${cel} text-right font-semibold whitespace-nowrap`}>Nova margem (%)</th>}
                    <th className={`${cel} text-right font-semibold whitespace-nowrap`}>Novo preço (R$)</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-surface-linha max-sm:block">
                  {linhas.slice(0, mostrar).map((l) => {
                    const a = ajustes[l.produtoId];
                    const novo = precoFinal(l);
                    const margem = margemSobreVenda(novo, l.custo);
                    return (
                      <tr key={l.produtoId} className="max-sm:grid max-sm:grid-cols-6 max-sm:gap-x-3 max-sm:gap-y-2 max-sm:p-3" data-previa-linha={l.produtoId} data-muda={novo != null && novo !== l.antes ? "" : undefined}>
                        <td className={cn(cel, "max-sm:col-span-6 sm:min-w-[180px] sm:sticky sm:left-0 sm:z-10 bg-white")}>
                          <span className="block text-ink">{l.nome}</span>
                          <span className="block text-xs text-ink-muted">{l.codigo ?? ""}{!a && l.depois == null && l.motivo ? `${l.codigo != null ? " · " : ""}${l.motivo}` : ""}</span>
                        </td>
                        {veCusto && <td className={`${cel} ${lido} text-right tabular-nums whitespace-nowrap text-ink-muted`}>{nomeNoCartao("Custo médio")}{preco(l.custo ?? null)}</td>}
                        {veCusto && <td className={`${cel} ${lido} text-right tabular-nums whitespace-nowrap text-ink-muted`}>{nomeNoCartao("Margem atual")}{porcento(margemSobreVenda(l.antes, l.custo))}</td>}
                        <td className={cn(cel, "text-right tabular-nums whitespace-nowrap", veCusto ? lido : `${aDigitar} max-sm:text-left`)} data-preco-atual>{nomeNoCartao("Preço atual")}{preco(l.antes)}</td>
                        {veCusto && (
                          <td className={`${cel} ${aDigitar}`}>
                            {nomeNoCartao("Nova margem (%)")}
                            <Input inputMode="decimal" className="w-24 max-sm:w-full ml-auto text-right" aria-label={`Nova margem de ${l.nome}`} disabled={!(l.custo && l.custo > 0)} data-nova-margem={l.produtoId}
                              value={a?.campo === "margem" ? a.texto : margem == null ? "" : numeroBR(margem, 1)} onChange={(e) => ajustar(l, "margem", e.target.value)} onBlur={() => conferirAjuste(l.produtoId)} />
                          </td>
                        )}
                        <td className={`${cel} ${aDigitar}`}>
                          {nomeNoCartao("Novo preço (R$)")}
                          <Input inputMode="decimal" className={cn("w-28 max-sm:w-full ml-auto text-right", novo != null && novo !== l.antes && "font-semibold")} aria-label={`Novo preço de ${l.nome}`} data-novo-preco={l.produtoId}
                            value={a?.campo === "preco" ? a.texto : novo == null ? "" : numeroBR(novo)} onChange={(e) => ajustar(l, "preco", e.target.value)} onBlur={() => conferirAjuste(l.produtoId)} />
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
              {linhas.length > mostrar && (
                <div className="p-2 text-center border-t border-surface-border">
                  <Button type="button" variant="ghost" size="sm" onClick={() => setMostrar((n) => n + LINHAS_POR_VEZ)} data-mostrar-mais>Mostrar mais {Math.min(LINHAS_POR_VEZ, linhas.length - mostrar)}</Button>
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </Drawer>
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
export function HistoricoReajustes({ aberto, onFechar, recarregar }: { aberto: boolean; onFechar: () => void; recarregar: () => void }) {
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

  async function desfazer(r: ReajusteTela) {
    const ok = await confirmar({ titulo: "Desfazer reajuste", mensagem: `Os produtos voltam ao preço de antes (${r.texto}). Quem mudou de preço depois fica como está.`, confirmarTexto: "Desfazer" });
    if (!ok) return;
    setOcupado(r.id);
    const msg = await desfazerReajuste(r.id);
    setOcupado(null);
    if (msg) { toast(msg); recarregar(); void carregar(); }
  }

  const data = (iso: string) => new Date(iso).toLocaleString("pt-BR", { timeZone: FUSO_OPERACAO, day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" });
  return (
    <Modal aberto={aberto} onFechar={onFechar} titulo="Reajustes de preço" tamanho="lg">
        <div data-lista-reajustes>
          {erro && (lista ? <p role="alert" className="text-sm text-atrasado-texto">{erro}</p> : <ErroAoCarregar compacto oque="os reajustes" motivo={erro} onTentar={() => void carregar()} />)}
          {!erro && !lista && <p className="text-sm text-ink-muted">Carregando…</p>}
          {lista && !lista.length && <PrimeiraVez compacto frase="Nenhum reajuste feito." texto="Atualizar preço de venda fica em Ações em lote, na lista." />}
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
  );
}

