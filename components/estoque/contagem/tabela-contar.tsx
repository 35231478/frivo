"use client";

import { useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { ArrowRight, CloudOff, Loader2, Plus, Search } from "lucide-react";
import type { Contagem, Dados, ProdutoBusca } from "@/components/estoque/contagem/contar";
import { CancelarContagem } from "@/components/estoque/contagem/acoes-contagem";
import { useAosPoucos } from "@/components/listagem/mostrar-mais";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { PrimeiraVez, SemResultado } from "@/components/ui/sem-dado";
import { Stepper } from "@/components/ui/stepper";
import { RodapeAcoes } from "@/components/ui/rodape-acoes";
import { RodapeTelaCheia, TelaCheia, useTelaCheia } from "@/components/ui/tela-cheia";
import { toast } from "@/components/ui/avisos";
import { PASSOS_INVENTARIO } from "@/lib/estoque/contagem";
import { filtrarItens, lerQuantidade, quantidadeVista, type ItemParaContar } from "@/lib/estoque/contagem-fila";
import { PLANILHA } from "@/lib/planilha";
import { cn } from "@/lib/utils";

interface Props { contagemId: string; contagem: Contagem; dados: Dados; lista: string; gestor: boolean }
const GRADE = "grid grid-cols-[7rem_minmax(0,1fr)_5rem_14rem] gap-3 items-center px-4";
const escrita = (q: number | null) => (q == null ? "" : String(q).replace(".", ","));

/**
 * QUANTIDADES no computador, como no Conta Azul: todos os produtos numa tabela, com a quantidade inventariada digitada na
 * linha. Enter vai para a linha de baixo. Cada quantidade é gravada ao sair do campo. Sem o saldo do sistema na tela.
 */
export function TabelaContar(props: Props) {
  return <TelaCheia titulo={props.dados.nome ?? props.dados.numero} lista={props.lista} aoLadoDoTitulo={<>{props.dados.numero} · {props.dados.local}{props.dados.categoria ? ` · ${props.dados.categoria}` : ""}</>}><Corpo {...props} /></TelaCheia>;
}

function Corpo({ contagemId, contagem, dados, lista, gestor }: Props) {
  const router = useRouter();
  const tela = useTelaCheia();
  const { itens, fila, prog, online, enviando, pendentes } = contagem;
  const [busca, setBusca] = useState("");
  const [soFaltam, setSoFaltam] = useState(false);
  const [digitado, setDigitado] = useState<Record<string, string>>({});
  const [invalidos, setInvalidos] = useState<Record<string, string>>({});
  const [fora, setFora] = useState<ProdutoBusca[] | null>(null);
  const [saindo, setSaindo] = useState(false);
  const tabela = useRef<HTMLDivElement>(null);
  const aberta = dados.situacao === "ABERTA";
  const vista = (i: ItemParaContar) => quantidadeVista(i, fila);
  // Só os que faltam: a linha que está sendo digitada fica até trocar de filtro
  const linhas = useMemo(() => filtrarItens(itens, busca).filter((i) => !soFaltam || i.produtoId in digitado || quantidadeVista(i, fila) == null), [itens, busca, soFaltam, digitado, fila]);
  const { visiveis, rodape } = useAosPoucos(linhas, `${busca}|${soFaltam}`);

  /** Grava a quantidade da linha; false = o que está escrito não vale */
  function gravar(i: ItemParaContar): boolean {
    const escrito = digitado[i.produtoId];
    if (escrito === undefined) return true;
    const antes = vista(i), q = lerQuantidade(escrito);
    if (q == null && !(escrito.trim() === "" && antes == null)) {
      setInvalidos((e) => ({ ...e, [i.produtoId]: escrito.trim() === "" ? "Informe a quantidade. Sem nenhum no local, 0." : "Quantidade inválida. Confira o campo." }));
      return false;
    }
    setInvalidos(({ [i.produtoId]: _, ...e }) => e);
    if (q != null && q !== antes) contagem.lancar(i, q);
    return true;
  }
  /** Tudo o que está escrito gravado e enviado; senão, a primeira linha com problema fica à vista */
  async function gravarTudo(): Promise<boolean> {
    const ruins = itens.filter((i) => !gravar(i));
    if (ruins.length) {
      setBusca(""); setSoFaltam(false);
      toast(ruins.length === 1 ? `${ruins[0].nome}: quantidade inválida.` : `${ruins.length} produtos com quantidade inválida.`, "erro");
      setTimeout(() => campo(ruins[0].produtoId)?.focus(), 0);
      return false;
    }
    return contagem.enviarTudo();
  }
  const campo = (id: string) => tabela.current?.querySelector<HTMLInputElement>(`[data-quantidade-inventariada="${CSS.escape(id)}"]`) ?? null;
  function andar(e: React.KeyboardEvent, i: ItemParaContar) {
    const passo = e.key === "Enter" || e.key === "ArrowDown" ? 1 : e.key === "ArrowUp" ? -1 : 0;
    if (!passo || e.ctrlKey || e.metaKey) return;
    e.preventDefault();
    const outro = visiveis[visiveis.findIndex((x) => x.produtoId === i.produtoId) + passo];
    if (outro) campo(outro.produtoId)?.focus(); else if (e.key === "Enter") gravar(i);
  }
  const executar = async (f: () => void | Promise<void>) => { setSaindo(true); try { if (await gravarTudo()) await f(); } finally { setSaindo(false); } };
  const sair = () => { if (tela) tela.voltar({ salvo: true }); else { router.push(lista); router.refresh(); } };

  return (
    <div className="space-y-4 pb-4" data-tabela-contar data-situacao={dados.situacao} data-sem-aviso="">
      <Stepper passos={PASSOS_INVENTARIO} atual={2} rotulo="Etapas do inventário" className="max-w-xl" />
      {!aberta && <p className="rounded-card bg-surface-alt px-3 py-2 text-sm text-ink-muted">Este inventário não está mais em andamento. Atualize a página.</p>}
      {contagem.erro && <p role="alert" className="text-sm text-atrasado">{contagem.erro}</p>}
      <section className="bg-white rounded-card shadow-card border border-surface-border overflow-hidden">
        <form className="flex flex-wrap items-center gap-3 px-4 py-3" onSubmit={(e) => { e.preventDefault(); if (busca.trim()) void contagem.buscarFora(busca.trim()).then(setFora); }}>
          <div className="relative w-80">
            <Search className="w-4 h-4 text-ink-subtle absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" aria-hidden />
            <Input value={busca} onChange={(e) => { setBusca(e.target.value); setFora(null); }} className="pl-9" placeholder="Pesquisar produtos" aria-label="Pesquisar por nome, SKU ou código de barras" data-busca />
          </div>
          {aberta && busca.trim() && <Button type="submit" variant="secondary" data-buscar-fora><Plus className="w-4 h-4" aria-hidden /> Pesquisar fora da lista</Button>}
          <div className="flex gap-1 p-1 bg-surface-alt rounded-lg text-sm font-semibold" role="tablist" aria-label="Produtos">
            {([[false, `Todos (${prog.total})`], [true, `Não contados (${prog.faltam})`]] as const).map(([v, rotulo]) => (
              <button key={rotulo.split(" ")[0]} type="button" role="tab" aria-selected={soFaltam === v} onClick={() => { setDigitado({}); setSoFaltam(v); }} data-so-faltam={String(v)}
                className={cn("px-3 py-1 rounded-md", soFaltam === v ? "bg-white shadow-sm text-ink" : "text-ink-muted")}>{rotulo}</button>
            ))}
          </div>
          <span className="ml-auto flex items-center gap-3 text-sm text-ink-muted">
            {(!online || pendentes > 0) && <span className="inline-flex items-center gap-1 text-atencao-texto" data-fila={pendentes}>{!online ? <CloudOff className="w-4 h-4" aria-hidden /> : enviando ? <Loader2 className="w-4 h-4 animate-spin" aria-hidden /> : null} {pendentes} a enviar</span>}
            <span data-progresso role="status">{prog.contados}/{prog.total} contados{dados.recontagem ? " · recontagem" : ""}</span>
          </span>
        </form>
        {fora && (
          <div className="px-4 pb-3 space-y-2" data-incluir>
            {fora.length === 0 && <p className="text-sm text-ink-muted">{online ? "Nenhum produto fora da lista com esse nome ou código." : "Sem sinal para buscar fora da lista."}</p>}
            {fora.map((p) => (
              <Button key={p.id} type="button" variant="secondary" size="sm" className="mr-2" data-incluir-produto={p.id}
                onClick={() => { contagem.incluir({ produtoId: p.id, nome: p.nome, codigo: p.codigo, gtin: p.gtin, unidade: p.unidade, quantidade: null, incluido: true }); setFora(null); setBusca(p.nome); setTimeout(() => campo(p.id)?.focus(), 30); }}>
                <Plus className="w-4 h-4" aria-hidden /> {p.nome}
              </Button>
            ))}
          </div>
        )}
        <div role="table" aria-label="Quantidades do inventário" ref={tabela}>
          <div role="row" className={cn(GRADE, "py-2 border-y border-surface-border bg-surface-alt text-xs font-semibold text-ink-muted")}>
            <span role="columnheader">SKU</span><span role="columnheader">Produto</span><span role="columnheader">U.M</span><span role="columnheader" className="text-right">Quantidade inventariada</span>
          </div>
          {visiveis.map((i) => {
            const erro = invalidos[i.produtoId];
            return (
              <div role="row" key={i.produtoId} className={cn(GRADE, "py-1.5 border-b border-surface-border text-sm")} data-item={i.produtoId}>
                <span role="cell" className="text-ink-muted tabular-nums">{i.codigo ?? "—"}</span>
                <span role="cell" className="min-w-0 truncate text-ink" title={i.nome}>{i.nome}{i.onde && <span className="text-xs text-ink-muted" data-onde> · {i.onde}</span>}{(i.recontar || i.incluido) && <span className="text-xs text-ink-muted"> · {i.recontar ? "recontar" : "incluído"}</span>}</span>
                <span role="cell" className="text-ink-muted">{i.unidade}</span>
                <span role="cell">
                  <Input inputMode="decimal" disabled={!aberta} className={cn(PLANILHA.numero, "h-9")} error={!!erro} aria-label={`Quantidade inventariada de ${i.nome} (${i.unidade})`} aria-invalid={!!erro}
                    value={digitado[i.produtoId] ?? escrita(vista(i))} onChange={(e) => setDigitado((d) => ({ ...d, [i.produtoId]: e.target.value }))}
                    onFocus={(e) => e.target.select()} onBlur={() => gravar(i)} onKeyDown={(e) => andar(e, i)} data-quantidade-inventariada={i.produtoId} />
                  {erro && <span role="alert" className="block text-xs text-atrasado text-right mt-0.5">{erro}</span>}
                </span>
              </div>
            );
          })}
          {visiveis.length === 0 && (busca
            ? <SemResultado busca={busca} rotulo="Limpar pesquisa" onLimpar={() => setBusca("")} data-nada />
            : <PrimeiraVez frase="Todos os produtos foram contados." data-nada />)}
          {rodape}
        </div>
      </section>
      {aberta && (
        <RodapeTelaCheia>
          <div className="flex items-center justify-between gap-3">
            {gestor ? <CancelarContagem id={contagemId} numero={dados.numero} depois={lista} /> : <span />}
            <div className="flex items-center gap-2">
              <Button type="button" variant="secondary" disabled={saindo} onClick={() => void executar(() => { toast("Inventário salvo. Continue em Estoque › Inventários."); sair(); })} data-salvar-depois>Salvar para depois</Button>
              {gestor
                ? <Button type="button" loading={saindo} disabled={!prog.contados && !Object.values(digitado).some((v) => v.trim())} onClick={() => void executar(() => { router.replace(`${lista}/${contagemId}`); router.refresh(); })} data-continuar>Continuar <ArrowRight className="w-4 h-4" aria-hidden /></Button>
                : <Button type="button" loading={saindo} onClick={() => void executar(() => contagem.concluir(sair))} data-concluir>Concluir inventário</Button>}
            </div>
          </div>
        </RodapeTelaCheia>
      )}
      {!aberta && <RodapeTelaCheia><RodapeAcoes>{null}</RodapeAcoes></RodapeTelaCheia>}
    </div>
  );
}
