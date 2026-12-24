import Link from "next/link";
import { CalendarCheck, CalendarClock, ChevronLeft, ChevronRight, CreditCard, Info, Plus, Receipt, Wallet } from "lucide-react";
import { cn, formatarMoeda } from "@/lib/utils";
import { Kpi } from "@/components/ui/kpi";
import { StatusPill, type TomStatus } from "@/components/ui/status-pill";
import { contasParaBaixar, MSG_FATURA, podePagarFatura, ROTULO_SITUACAO_FATURA, rotuloMesFatura, type Fatura, type SituacaoFatura } from "@/lib/financeiro/fatura-cartao";
import { PagarFatura, type PagarFaturaProps } from "@/components/financeiro/pagar-fatura";
import { PrimeiraVez } from "@/components/ui/sem-dado";

/**
 * Cobrança C6 — a aba Faturas do cartão de crédito (no detalhe da conta financeira): a fatura escolhida (o ciclo, o
 * total, o pago e o que falta, os lançamentos e os pagamentos) e o histórico das faturas. Só lê: a fatura é a soma
 * dos movimentos do cartão (lib/financeiro/fatura-cartao). C7: o "Pagar fatura" na fatura com valor a pagar.
 */

export const TOM_SITUACAO_FATURA: Record<SituacaoFatura, TomStatus> = {
  ABERTA: "acento", FECHADA: "atencao", VENCIDA: "atrasado", PAGA_PARCIAL: "atencao", PAGA: "ok", SEM_LANCAMENTOS: "previsto", PASSOU: "previsto",
};

/** A que ainda não abriu (as parcelas dos próximos meses) aparece como Futura */
const rotuloDaFatura = (f: Fatura) => (f.futura && f.situacao === "ABERTA" ? "Futura" : ROTULO_SITUACAO_FATURA[f.situacao]);
const tomDaFatura = (f: Fatura): TomStatus => (f.futura && f.situacao === "ABERTA" ? "previsto" : TOM_SITUACAO_FATURA[f.situacao]);

