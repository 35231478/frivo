"use client";

import { aVista } from "@/components/ui/a-vista";
import { gravarConferindoMudanca } from "@/lib/ao-mesmo-tempo/gravar";
import { useEffect, useState } from "react";
import { AlertCircle, Plus, Trash2 } from "lucide-react";
import { LINHAS_TECLADO, linhaDoTeclado } from "@/components/ui/linhas-teclado";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { FormField } from "@/components/ui/form-field";
import { InputData } from "@/components/ui/input-data";
import { SeletorCadastro, useCadastro } from "@/components/cadastros/seletor-cadastro";
import { semKits } from "@/lib/produtos/formato";
import { CampoCadastro } from "@/components/cadastros/campo-cadastro";
import { PLANILHA } from "@/lib/planilha";
import { lerNumeroCampo, numeroParaCampo } from "@/lib/compras/pedido";
import { FREQUENCIAS, LABEL_FREQUENCIA, somarPeriodo, textoFrequencia, type Frequencia } from "@/lib/compras/recorrencia";
import { MSG_CASAS, comoComprou, fatorDigitadoVale, pedeConversao, quantidadeCabe } from "@/lib/compras/item-medida";
import { ConversaoDoItem } from "@/components/compras/conversao-item";
import { formatarFator } from "@/lib/estoque/preco";
import type { RecorrenciaTela } from "@/lib/compras/recorrencia-server";

interface ItemForm { _k: string; produtoId: string; descricao: string; quantidade: string; unidade: string; valorEstimado: string; /** Conversão de unidade de medida: 1 [unidade] = fator [unidade do produto] */ fator: string; unidadeProduto?: string }
let seq = 0;
const UNIDADE: Record<Frequencia, string> = { SEMANAL: "Em semanas", QUINZENAL: "Em quinzenas", MENSAL: "Em meses" };
const novoItem = (): ItemForm => ({ _k: `r${++seq}`, produtoId: "", descricao: "", quantidade: "1", unidade: "un", valorEstimado: "", fator: "" });

/** A regra como abriu, na forma do que se grava: o servidor confere se outra pessoa (ou a rotina) mudou enquanto isso */
const comoAbriu = (r: RecorrenciaTela) => ({
  nome: r.nome, fornecedorId: r.fornecedor?.id ?? null, compradorId: r.compradorId, motivo: r.motivo, observacao: r.observacao,
  frequencia: r.frequencia, intervalo: r.intervalo, proximaEm: r.proximaEm, fimEm: r.fimEm, ativo: r.ativo, itens: r.itens,
});

/**
 * Frente F, item 3: o editor do PEDIDO RECORRENTE. Nome, itens (produto ou texto, quantidade, unidade, estimado),
 * de quanto em quanto tempo, a próxima data e o fim (opcional), fornecedor, comprador, motivo e observação.
 * Mostra as próximas três datas para conferir antes de salvar.
 */
