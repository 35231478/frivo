"use client";

import { useEffect, useRef, useState } from "react";
import { Plus, SplitSquareHorizontal, X } from "lucide-react";
import { cn, formatarMoeda } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { InputDinheiro } from "@/components/ui/input-dinheiro";
import { FormField } from "@/components/ui/form-field";
import { Modal } from "@/components/ui/modal";
import { SeletorCadastro } from "@/components/cadastros/seletor-cadastro";
import { SeletorCategoria } from "@/components/financeiro/seletor-categoria";
import type { ItemCadastro } from "@/lib/cadastros/opcoes";
import type { TipoCategoria } from "@/lib/financeiro/plano-categorias";
import {
  MIN_LINHAS_RATEIO, ajustarCentros, centroUnico, comCentroUnico, comPercentual, linhaVazia, motivoCentrosInvalidos, percentualDoValor, rotuloCentros,
  somaValores, type CentroRateio, type LinhaRateio,
} from "@/lib/financeiro/rateio";

const AJUDA_RATEIO = "Divida o valor entre categorias; a soma precisa dar o valor da conta. Os centavos que sobram vão para a primeira linha.";
const AJUDA_CENTROS = "O valor da linha dividido entre centros de custo. Valor e % andam juntos, sobre o valor da linha, e a soma tem que dar o valor da linha.";

const cent = (v: number) => Math.round(v * 100);
const fmtPct = (v: number) => v.toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
/** "35,14", "35.14" ou "35,14 %": com vírgula, o ponto é de milhar; sem ela, o ponto é a casa decimal */
const lerPct = (t: string): number | null => {
  const s = t.replace(/\s|%/g, "");
  const n = Number(s.includes(",") ? s.replace(/\./g, "").replace(",", ".") : s);
  return s && Number.isFinite(n) ? n : null;
};

/** % com vírgula: o texto fica livre enquanto a pessoa digita; fora do foco, segue o valor (que pode mudar pelo valor em R$) */
function InputPercentual({ valor, onChange, rotulo, ...dados }: { valor: number; onChange: (v: number) => void; rotulo: string } & Record<`data-${string}`, string>) {
  const [texto, setTexto] = useState(() => fmtPct(valor));
  const focado = useRef(false);
  useEffect(() => { if (!focado.current) setTexto(fmtPct(valor)); }, [valor]);
  return (
    <div className="relative">
      <Input {...dados} type="text" inputMode="decimal" autoComplete="off" aria-label={rotulo} value={texto} className="pr-7 text-right tabular-nums"
        onFocus={() => { focado.current = true; }}
        onChange={(e) => { setTexto(e.target.value); const n = lerPct(e.target.value); if (n != null) onChange(n); }}
        onBlur={() => { focado.current = false; setTexto(fmtPct(valor)); }} />
      <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-sm text-ink-muted" aria-hidden>%</span>
    </div>
  );
}

/** "Total R$ 1.850,00 de R$ 1.850,00" (em vermelho enquanto não fecha) */
function TotalRateio({ soma, total, ...dados }: { soma: number; total: number } & Record<`data-${string}`, string>) {
  const fecha = cent(soma) === cent(total);
  return (
    <p className={cn("text-sm tabular-nums", fecha ? "text-ink-muted" : "text-atrasado-texto font-medium")} aria-live="polite" {...dados} data-fecha={fecha ? "" : undefined}>
      Total <strong className="font-semibold">{formatarMoeda(soma)}</strong> de {formatarMoeda(total)}
    </p>
  );
}

/**
 * O BLOCO DO RATEIO (docs/contas-receber/proposta.md, 1.6): no lugar dos campos Categoria e Centro de custo, as linhas
 * com Categoria, Valor, %, Centro de custo, o botão "Rateio de centro de custo" e o [x]; embaixo, "+ Adicionar
 * categoria" e o total. Genérico (docs/contas-pagar/componente-comum.md, item 6): recebe o tipo das categorias, o valor
 * da conta e as linhas; nada de receita aqui dentro. As regras (conferir e dividir) são as de lib/financeiro/rateio.ts.
 *
 * Com uma linha só não é rateio: remover a penúltima chama `onDesligar` com a linha que fica (a tela desliga a chave e
 * volta aos campos de sempre com a categoria e o centro dela).
 */
