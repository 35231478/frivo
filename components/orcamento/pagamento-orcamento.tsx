import { CheckCircle2, Download } from "lucide-react";
import { BotaoCopiar } from "@/components/financeiro/botao-copiar";
import { StatusPill } from "@/components/ui/status-pill";
import { MSG_BOLETO_VENCIDO } from "@/lib/financeiro/boleto-vencido";
import type { PagamentoDoOrcamento } from "@/lib/orcamentos/pagamento-publico-server";
import { formatarData, formatarMoeda } from "@/lib/utils";

const CODIGO = "font-mono text-ink break-all bg-surface-alt rounded-lg p-3";

/**
 * O quadro Pagamento da página do orçamento aprovado, fora do documento (não sai no PDF nem na impressão): o que já foi
 * pago, a primeira cobrança em aberto com o boleto ou o Pix da empresa, e as próximas só como lista. Vem pronto do
 * servidor (lib/orcamentos/pagamento-publico-server).
 */
export function PagamentoOrcamento({ pagamento }: { pagamento: PagamentoDoOrcamento | null }) {
  if (!pagamento) return null;
  const { pagas, atual, proximas } = pagamento;
  const doBoleto = atual?.boleto?.pix ? { codigo: atual.boleto.pix, qr: atual.boleto.qrPix } : null;
  const pix = atual?.pix ?? doBoleto;
  return (
    <section id="pagamento" aria-labelledby="titulo-pagamento" className="scroll-mt-4 bg-white border border-surface-border rounded-card p-5 md:p-6 space-y-5 print:hidden" data-pagamento-orcamento>
      <h2 id="titulo-pagamento" className="text-base font-bold text-ink">Pagamento</h2>

      {pagas.length > 0 && (
        <ul className="space-y-2" data-pagamento-pagas>
          {pagas.map((p, i) => (
            <li key={i} className="flex items-center justify-between gap-3 text-sm">
              <span className="flex min-w-0 items-center gap-2 text-ink">
                <CheckCircle2 className="w-4 h-4 shrink-0 text-ok-texto" aria-hidden />
                <span className="min-w-0">{p.rotulo} <span className="text-ok-texto font-medium" data-pago-em>· Pago{p.em ? ` em ${formatarData(p.em)}` : ""}</span></span>
              </span>
              <span className="shrink-0 tabular-nums text-ink">{formatarMoeda(p.valor)}</span>
            </li>
          ))}
        </ul>
      )}

      {atual && (
        <div className="grid gap-5 md:grid-cols-[minmax(0,1fr)_auto] md:gap-8" data-pagamento-atual={atual.boleto ? "boleto" : "pix"}>
          <div className="min-w-0 space-y-5">
            <div className="flex flex-wrap items-start justify-between gap-x-6 gap-y-2">
              <div>
                <p className="text-sm text-ink-muted">{atual.rotulo}</p>
                <p className="text-2xl font-bold text-ink tabular-nums" data-pagamento-valor>{formatarMoeda(atual.valor)}</p>
              </div>
              <div>
                <p className="text-sm text-ink-muted">Vencimento</p>
                <p className="flex items-center gap-2 text-base font-semibold text-ink tabular-nums" data-pagamento-vencimento>
                  {atual.vencimento ? formatarData(atual.vencimento) : "—"}
                  {atual.vencida && <StatusPill tom="atrasado" tamanho="sm">Vencido</StatusPill>}
                </p>
                {atual.boleto?.semJuros && <p className="text-xs text-ink-muted">{atual.boleto.semJuros}</p>}
              </div>
            </div>
            {atual.boleto?.vencido && <p className="text-sm text-ink">{MSG_BOLETO_VENCIDO}</p>}

            {pix && (
              <div className="space-y-3" data-pagamento-pix>
                <p className={`${CODIGO} text-xs`} data-pix-copia-e-cola>{pix.codigo}</p>
                <BotaoCopiar texto={pix.codigo} rotulo="Copiar código Pix" aviso="Código Pix copiado" />
                {atual.pix && <p className="text-sm text-ink-muted" data-confirmacao-da-empresa>Pix para {atual.pix.favorecido}. A confirmação do pagamento é feita pela empresa.</p>}
              </div>
            )}

            {atual.boleto && (
              <div className="space-y-3" data-pagamento-boleto>
                {atual.boleto.linhaDigitavel && (
                  <>
                    <p className={`${CODIGO} text-sm`} data-linha-digitavel>{atual.boleto.linhaDigitavel}</p>
                    <BotaoCopiar texto={atual.boleto.linhaDigitavel.replace(/\D/g, "")} rotulo="Copiar linha digitável" aviso="Linha digitável copiada" />
                  </>
                )}
                <a href={atual.boleto.urlPdf} target="_blank" rel="noopener" data-pdf
                  className="flex items-center justify-center gap-2 w-full rounded-lg border border-surface-border bg-white px-4 py-3 text-sm font-semibold text-ink hover:bg-surface-alt">
                  <Download className="w-4 h-4" aria-hidden /> Baixar boleto em PDF
                </a>
              </div>
            )}
            {!atual.rotulo.includes(atual.numero) && <p className="text-xs text-ink-muted">Cobrança {atual.numero}</p>}
          </div>
          {pix?.qr && (
            // No celular fica por último: quem paga no próprio aparelho usa o copia e cola
            // eslint-disable-next-line @next/next/no-img-element
            <img src={pix.qr} alt="QR code do Pix" width={220} height={220} className="mx-auto w-56 h-56" data-qr-pix />
          )}
        </div>
      )}

      {proximas.length > 0 && (
        <div data-pagamento-proximas={proximas.length}>
          <h3 className="text-sm font-semibold text-ink">Próximas parcelas</h3>
          <ul className="mt-1 divide-y divide-surface-linha">
            {proximas.map((p, i) => (
              <li key={i} className="flex items-center justify-between gap-3 py-2 text-sm tabular-nums">
                <span className="text-ink-muted">{p.rotulo} · {p.vencimento ? formatarData(p.vencimento) : "sem vencimento"}</span>
                <span className="text-ink">{formatarMoeda(p.valor)}</span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}