const dia = (iso: string) => iso.split("-").reverse().join("/");
const diaCurto = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}`;

export interface FaturasCartaoProps {
  /** As faturas, da mais nova para a mais antiga (ou o motivo de não haver) */
  faturas: Fatura[] | null;
  /** Sem faturas: por quê (cartão sem os dias) */
  aviso?: string | null;
  /** A fatura escolhida ("AAAA-MM"); sem ela, a que está para pagar (ou a aberta) */
  mes: string | null;
  /** O link de cada fatura (mantém a aba) */
  hrefFatura: (mes: string) => string;
  /** O link para completar o cadastro do cartão */
  /** null: somente leitura (Contador), sem o atalho para editar o cartão */
  hrefEditar: string | null;
  /** C7: o que o "Pagar fatura" precisa (sem isto, o botão não aparece: cartão inativo ou somente leitura) */
  pagar?: Omit<PagarFaturaProps, "mes" | "aPagar" | "baixas"> | null;
  /** "Adicionar lançamento" (padrão Conta Azul): a Nova despesa com este cartão; sem ele, o botão não aparece */
  hrefAdicionar?: string | null;
}

/** A fatura que abre: a pedida; senão, a mais antiga ainda a pagar (fechada, vencida, paga em parte); senão, a aberta */
export function faturaInicial(faturas: readonly Fatura[], mes: string | null): Fatura | null {
  const pedida = mes ? faturas.find((f) => f.mes === mes) : null;
  if (pedida) return pedida;
  const aPagar = faturas.filter((f) => ["FECHADA", "VENCIDA", "PAGA_PARCIAL"].includes(f.situacao));
  return aPagar[aPagar.length - 1] ?? faturas.find((f) => f.situacao === "ABERTA" && !f.futura) ?? faturas[0] ?? null;
}

export function FaturasCartao({ faturas, aviso, mes, hrefFatura, hrefEditar, pagar, hrefAdicionar }: FaturasCartaoProps) {
  if (!faturas) {
    return (
      <div className="rounded-card border border-atencao/30 bg-atencao-claro px-4 py-3 text-sm text-atencao-texto flex items-start gap-2" data-faturas-aviso>
        <Info className="w-4 h-4 mt-0.5 shrink-0" />
        <p>{aviso ?? MSG_FATURA.semDias}{hrefEditar && <> <Link href={hrefEditar} className="font-medium underline">Editar o cartão</Link></>}</p>
      </div>
    );
  }
  const f = faturaInicial(faturas, mes);
  if (!f) return null;
  const i = faturas.indexOf(f);
  const maisNova = i > 0 ? faturas[i - 1] : null;
  const maisAntiga = i < faturas.length - 1 ? faturas[i + 1] : null;
  // A dívida fica na última fechada até esta fechar: na aberta, só o aviso, com o caminho para pagar
  const faltaDaAnterior = f.situacao === "ABERTA" && !f.futura && maisAntiga && maisAntiga.aPagar > 0 ? maisAntiga : null;
  const seta = "inline-flex items-center justify-center w-9 h-9 rounded-lg border border-surface-border bg-white text-ink-muted hover:text-ink hover:bg-surface-alt";

  return (
    <div className="space-y-4" data-faturas-cartao>
      <section className="bg-white border border-surface-border rounded-card shadow-card p-4 space-y-4" data-fatura={f.mes}>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            {maisAntiga ? <Link href={hrefFatura(maisAntiga.mes)} className={seta} aria-label={`Fatura de ${rotuloMesFatura(maisAntiga.mes)}`} data-fatura-anterior><ChevronLeft className="w-4 h-4" /></Link>
              : <span className={cn(seta, "opacity-40")} aria-hidden><ChevronLeft className="w-4 h-4" /></span>}
            <h2 className="font-display text-lg font-semibold text-ink min-w-[9rem] text-center" data-fatura-titulo>Fatura de {rotuloMesFatura(f.mes)}</h2>
            {maisNova ? <Link href={hrefFatura(maisNova.mes)} className={seta} aria-label={`Fatura de ${rotuloMesFatura(maisNova.mes)}`} data-fatura-proxima><ChevronRight className="w-4 h-4" /></Link>
              : <span className={cn(seta, "opacity-40")} aria-hidden><ChevronRight className="w-4 h-4" /></span>}
          </div>
          <div className="flex items-center gap-3">
            <StatusPill tom={tomDaFatura(f)} data-fatura-situacao={f.situacao}>{rotuloDaFatura(f)}</StatusPill>
            {pagar && podePagarFatura(f) && <PagarFatura key={`${f.mes}-${f.aPagar}`} {...pagar} mes={f.mes} aPagar={f.aPagar} baixas={contasParaBaixar(faturas, f.mes).length} />}
          </div>
        </div>

        <dl className="grid grid-cols-2 lg:grid-cols-5 gap-3">
          <Kpi icone={CalendarClock} rotulo="Fechamento">{dia(f.fechamento)}</Kpi>
          <Kpi icone={CalendarCheck} rotulo="Vencimento">{dia(f.vencimento)}</Kpi>
          <Kpi icone={Receipt} rotulo="Total da fatura"><span data-fatura-total>{formatarMoeda(f.total)}</span></Kpi>
          <Kpi icone={Wallet} rotulo="Pago"><span data-fatura-pago>{formatarMoeda(f.pago)}</span></Kpi>
          <Kpi icone={CreditCard} rotulo="A pagar" className="col-span-2 lg:col-span-1"><span data-fatura-a-pagar>{formatarMoeda(f.aPagar)}</span></Kpi>
        </dl>

        {f.passou > 0 && maisNova && (
          <p className="text-sm text-ink" data-fatura-passou>
            Faltaram <b className="tabular-nums">{formatarMoeda(f.passou)}</b>, somados na <Link href={hrefFatura(maisNova.mes)} className="text-primary-700 underline">fatura de {rotuloMesFatura(maisNova.mes)}</Link>.
          </p>
        )}
        {faltaDaAnterior && (
          <p className="text-sm text-ink" data-fatura-falta-anterior>
            Faltam <b className="tabular-nums">{formatarMoeda(faltaDaAnterior.aPagar)}</b> da <Link href={hrefFatura(faltaDaAnterior.mes)} className="text-primary-700 underline">fatura de {rotuloMesFatura(faltaDaAnterior.mes)}</Link>.
          </p>
        )}
        {(f.creditoAnterior > 0 || f.credito > 0) && (
          <ul className="text-sm text-ink space-y-1" data-fatura-creditos>
            {f.creditoAnterior > 0 && <li data-fatura-credito-anterior>Crédito da fatura anterior abatido: <b className="tabular-nums">{formatarMoeda(f.creditoAnterior)}</b></li>}
            {f.credito > 0 && <li data-fatura-credito>Crédito para a próxima fatura: <b className="tabular-nums">{formatarMoeda(f.credito)}</b></li>}
          </ul>
        )}

        <p className="text-xs text-ink-muted" data-fatura-ciclo>
          Lançamentos de {dia(f.inicio)} a {dia(f.fim)}. {MSG_FATURA.ciclo}
        </p>
      </section>

      <section className="bg-white border border-surface-border rounded-card shadow-card overflow-hidden" data-fatura-lancamentos>
        <header className="flex items-center justify-between gap-3 px-4 py-2 min-h-11 border-b border-surface-border">
          <h3 className="text-sm font-semibold text-ink">Lançamentos <span className="text-ink-muted font-normal">({f.lancamentos.length})</span></h3>
          {hrefAdicionar && (
            <Link href={hrefAdicionar} className="inline-flex items-center gap-1 min-h-11 sm:min-h-0 text-sm font-medium text-acento hover:underline" data-adicionar-lancamento>
              <Plus className="w-4 h-4" aria-hidden />Adicionar lançamento
            </Link>
          )}
        </header>
        {f.lancamentos.length === 0 && f.saldoAnterior <= 0 ? (
          <PrimeiraVez frase={MSG_FATURA.vazia} data-fatura-vazia />
        ) : (
          <>
            <div className="hidden sm:block overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="bg-surface-alt text-xs text-ink-muted">
                  <tr>
                    <th className="px-4 py-2 text-left font-medium">Data</th>
                    <th className="px-3 py-2 text-left font-medium">Descrição</th>
                    <th className="px-3 py-2 text-left font-medium">Fornecedor</th>
                    <th className="px-4 py-2 text-right font-medium">Valor</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-surface-border">
                  {f.saldoAnterior > 0 && (
                    <tr data-saldo-anterior>
                      <td className="px-4 py-2" />
                      <td colSpan={2} className="px-3 py-2 text-ink">Saldo anterior</td>
                      <td className="px-4 py-2 text-right tabular-nums whitespace-nowrap text-ink">{formatarMoeda(f.saldoAnterior)}</td>
                    </tr>
                  )}
                  {f.lancamentos.map((l) => (
                    <tr key={l.id} data-lancamento-fatura={l.id}>
                      <td className="px-4 py-2 tabular-nums text-ink-muted whitespace-nowrap">{dia(l.dia)}</td>
                      <td className="px-3 py-2">
                        <Descricao l={l} />
                      </td>
                      <td className="px-3 py-2 text-ink-muted">{l.nome}</td>
                      <td className={cn("px-4 py-2 text-right tabular-nums whitespace-nowrap", l.sinal < 0 ? "text-ok-texto" : "text-ink")}>
                        {l.sinal < 0 ? `− ${formatarMoeda(l.valor)}` : formatarMoeda(l.valor)}
                      </td>
                    </tr>
                  ))}
                </tbody>
                <tfoot className="border-t border-surface-border">
                  <tr>
                    <td colSpan={3} className="px-4 py-2 text-right text-xs font-medium uppercase tracking-wide text-ink-muted">Total da fatura</td>
                    <td className="px-4 py-2 text-right tabular-nums font-semibold">{formatarMoeda(f.total)}</td>
                  </tr>
                </tfoot>
              </table>
            </div>
            <ul className="sm:hidden divide-y divide-surface-border">
              {f.saldoAnterior > 0 && (
                <li className="px-4 py-3 flex items-start justify-between gap-3 text-ink" data-saldo-anterior-cartao>
                  <span>Saldo anterior</span><span className="tabular-nums whitespace-nowrap font-medium">{formatarMoeda(f.saldoAnterior)}</span>
                </li>
              )}
              {f.lancamentos.map((l) => (
                <li key={l.id} className="px-4 py-3 space-y-1" data-lancamento-cartao={l.id}>
                  <div className="flex items-start justify-between gap-3">
                    <Descricao l={l} />
                    <span className={cn("tabular-nums whitespace-nowrap font-medium", l.sinal < 0 ? "text-ok-texto" : "text-ink")}>
                      {l.sinal < 0 ? `− ${formatarMoeda(l.valor)}` : formatarMoeda(l.valor)}
                    </span>
                  </div>
                  <p className="text-xs text-ink-muted">{diaCurto(l.dia)} · {l.nome}</p>
                </li>
              ))}
            </ul>
          </>
        )}
      </section>

      {f.pagamentos.length > 0 && (
        <section className="bg-white border border-surface-border rounded-card shadow-card p-4 space-y-2" data-fatura-pagamentos>
          <h3 className="text-sm font-semibold text-ink">Pagamentos desta fatura</h3>
          <ul className="divide-y divide-surface-border text-sm">
            {f.pagamentos.map((p) => (
              <li key={p.id} className="py-2 flex items-start justify-between gap-3" data-pagamento-fatura={p.id}>
                <span className="min-w-0">
                  <span className="block text-ink">{p.descricao}</span>
                  <span className="block text-xs text-ink-muted">{dia(p.dia)} · de {p.nome}</span>
                  {p.valorTransferencia != null && (
                    <span className="block text-xs text-ink-muted" data-pagamento-dividido>Parte da transferência de {formatarMoeda(p.valorTransferencia)}, dividida com outra fatura</span>
                  )}
                </span>
                <span className="tabular-nums whitespace-nowrap text-ok-texto">{formatarMoeda(p.valor)}</span>
              </li>
            ))}
          </ul>
          <p className="text-xs text-ink-muted">{MSG_FATURA.pagamento}</p>
        </section>
      )}

      <section className="bg-white border border-surface-border rounded-card shadow-card overflow-hidden" data-historico-faturas>
        <header className="px-4 py-3 border-b border-surface-border">
          <h3 className="text-sm font-semibold text-ink">Todas as faturas</h3>
        </header>
        <ul className="divide-y divide-surface-border text-sm">
          {faturas.map((x) => (
            <li key={x.mes}>
              <Link href={hrefFatura(x.mes)} aria-current={x.mes === f.mes ? "true" : undefined} data-item-fatura={x.mes}
                className={cn("flex items-center justify-between gap-3 px-4 py-2.5 hover:bg-surface-alt", x.mes === f.mes && "bg-acento-claro/40")}>
                <span className="min-w-0">
                  <span className="block font-medium text-ink">{rotuloMesFatura(x.mes)}</span>
                  <span className="block text-xs text-ink-muted">vence {dia(x.vencimento)}</span>
                </span>
                <span className="flex items-center gap-3">
                  <span className="tabular-nums text-ink">{formatarMoeda(x.total)}</span>
                  <StatusPill tamanho="sm" tom={tomDaFatura(x)}>{rotuloDaFatura(x)}</StatusPill>
                </span>
              </Link>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}

function Descricao({ l }: { l: Fatura["lancamentos"][number] }) {
  const texto = (
    <>
      {l.numero && <span className="text-ink-muted mr-2">{l.numero}</span>}
      {l.descricao}
      {l.parcela && <span className="text-ink-muted"> ({l.parcela})</span>}
    </>
  );
  return l.href
    ? <Link href={l.href} className="min-w-0 text-ink hover:text-primary-700 hover:underline" data-abrir-lancamento>{texto}</Link>
    : <span className="min-w-0 text-ink">{texto}</span>;
}