export function BlocoRateio({ tipoCategoria, total, linhas, onChange, onDesligar, categorias, compacto = false }: {
  tipoCategoria: TipoCategoria;
  /** O valor da conta: o % de cada linha é sobre ele */
  total: number;
  linhas: LinhaRateio[];
  onChange: (linhas: LinhaRateio[]) => void;
  /** Sobrou uma linha: a tela desliga o rateio (sem isto, o bloco só avisa) */
  onDesligar?: (linha: LinhaRateio) => void;
  /** As categorias já carregadas (a lista tem); sem elas, cada seletor busca */
  categorias?: ItemCadastro[];
  /**
   * Num modal (o Editar), a largura é a do modal e não a da tela: o breakpoint lg da tela não diz se cabe. Compacto =
   * sempre as linhas empilhadas (categoria; valor e %; centro; botões), como no celular.
   */
  compacto?: boolean;
}) {
  const [centrosDe, setCentrosDe] = useState<number | null>(null);
  const mudar = (i: number, l: LinhaRateio) => onChange(linhas.map((x, k) => (k === i ? l : x)));
  const mudarValor = (i: number, v: number) => mudar(i, ajustarCentros({ ...linhas[i], valor: v, percentual: percentualDoValor(v, total) }));
  // O centavo que sobra pode mudar a primeira linha também: os centros das que mudaram de valor acompanham
  const mudarPct = (i: number, p: number) => onChange(comPercentual(linhas, i, p, total).map((l, k) => (k === i || l.valor !== linhas[k].valor ? ajustarCentros(l) : l)));
  const remover = (i: number) => {
    const resto = linhas.filter((_, k) => k !== i);
    if (resto.length < MIN_LINHAS_RATEIO && onDesligar) onDesligar(resto[0] ?? linhaVazia());
    else onChange(resto);
  };
  // As categorias já escolhidas nas outras linhas não são oferecidas de novo (categoria não repete)
  const usadas = (i: number) => new Set(linhas.filter((_, k) => k !== i).map((l) => l.categoriaId).filter(Boolean));
  const itensDaLinha = (i: number) => (categorias ? categorias.filter((c) => !usadas(i).has(c.id)) : undefined);

  return (
    <FormField label="Categorias do rateio" name="rateio" required dica={AJUDA_RATEIO}>
      <div className="space-y-2" data-rateio>
        <div className={cn("hidden gap-2 text-xs font-medium text-ink-muted px-0.5", !compacto && "lg:grid lg:grid-cols-[minmax(0,2fr)_150px_110px_minmax(0,1.5fr)_auto]")} aria-hidden>
          <span>Categoria</span><span>Valor</span><span>%</span><span>Centro de custo</span><span className="w-[13.5rem]" />
        </div>
        {linhas.map((l, i) => {
          const unico = centroUnico(l);
          const varios = l.centros.length > 1;
          return (
            <div key={i} className={cn("grid grid-cols-2 gap-2 items-center rounded-lg border border-surface-border p-2", !compacto && "lg:grid-cols-[minmax(0,2fr)_150px_110px_minmax(0,1.5fr)_auto] lg:border-0 lg:p-0")} data-linha-rateio={i}>
              <div className={cn("col-span-2", !compacto && "lg:col-span-1")}>
                <SeletorCategoria tipo={tipoCategoria} itens={itensDaLinha(i)} valor={l.categoriaId} placeholder=""
                  onChange={(v) => mudar(i, { ...l, categoriaId: v })} />
              </div>
              <InputDinheiro valor={l.valor || null} onChange={(v) => mudarValor(i, v ?? 0)} aria-label={`Valor da linha ${i + 1}`} data-valor-rateio={i} />
              <InputPercentual valor={percentualDoValor(l.valor, total)} onChange={(p) => mudarPct(i, p)} rotulo={`Percentual da linha ${i + 1}`} data-pct-rateio={String(i)} />
              <div className={cn("col-span-2 min-w-0", !compacto && "lg:col-span-1")}>
                {varios
                  ? <button type="button" onClick={() => setCentrosDe(i)} className="w-full text-left text-sm px-3 py-2 rounded-lg border border-surface-border bg-surface-alt/40 text-ink hover:border-primary-300" data-centros-linha={i}>
                      {rotuloCentros(l.centros.length)}
                    </button>
                  : <SeletorCadastro entidade="centros-custo" valor={unico ?? ""} vazio="" onChange={(v) => mudar(i, comCentroUnico(l, v || null))} />}
              </div>
              <div className={cn("col-span-2 flex items-center justify-end gap-1", !compacto && "lg:col-span-1")}>
                <Button type="button" variant="ghost" size="sm" onClick={() => setCentrosDe(i)} disabled={!(l.valor > 0)}
                  title={l.valor > 0 ? undefined : "Informe o valor da linha antes"} data-abrir-rateio-centros={i}>
                  <SplitSquareHorizontal className="w-4 h-4" aria-hidden /> Rateio de centro de custo
                </Button>
                <Button type="button" variant="ghost" size="sm" onClick={() => remover(i)} aria-label={`Remover a linha ${i + 1}`} data-remover-linha-rateio={i}>
                  <X className="w-4 h-4" aria-hidden />
                </Button>
              </div>
            </div>
          );
        })}
        <div className="flex items-center justify-between gap-3 flex-wrap pt-1">
          <Button type="button" variant="ghost" size="sm" onClick={() => onChange([...linhas, linhaVazia()])} data-adicionar-categoria>
            <Plus className="w-4 h-4" aria-hidden /> Adicionar categoria
          </Button>
          <TotalRateio soma={somaValores(linhas)} total={total} data-total-rateio="" />
        </div>
        {centrosDe !== null && linhas[centrosDe] && (
          <RateioCentros linha={linhas[centrosDe]} numero={centrosDe + 1}
            onFechar={() => setCentrosDe(null)}
            onAplicar={(centros) => { mudar(centrosDe, { ...linhas[centrosDe], centros }); setCentrosDe(null); }} />
        )}
      </div>
    </FormField>
  );
}

