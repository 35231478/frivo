"use client";

import type { CodigoVisto } from "@/lib/produtos/codigo";
/**
 * NOVA MOVIMENTAÇÃO em tela cheia, no padrão do Conta Azul: primeiro os Dados (tipo, data e hora, local e motivo), depois
 * os Produtos, um ou mais. Salvar volta para a tela de onde a pessoa veio, com o aviso. EDITAR usa os mesmos campos numa
 * página só: uma movimentação é de um produto, e o tipo e o produto não mudam.
 */
import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowLeft, ArrowLeftRight, ArrowRight, Plus, Trash2 } from "lucide-react";
import { SeletorCadastro, useCadastro } from "@/components/cadastros/seletor-cadastro";
import { enviarConferindoRepetida } from "@/lib/ao-mesmo-tempo/enviar";
import { toast } from "@/components/ui/avisos";
import { LINHAS_TECLADO, linhaDoTeclado } from "@/components/ui/linhas-teclado";
import { Button } from "@/components/ui/button";
import { FormField } from "@/components/ui/form-field";
import { ErrosDoFormulario, ResumoDeErros, useErrosDoFormulario } from "@/components/ui/formulario-erros";
import { Input } from "@/components/ui/input";
import { InputData } from "@/components/ui/input-data";
import { InputDinheiro } from "@/components/ui/input-dinheiro";
import { InputHora } from "@/components/ui/input-hora";
import { Select } from "@/components/ui/select";
import { hrefSecaoConfig } from "@/lib/navegacao/configuracoes";
import { Stepper } from "@/components/ui/stepper";
import { RodapeTelaCheia, useTelaCheia } from "@/components/ui/tela-cheia";
import { Textarea } from "@/components/ui/textarea";
import { chaveHojeBR, horaBR } from "@/lib/fuso";
import { lerNumeroCampo, numeroParaCampo } from "@/lib/compras/pedido";
import { localPadrao, quantidadeRegistrada, textoSaldoNoLocal, type LocalDaEmpresa, type SaldoNoLocal } from "@/lib/estoque/locais";
import { DIAS_ATRAS, DICA_TIPO_MANUAL, exigeMotivo, LABEL_TIPO_MANUAL, TIPOS_MANUAIS, type TipoManual } from "@/lib/estoque/movimentacao-manual";
import { formatarQtd } from "@/lib/estoque/regras";
import { PLANILHA } from "@/lib/planilha";
import { cn, formatarMoeda } from "@/lib/utils";
import { useSalvarUmaVez } from "@/components/ui/use-salvar-uma-vez";

interface Linha { _k: string; produtoId: string; quantidade: string; custo: number | null }
let seq = 0;
const nova = (produtoId = ""): Linha => ({ _k: `m${++seq}`, produtoId, quantidade: "", custo: null });

interface Saldos { unidade: string; controlaEstoque: boolean; locais: SaldoNoLocal[]; custoMedio?: number | null }

export interface EdicaoTela {
  id: string; tipo: TipoManual; dia: string; hora: string; localId: string; paraLocalId: string | null; observacao: string; quantidade: number; custo: number | null;
  produto: { id: string; nome: string; codigo: CodigoVisto; unidade: string };
}

const CARD = "bg-white rounded-card shadow-card border border-surface-border p-5 sm:p-6 space-y-5";
const FEITA: Record<TipoManual, string> = {
  ENTRADA: "Entrada lançada", SAIDA: "Saída lançada", TRANSFERENCIA: "Transferência lançada", CUSTO_MEDIO: "Custo médio ajustado", AJUSTE: "Saldo ajustado",
};
const PASSOS = [{ id: "dados", rotulo: "Dados" }, { id: "produtos", rotulo: "Produtos" }];

/** O saldo de cada produto em cada local, buscado quando o produto é escolhido */
function useSaldos(ids: readonly string[]) {
  const [saldos, setSaldos] = useState<Record<string, Saldos>>({});
  const pedidos = useRef(new Set<string>());
  const chave = ids.join("|");
  useEffect(() => {
    for (const id of chave.split("|")) {
      if (!id || pedidos.current.has(id)) continue;
      pedidos.current.add(id);
      void fetch(`/api/estoque/${id}/locais`, { cache: "no-store" }).then(async (r) => { if (r.ok) { const d = await r.json(); setSaldos((s) => ({ ...s, [id]: d })); } else pedidos.current.delete(id); }).catch(() => { pedidos.current.delete(id); });
    }
  }, [chave]);
  return saldos;
}