export function EditorRecorrencia({ regra: edita, modelo, hoje, onSalvo, onCancelar }: {
  regra?: RecorrenciaTela; /** Clonar: a regra nova começa com os dados desta */ modelo?: RecorrenciaTela; hoje: string; onSalvo: (r: RecorrenciaTela) => void; onCancelar: () => void;
}) {
  // A cópia nasce ativa e nunca com data passada (geraria um pedido no mesmo dia)
  const regra = edita ?? (modelo && { ...modelo, nome: `${modelo.nome} (cópia)`.slice(0, 120), ativo: true, ...(modelo.proximaEm <= hoje && { proximaEm: somarPeriodo(hoje, modelo.frequencia, modelo.intervalo), diaBase: null }), ...(modelo.fimEm && modelo.fimEm <= hoje && { fimEm: null }) });
  const { itens: produtos, carregando: carregandoProdutos } = useCadastro("produtos");
  const [compradores, setCompradores] = useState<{ id: string; nome: string }[] | null>(null);
  const [nome, setNome] = useState(regra?.nome ?? "");
  const [itens, setItens] = useState<ItemForm[]>(() => regra?.itens.length
    ? regra.itens.map((i) => ({ _k: `r${++seq}`, produtoId: i.produtoId ?? "", descricao: i.descricao, quantidade: numeroParaCampo(comoComprou(i).quantidade), unidade: comoComprou(i).unidade,
      valorEstimado: ((v) => (v == null ? "" : v.toFixed(2).replace(".", ",")))(i.medida ? i.medida.valor : i.valorEstimado), fator: i.medida ? formatarFator(i.medida.fator).replace(/\./g, "") : "", unidadeProduto: i.medida ? i.unidade : undefined }))
    : [novoItem()]);
  const [frequencia, setFrequencia] = useState<Frequencia>(regra?.frequencia ?? "MENSAL");
  const [intervalo, setIntervalo] = useState(String(regra?.intervalo ?? 1));
  const [proximaEm, setProximaEm] = useState(regra?.proximaEm ?? hoje);
  const [fimEm, setFimEm] = useState(regra?.fimEm ?? "");
  const [fornecedorId, setFornecedorId] = useState(regra?.fornecedor?.id ?? "");
  const [compradorId, setCompradorId] = useState(regra?.compradorId ?? "");
  const [motivo, setMotivo] = useState(regra?.motivo ?? "");
  const [observacao, setObservacao] = useState(regra?.observacao ?? "");
  const [erro, setErro] = useState("");
  const [salvando, setSalvando] = useState(false);

  useEffect(() => {
    fetch("/api/compras/compradores").then((r) => r.json()).then((d) => setCompradores(Array.isArray(d) ? d : [])).catch(() => setCompradores([]));
  }, []);

  const patch = (k: string, p: Partial<ItemForm>) => setItens((l) => l.map((it) => (it._k === k ? { ...it, ...p } : it)));
  function escolherProduto(k: string, produtoId: string) {
    const prod = produtos.find((p) => p.id === produtoId);
    patch(k, { produtoId, descricao: prod ? String(prod.nome) : "", unidade: typeof prod?.unidade === "string" ? prod.unidade : "un", fator: "" });
  }
  const unidadeProduto = (it: ItemForm) => produtos.find((p) => p.id === it.produtoId)?.unidade ?? it.unidadeProduto;
  const fatorDe = (it: ItemForm) => { const f = lerNumeroCampo(it.fator); return pedeConversao(it.produtoId, it.unidade, unidadeProduto(it)) && fatorDigitadoVale(f) ? f : null; };
  const comFator = (it: ItemForm) => { const f = fatorDe(it); return f != null && { fatorConversao: f }; };

  const n = Math.min(12, Math.max(1, Math.floor(Number(intervalo) || 1)));
  // Sem trocar a data, vale o dia guardado na regra (31 → 28/02 → 31/03)
  const diaBase = regra?.proximaEm === proximaEm ? regra.diaBase : null;
  const proximas = /^\d{4}-\d{2}-\d{2}$/.test(proximaEm)
    ? [proximaEm, somarPeriodo(proximaEm, frequencia, n, diaBase), somarPeriodo(proximaEm, frequencia, n * 2, diaBase)].filter((d) => !fimEm || d <= fimEm)
    : [];
  const br = (d: string) => d.split("-").reverse().join("/");

  /** O erro leva o foco ao campo dele */
  const falha = (texto: string, id: string) => { setErro(texto); document.getElementById(id)?.focus(); };

  async function salvar() {
    setErro("");
    if (nome.trim().length < 2) return setErro("Dê um nome (ex.: Reposição mensal de fluido refrigerante).");
    const validos = itens.filter((i) => i.descricao.trim());
    if (!validos.length) return falha("Adicione ao menos um item com descrição.", `rec-${itens[0]?._k}-descricao`);
    const qtdRuim = validos.findIndex((i) => !((lerNumeroCampo(i.quantidade) ?? 0) > 0));
    if (qtdRuim >= 0) return falha(`Item ${qtdRuim + 1}: a quantidade precisa ser um número maior que zero.`, `rec-${validos[qtdRuim]._k}-qtd`);
    const casasRuim = validos.findIndex((i) => !quantidadeCabe(lerNumeroCampo(i.quantidade)!));
    if (casasRuim >= 0) return falha(`Item ${casasRuim + 1}: ${MSG_CASAS.toLowerCase()}`, `rec-${validos[casasRuim]._k}-qtd`);
    const valorRuim = validos.findIndex((i) => i.valorEstimado.trim() !== "" && !((lerNumeroCampo(i.valorEstimado) ?? -1) >= 0));
    if (valorRuim >= 0) return falha(`Item ${valorRuim + 1}: o valor estimado não é um número válido.`, `rec-${validos[valorRuim]._k}-valor`);
    if (!proximaEm) return setErro("Informe a próxima data.");
    if (fimEm && fimEm < proximaEm) return setErro("O fim não pode ser antes da próxima data. Confira as datas.");
    const corpo = {
      nome: nome.trim(), fornecedorId: fornecedorId || null, compradorId: compradorId || null, motivo: motivo.trim() || null, observacao: observacao.trim() || null,
      frequencia, intervalo: n, proximaEm, fimEm: fimEm || null, ativo: regra?.ativo ?? true,
      itens: validos.map((i) => ({ produtoId: i.produtoId || null, descricao: i.descricao.trim(), quantidade: lerNumeroCampo(i.quantidade)!, unidade: i.unidade.trim() || "un", ...comFator(i), valorEstimado: i.valorEstimado.trim() === "" ? null : lerNumeroCampo(i.valorEstimado) })),
    };
    setSalvando(true);
    try {
      const r = await gravarConferindoMudanca(edita ? `/api/compras/recorrentes/${edita.id}` : "/api/compras/recorrentes", { ...corpo, ...(edita && { antes: comoAbriu(edita) }) }, edita ? "PUT" : "POST");
      const d = await r.json().catch(() => ({}));
      if (!r.ok) { setErro(d.erro ?? "Não foi possível salvar. Tente de novo."); return; }
      onSalvo(d);
    } catch { setErro("Sem conexão. Tente de novo."); } finally { setSalvando(false); }
  }

  return (
    <div className="space-y-4" data-editor-recorrencia={edita?.id ?? "novo"}>
      {erro && (
        <div ref={aVista} className="bg-atrasado-claro border border-atrasado/20 text-atrasado-texto text-sm rounded-lg px-3 py-2 flex items-center gap-2" role="alert" data-erro-recorrencia>
          <AlertCircle className="w-4 h-4 shrink-0" />{erro}
        </div>
      )}
      <FormField label="Nome"><Input value={nome} maxLength={120} onChange={(e) => setNome(e.target.value)} placeholder="Ex.: Reposição mensal de fluido refrigerante" data-campo-recorrencia="nome" /></FormField>

      <div className="space-y-2" {...LINHAS_TECLADO}>
        {itens.map((it) => (
          <div key={it._k} className="grid grid-cols-12 gap-2 items-end bg-white border border-surface-border rounded-lg p-2" data-item-recorrencia {...linhaDoTeclado(!!it.produtoId || !!it.descricao.trim())}>
            <div className="col-span-12 md:col-span-4 min-w-0">
              <label className="text-[11px] text-ink-muted">Produto</label>
              <SeletorCadastro entidade="produtos" itens={carregandoProdutos ? undefined : produtos} filtrar={semKits} valor={it.produtoId} vazio="Manual / digitar" editavel onChange={(v) => escolherProduto(it._k, v)} />
            </div>
            <div className="col-span-12 md:col-span-3 min-w-0">
              <label htmlFor={`rec-${it._k}-descricao`} className="text-[11px] text-ink-muted">Descrição</label>
              <Input id={`rec-${it._k}-descricao`} value={it.descricao} onChange={(e) => patch(it._k, { descricao: e.target.value })} placeholder="Descrição do material" data-campo="descricao" />
            </div>
            <div className="col-span-3 md:col-span-1">
              <label htmlFor={`rec-${it._k}-qtd`} className="text-[11px] text-ink-muted">Qtd</label>
              <Input id={`rec-${it._k}-qtd`} inputMode="decimal" className={PLANILHA.numero} value={it.quantidade} onChange={(e) => patch(it._k, { quantidade: e.target.value })} data-campo="quantidade" />
            </div>
            <div className="col-span-3 md:col-span-1">
              <label htmlFor={`rec-${it._k}-un`} className="text-[11px] text-ink-muted">Un.</label>
              <Input id={`rec-${it._k}-un`} value={it.unidade} onChange={(e) => patch(it._k, { unidade: e.target.value })} data-campo="unidade" />
            </div>
            <div className="col-span-5 md:col-span-2">
              <label htmlFor={`rec-${it._k}-valor`} className="text-[11px] text-ink-muted">Estimado (R$/un.)</label>
              <Input id={`rec-${it._k}-valor`} inputMode="decimal" className={PLANILHA.numero} value={it.valorEstimado} onChange={(e) => patch(it._k, { valorEstimado: e.target.value })} placeholder="—" data-campo="valorEstimado" />
            </div>
            <div className="col-span-1 flex justify-center pb-1.5">
              <button type="button" aria-label="Excluir item" title="Excluir item" onClick={() => setItens((l) => (l.length > 1 ? l.filter((x) => x._k !== it._k) : [novoItem()]))} className="p-1.5 text-ink-muted hover:text-atrasado">
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            </div>
            {pedeConversao(it.produtoId, it.unidade, unidadeProduto(it)) && (
              <div className="col-span-12"><ConversaoDoItem produtoId={it.produtoId} unidade={it.unidade} unidadeProduto={unidadeProduto(it)} fator={it.fator} quantidade={lerNumeroCampo(it.quantidade) ?? 0}
                fornecedorId={fornecedorId} onFator={(fator) => patch(it._k, { fator })} /></div>
            )}
          </div>
        ))}
        <button type="button" data-nova-linha onClick={() => setItens((l) => [...l, novoItem()])} className="inline-flex items-center gap-1.5 text-sm font-medium text-acento hover:underline px-2 py-1" data-adicionar-item-recorrencia>
          <Plus className="w-4 h-4" /> Adicionar item
        </button>
      </div>

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <FormField label="Repetir">
          <Select value={frequencia} onChange={(e) => setFrequencia(e.target.value as Frequencia)} data-campo-recorrencia="frequencia">
            {FREQUENCIAS.map((f) => <option key={f} value={f}>{LABEL_FREQUENCIA[f]}</option>)}
          </Select>
        </FormField>
        <FormField label="A cada" hint={n > 1 ? textoFrequencia(frequencia, n) : UNIDADE[frequencia]}>
          <Input inputMode="numeric" value={intervalo} onChange={(e) => setIntervalo(e.target.value.replace(/\D/g, "").slice(0, 2))} data-campo-recorrencia="intervalo" />
        </FormField>
        <FormField label="Próximo pedido"><InputData value={proximaEm} onChange={setProximaEm} aria-label="Próximo pedido" /></FormField>
        <FormField label="Até (opcional)"><InputData value={fimEm} onChange={setFimEm} aria-label="Até" /></FormField>
      </div>
      {proximas.length > 0 && (
        <p className="text-xs text-ink-muted" data-proximas-datas>Próximos pedidos: {proximas.map(br).join(", ")}{proximas.length === 3 ? "…" : ""}</p>
      )}

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <FormField label="Fornecedor">
          {/* Cadastro único, fase 2: busca em todos os cadastros; quem é só Cliente ganha a etiqueta Fornecedor ao salvar */}
          <CampoCadastro papel="fornecedor" value={fornecedorId} placeholder="A definir" editavel onChange={(v) => setFornecedorId(v)} nome="fornecedorId" />
        </FormField>
        <FormField label="Comprador responsável">
          <Select value={compradorId} onChange={(e) => setCompradorId(e.target.value)} placeholder={compradores === null ? "Carregando…" : "Sem comprador"} data-campo-recorrencia="comprador">
            {(compradores ?? []).map((c) => <option key={c.id} value={c.id}>{c.nome}</option>)}
          </Select>
        </FormField>
        <FormField label="Motivo"><Input value={motivo} maxLength={200} onChange={(e) => setMotivo(e.target.value)} placeholder="Pedido recorrente" data-campo-recorrencia="motivo" /></FormField>
      </div>
      <FormField label="Observação"><Textarea value={observacao} rows={2} onChange={(e) => setObservacao(e.target.value)} data-campo-recorrencia="observacao" /></FormField>

      <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-2">
        <Button variant="secondary" onClick={onCancelar} disabled={salvando}>Cancelar</Button>
        <Button loading={salvando} onClick={salvar} data-salvar-recorrencia>{edita ? "Salvar alterações" : "Criar pedido recorrente"}</Button>
      </div>
    </div>
  );
}