/** "Rateio de centro de custo": o valor da linha dividido entre centros (centro, valor, %), somando o valor da linha */
function RateioCentros({ linha, numero, onFechar, onAplicar }: {
  linha: LinhaRateio; numero: number; onFechar: () => void; onAplicar: (centros: CentroRateio[]) => void;
}) {
  const vazio = (): CentroRateio => ({ centroCustoId: "", valor: 0, percentual: 0 });
  // Abre com os centros da linha (ou um só, com o valor todo) e, quando há um só, uma linha em branco para o 2º
  const [centros, setCentros] = useState<CentroRateio[]>(() => {
    const atuais = linha.centros.length ? linha.centros.map((c) => ({ ...c })) : [{ centroCustoId: "", valor: linha.valor, percentual: 100 }];
    return atuais.length > 1 ? atuais : [...atuais, vazio()];
  });
  const [erro, setErro] = useState("");
  const mudar = (i: number, c: CentroRateio) => { setErro(""); setCentros((xs) => xs.map((x, k) => (k === i ? c : x))); };
  const mudarValor = (i: number, v: number) => mudar(i, { ...centros[i], valor: v, percentual: percentualDoValor(v, linha.valor) });
  const mudarPct = (i: number, p: number) => { setErro(""); setCentros((xs) => comPercentual(xs, i, p, linha.valor)); };
  function aplicar() {
    // Linha em branco (sem centro e sem valor) não conta
    const validos = centros.filter((c) => c.centroCustoId || c.valor > 0);
    const motivo = motivoCentrosInvalidos(linha.valor, validos);
    if (motivo) { setErro(motivo); return; }
    onAplicar(validos.map((c) => ({ ...c, percentual: percentualDoValor(c.valor, linha.valor) })));
  }
  return (
    <Modal aberto onFechar={onFechar} titulo="Rateio de centro de custo" tamanho="lg" folha>
      <div className="space-y-3" data-rateio-centros={numero - 1}>
        <FormField label={`Centros de custo da linha ${numero}`} dica={AJUDA_CENTROS}>
          <div className="space-y-2">
            {centros.map((c, i) => (
              <div key={i} className="grid grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto] sm:grid-cols-[minmax(0,1fr)_130px_100px_auto] gap-2 items-center" data-centro-rateio={i}>
                {/* No celular o centro vai sozinho na linha (com 130px + 100px ao lado ele sumia); valor, % e o [x] embaixo */}
                <div className="col-span-3 sm:col-span-1 min-w-0">
                  <SeletorCadastro entidade="centros-custo" valor={c.centroCustoId} placeholder="" onChange={(v) => mudar(i, { ...c, centroCustoId: v })} />
                </div>
                <InputDinheiro valor={c.valor || null} onChange={(v) => mudarValor(i, v ?? 0)} aria-label={`Valor do centro ${i + 1}`} data-valor-centro={i} />
                <InputPercentual valor={percentualDoValor(c.valor, linha.valor)} onChange={(p) => mudarPct(i, p)} rotulo={`Percentual do centro ${i + 1}`} data-pct-centro={String(i)} />
                <Button type="button" variant="ghost" size="sm" onClick={() => { setErro(""); setCentros((xs) => xs.filter((_, k) => k !== i)); }} aria-label={`Remover o centro ${i + 1}`} data-remover-centro={i}>
                  <X className="w-4 h-4" aria-hidden />
                </Button>
              </div>
            ))}
          </div>
        </FormField>
        <div className="flex items-center justify-between gap-3 flex-wrap">
          <Button type="button" variant="ghost" size="sm" onClick={() => setCentros((xs) => [...xs, vazio()])} data-adicionar-centro>
            <Plus className="w-4 h-4" aria-hidden /> Adicionar centro de custo
          </Button>
          <TotalRateio soma={somaValores(centros)} total={linha.valor} data-total-centros="" />
        </div>
        {erro && <p role="alert" className="text-xs text-atrasado-texto font-medium" data-erro-centros>{erro}</p>}
        <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-2">
          <Button type="button" variant="secondary" onClick={onFechar}>Cancelar</Button>
          <Button type="button" onClick={aplicar} data-aplicar-centros>Aplicar</Button>
        </div>
      </div>
    </Modal>
  );
}