export function FormMovimentacao({ locais, tipoInicial = "ENTRADA", produtoInicial, localInicial, paraInicial, veCusto, edicao }: {
  locais: LocalDaEmpresa[]; tipoInicial?: TipoManual; produtoInicial?: string; localInicial?: string; paraInicial?: string; veCusto: boolean; edicao?: EdicaoTela;
}) {
  const router = useRouter();
  const tela = useTelaCheia();
  const erros = useErrosDoFormulario();
  const hoje = chaveHojeBR();
  const [tipo, setTipo] = useState<TipoManual>(edicao?.tipo ?? tipoInicial);
  const [dia, setDia] = useState(edicao?.dia ?? hoje);
  const [hora, setHora] = useState(edicao?.hora ?? horaBR(new Date()));
  // Sem mexer na data nem na hora, vale a hora em que foi salva (a movimentação entra depois das que já existem)
  const [mexeuNaData, setMexeuNaData] = useState(false);
  const [local, setLocal] = useState(edicao?.localId ?? localInicial ?? localPadrao(locais)?.id ?? "");
  const [para, setPara] = useState(edicao?.paraLocalId ?? paraInicial ?? "");
  const [observacao, setObservacao] = useState(edicao?.observacao ?? "");
  const [linhas, setLinhas] = useState<Linha[]>(() => (edicao ? [{ _k: "e", produtoId: edicao.produto.id, quantidade: numeroParaCampo(edicao.quantidade), custo: edicao.custo }] : [nova(produtoInicial)]));
  const [passo, setPasso] = useState(tipoInicial === "TRANSFERENCIA" && paraInicial ? 1 : 0);
  const { salvando, comecar, terminar, vaiSair } = useSalvarUmaVez();
  const { itens: produtos } = useCadastro("produtos");
  const saldos = useSaldos(linhas.map((l) => l.produtoId));

  const tipos = TIPOS_MANUAIS.filter((t) => t !== "CUSTO_MEDIO" || veCusto);
  const transferencia = tipo === "TRANSFERENCIA", soCusto = tipo === "CUSTO_MEDIO";
  const comCusto = tipo === "ENTRADA" && veCusto;
  const nomeLocal = (id: string) => locais.find((l) => l.id === id)?.nome ?? "";
  const patch = (k: string, p: Partial<Linha>) => setLinhas((ls) => ls.map((l) => (l._k === k ? { ...l, ...p } : l)));

  function errosDosDados(): Record<string, string> {
    const e: Record<string, string> = {};
    if (!dia) e.data = "Informe a data.";
    else if (!hora) e.hora = "Informe a hora.";
    if (!soCusto && !local) e.localId = "Escolha o local.";
    if (transferencia && !para) e.paraLocalId = "Escolha o local de entrada.";
    else if (transferencia && para === local) e.paraLocalId = "Escolha um local diferente do de saída.";
    if (exigeMotivo(tipo) && observacao.trim().length < 3) e.observacao = "Informe o motivo.";
    return e;
  }
  // A linha em branco no fim (o Tab da última linha cria uma) não conta; a primeira, sim: ela diz o que falta
  const usadas = linhas.filter((l, i) => i === 0 || l.produtoId || l.quantidade.trim() || l.custo != null);
  function errosDosProdutos(): Record<string, string> {
    const e: Record<string, string> = {}, vistos = new Set<string>();
    usadas.forEach((l) => {
      if (!l.produtoId) e[`${l._k}.produto`] = "Escolha o produto.";
      else if (vistos.has(l.produtoId)) e[`${l._k}.produto`] = "Este produto já está na lista.";
      else if (saldos[l.produtoId] && !saldos[l.produtoId].controlaEstoque) e[`${l._k}.produto`] = "Este produto não controla estoque.";
      vistos.add(l.produtoId);
      if (soCusto) { if (l.custo == null) e[`${l._k}.custo`] = "Informe o custo médio."; return; }
      const q = lerNumeroCampo(l.quantidade);
      if (q == null || q < 0 || (q === 0 && tipo !== "AJUSTE")) e[`${l._k}.quantidade`] = tipo === "AJUSTE" ? "Informe o saldo." : "Informe a quantidade.";
    });
    return e;
  }
  const seguir = () => { if (erros.validar(errosDosDados())) setPasso(1); };

  async function salvar() {
    erros.limparTudo();
    if (!edicao) {
      const dados = errosDosDados();
      if (Object.keys(dados).length) { setPasso(0); setTimeout(() => erros.validar(dados), 0); return; }
      if (!erros.validar(errosDosProdutos())) return;
    } else if (!erros.validar({ ...errosDosDados(), ...errosDosProdutos() })) return;
    const item = (l: Linha) => ({
      ...(!soCusto && { quantidade: lerNumeroCampo(l.quantidade) }),
      ...(soCusto ? { custo: l.custo } : comCusto && (edicao || l.custo != null) && { custo: l.custo }),
    });
    const corpo = {
      tipo, ...(mexeuNaData && { data: dia, hora }), ...(!soCusto && { localId: local }), ...(transferencia && { paraLocalId: para }),
      observacao: observacao.trim() || null, ...(edicao ? item(linhas[0]) : { itens: usadas.map((l) => ({ produtoId: l.produtoId, ...item(l) })) }),
    };
    if (!comecar()) return;
    try {
      const r = await enviarConferindoRepetida(edicao ? `/api/estoque/movimentacoes/${edicao.id}` : "/api/estoque/movimentacoes", corpo, edicao ? "PUT" : "POST");
      const d = await r.json().catch(() => ({}));
      if (!r.ok) { erros.erroDaApi(d, "Não foi possível salvar a movimentação. Tente de novo."); return; }
      vaiSair();
      toast(edicao ? "Movimentação alterada" : usadas.length > 1 ? `${FEITA[tipo]}: ${usadas.length} produtos` : FEITA[tipo]);
      for (const a of (d.avisos ?? []) as string[]) toast(a, "erro");
      if (tela) tela.voltar({ salvo: true }); else { router.push("/estoque/movimentacoes"); router.refresh(); }
    } catch { erros.definirGeral("Sem conexão. Tente de novo."); } finally { terminar(); }
  }

  const opcoesLocal = (atual: string) => locais.filter((l) => l.ativo || l.id === atual).map((l) => <option key={l.id} value={l.id}>{l.nome}</option>);
  const mudouData = useCallback((f: () => void) => { f(); setMexeuNaData(true); }, []);
  const rotuloLocal = tipo === "ENTRADA" ? "Local de entrada" : tipo === "SAIDA" || transferencia ? "Local de saída" : "Local";

  const dados = (
    <section className={CARD} data-etapa-dados>
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <FormField label="Tipo de movimentação" dica={DICA_TIPO_MANUAL[tipo]}>
          <Select value={tipo} onChange={(e) => { setTipo(e.target.value as TipoManual); erros.limparTudo(); }} disabled={!!edicao} data-tipo-movimentacao>
            {(edicao ? [edicao.tipo] : tipos).map((t) => <option key={t} value={t}>{LABEL_TIPO_MANUAL[t]}</option>)}
          </Select>
        </FormField>
        {/* O ajuste de saldo é o que está no local agora */}
        {tipo !== "AJUSTE" && (
          <div className="grid grid-cols-[minmax(0,1fr)_6rem] gap-3">
            <FormField label="Data" name="data" valor={dia} dica={`Até ${DIAS_ATRAS} dias atrás.`}>
              <InputData value={dia} onChange={(d) => mudouData(() => setDia(d))} data-data-movimentacao />
            </FormField>
            <FormField label="Hora" name="hora" valor={hora}><InputHora value={hora} onChange={(h) => mudouData(() => setHora(h))} /></FormField>
          </div>
        )}
        {!soCusto && (
          <FormField label={rotuloLocal} name="localId" valor={local}>
            <Select value={local} onChange={(e) => setLocal(e.target.value)} data-local>{!local && <option value="">Selecione…</option>}{opcoesLocal(local)}</Select>
          </FormField>
        )}
        {transferencia && (
          <FormField label="Local de entrada" name="paraLocalId" valor={para}>
            <Select value={para} onChange={(e) => setPara(e.target.value)} data-para-local><option value="">Selecione…</option>{locais.filter((l) => l.id !== local && (l.ativo || l.id === para)).map((l) => <option key={l.id} value={l.id}>{l.nome}</option>)}</Select>
          </FormField>
        )}
      </div>
      <FormField label={exigeMotivo(tipo) ? "Motivo" : "Observação"} name="observacao" required={exigeMotivo(tipo)}>
        <Textarea rows={2} maxLength={500} value={observacao} onChange={(e) => setObservacao(e.target.value)} data-observacao />
      </FormField>
      {transferencia && locais.filter((l) => l.ativo).length < 2 && <p className="text-sm text-atencao-texto" role="status" data-um-local>
        Só há um local de estoque. Outro se cria em <Link prefetch={false} href="/configuracoes/locais-estoque" className="font-semibold text-primary-600 hover:underline">Locais de estoque</Link>; os veículos entram em <Link prefetch={false} href={hrefSecaoConfig("materiais-campo")} className="font-semibold text-primary-600 hover:underline">Conferência e estoque</Link>.
      </p>}
    </section>
  );

  const semRotulo = "lg:[&_label]:sr-only";
  const linhaProduto = (l: Linha, n: number) => {
    const s = saldos[l.produtoId], unidade = edicao?.produto.unidade ?? s?.unidade ?? String(produtos.find((p) => p.id === l.produtoId)?.unidade ?? "");
    const noLocal = s?.locais.find((x) => x.localId === local);
    const saldo = !s ? null : noLocal ? noLocal.quantidade : 0;
    const q = lerNumeroCampo(l.quantidade);
    const falta = !edicao && (tipo === "SAIDA" || transferencia) && saldo != null && q != null && q > saldo;
    return (
      <div key={l._k} className={cn("grid grid-cols-2 gap-3 items-start py-3 lg:py-2", soCusto ? GRADE.custo : comCusto ? GRADE.entrada : GRADE.simples)} data-linha-produto={n} {...linhaDoTeclado(!!l.produtoId)}>
        <FormField label="Produto" name={`${l._k}.produto`} valor={l.produtoId} className={cn("col-span-2 lg:col-span-1 min-w-0", semRotulo)}>
          {edicao ? <p className="py-2 text-sm font-medium text-ink truncate" title={edicao.produto.nome}>{edicao.produto.nome}</p> : (
            <SeletorCadastro entidade="produtos" itens={produtos} valor={l.produtoId} placeholder="Selecione…" onChange={(v) => patch(l._k, { produtoId: v })} />
          )}
        </FormField>
        <div className="min-w-0">
          <p className="lg:hidden text-xs font-medium text-ink-muted">Saldo no local</p>
          <p className={cn(PLANILHA.numero, "py-2 text-sm", falta ? "text-atrasado-texto font-semibold" : "text-ink-muted")} title={nomeLocal(local)} data-saldo-local>
            {!l.produtoId || !s ? "—" : soCusto ? formatarQtd(s.locais.reduce((t, x) => t + quantidadeRegistrada(x), 0)) : saldo == null ? textoSaldoNoLocal(noLocal!, unidade) : formatarQtd(saldo)} {l.produtoId && s && saldo != null ? unidade : ""}
          </p>
        </div>
        {soCusto ? (
          <>
            <p className={cn(PLANILHA.numero, "py-2 text-sm text-ink-muted max-lg:hidden")}>{s?.custoMedio != null ? formatarMoeda(s.custoMedio) : "—"}</p>
            <FormField label="Novo custo médio" name={`${l._k}.custo`} valor={l.custo} className={semRotulo}><InputDinheiro valor={l.custo} onChange={(v) => patch(l._k, { custo: v })} data-campo="custo" /></FormField>
          </>
        ) : (
          <FormField label={tipo === "AJUSTE" ? "Saldo correto" : "Quantidade"} name={`${l._k}.quantidade`} className={semRotulo}>
            <Input inputMode="decimal" className={PLANILHA.numero} value={l.quantidade} onChange={(e) => patch(l._k, { quantidade: e.target.value })} data-campo="quantidade" />
          </FormField>
        )}
        {comCusto && <FormField label="Custo unitário" name={`${l._k}.custo`} valor={l.custo} className={semRotulo}><InputDinheiro valor={l.custo} onChange={(v) => patch(l._k, { custo: v })} data-campo="custo" /></FormField>}
        {comCusto && <p className={cn(PLANILHA.numero, "py-2 text-sm text-ink max-lg:hidden")}>{l.custo != null && q != null ? formatarMoeda(l.custo * q) : "—"}</p>}
        {!edicao && (
          <button type="button" onClick={() => setLinhas((ls) => (ls.length > 1 ? ls.filter((x) => x._k !== l._k) : [nova()]))} aria-label={`Tirar o produto ${n + 1}`} title="Tirar"
            className="alvo-toque justify-self-end p-2 rounded-lg text-ink-muted hover:text-atrasado hover:bg-surface-alt"><Trash2 className="w-4 h-4" aria-hidden /></button>
        )}
      </div>
    );
  };
  const titulos = soCusto ? ["Produto", "Saldo", "Custo médio atual", "Novo custo médio", ""] : comCusto ? ["Produto", "Saldo no local", "Quantidade", "Custo unitário", "Total", ""] : ["Produto", "Saldo no local", tipo === "AJUSTE" ? "Saldo correto" : "Quantidade", ""];
  const lista = (
    <section className={CARD} data-etapa-produtos {...LINHAS_TECLADO}>
      {!edicao && (
        <p className="text-sm text-ink-muted flex flex-wrap items-center gap-x-3 gap-y-1" data-resumo-dados><span>
          {LABEL_TIPO_MANUAL[tipo]}{!soCusto && <> · {nomeLocal(local)}{transferencia && <> → {nomeLocal(para)}</>}</>}{tipo !== "AJUSTE" && <> · {dia.split("-").reverse().join("/")} {hora}</>}</span>
          {transferencia && <button type="button" onClick={() => { setLocal(para); setPara(local); }} className="inline-flex items-center gap-1 font-semibold text-primary-600 hover:underline" data-inverter-transferencia><ArrowLeftRight className="w-4 h-4" aria-hidden /> Inverter</button>}
        </p>
      )}
      <div>
        <div className={cn("hidden lg:grid gap-3 pb-2 border-b border-surface-border text-xs font-semibold text-ink-muted", soCusto ? GRADE.custo : comCusto ? GRADE.entrada : GRADE.simples)} aria-hidden>
          {titulos.map((t, i) => <span key={i} className={i > 0 ? "text-right" : undefined}>{t}</span>)}
        </div>
        <div className="divide-y divide-surface-border">{linhas.map(linhaProduto)}</div>
      </div>
      {!edicao && <Button type="button" variant="secondary" onClick={() => setLinhas((ls) => [...ls, nova()])} data-adicionar-produto data-nova-linha><Plus className="w-4 h-4" aria-hidden /> Adicionar produto</Button>}
    </section>
  );

  const cancelar = <Button type="button" variant="secondary" onClick={() => (tela ? tela.voltar() : router.push("/estoque/movimentacoes"))} disabled={salvando}>Cancelar</Button>;
  const botaoSalvar = <Button type="button" onClick={() => void salvar()} loading={salvando} data-salvar-movimentacao>Salvar</Button>;
  const botoes = (
    <div className="flex items-center justify-between gap-3">
      {!edicao && passo === 1 ? <Button type="button" variant="secondary" onClick={() => setPasso(0)} disabled={salvando} data-voltar-etapa><ArrowLeft className="w-4 h-4" aria-hidden /> Voltar</Button> : cancelar}
      {!edicao && passo === 0 ? <Button type="button" onClick={seguir} data-avancar>Avançar <ArrowRight className="w-4 h-4" aria-hidden /></Button> : botaoSalvar}
    </div>
  );
  return (
    <ErrosDoFormulario valor={erros}>
      <div ref={erros.ref} className="space-y-5 pb-4" data-form-movimentacao={edicao?.id ?? "nova"}>
        {!edicao && <Stepper passos={PASSOS} atual={passo} rotulo="Etapas da movimentação" className="max-w-md" />}
        <ResumoDeErros />
        {edicao ? <>{dados}{lista}</> : passo === 0 ? dados : lista}
        <RodapeTelaCheia>{botoes}</RodapeTelaCheia>
      </div>
    </ErrosDoFormulario>
  );
}

const GRADE = {
  simples: "lg:grid-cols-[minmax(0,1fr)_160px_160px_36px]",
  entrada: "lg:grid-cols-[minmax(0,1fr)_150px_130px_150px_130px_36px]",
  custo: "lg:grid-cols-[minmax(0,1fr)_130px_150px_170px_36px]",
};