/** "Habilitar rateio": a chave liga e desliga do Conta Azul, ao lado da categoria (a Nova, o Editar da despesa e o da receita) */
export function ChaveRateio({ ligada, onChange }: { ligada: boolean; onChange: (ligada: boolean) => void }) {
  return (
    <label className="col-span-2 lg:col-span-1 flex items-center justify-between lg:flex-col lg:items-start lg:justify-start gap-1 cursor-pointer select-none" data-habilitar-rateio>
      <span className="text-sm font-medium lg:text-[13px] lg:leading-4 lg:font-normal text-ink">Habilitar rateio</span>
      <span className="relative inline-flex h-11 lg:h-10 items-center">
        <input type="checkbox" role="switch" checked={ligada} onChange={(e) => onChange(e.target.checked)} className="peer sr-only" />
        <span aria-hidden className="relative inline-flex h-[26px] w-[46px] shrink-0 rounded-full bg-surface-border transition-colors peer-checked:bg-acento peer-focus-visible:ring-2 peer-focus-visible:ring-acento peer-focus-visible:ring-offset-2 after:absolute after:top-[3px] after:left-[3px] after:h-5 after:w-5 after:rounded-full after:bg-white after:shadow after:transition-transform peer-checked:after:translate-x-5" />
      </span>
    </label>
  );
}
