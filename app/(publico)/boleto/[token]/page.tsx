import type { Metadata } from "next";
import Link from "next/link";
import { AlertCircle, CheckCircle2, ChevronLeft, Download } from "lucide-react";
import { boletoDoLink, linkEncerrado, type LinkEncerrado } from "@/lib/financeiro/boleto-publico-server";
import { BotaoCopiar } from "@/components/financeiro/botao-copiar";
import { formatarData, formatarMoeda } from "@/lib/utils";
import { metadataDoBoleto } from "@/lib/publico/previa-server";
import { clienteNoPortalDoBoleto } from "@/lib/portal/boleto-server";
import { MSG_BOLETO_VENCIDO } from "@/lib/financeiro/boleto-vencido";

export const dynamic = "force-dynamic";

/** G5: a prévia do link com a empresa que cobra (nome e logo) e o vencimento, nunca o Frivo. Só a metadata: o boleto em si não muda */
export async function generateMetadata({ params }: { params: Promise<{ token: string }> }): Promise<Metadata> {
  return metadataDoBoleto((await params).token);
}

function textoDoLinkEncerrado(l: LinkEncerrado): string {
  const cobranca = l.numero ? `A cobrança ${l.numero}${l.empresa ? ` de ${l.empresa}` : ""}` : "";
  if (l.motivo === "PAGA") return `${cobranca} já foi paga${l.pagaEm ? ` em ${formatarData(l.pagaEm)}` : ""}. Não há nada a pagar.`;
  if (l.motivo === "RENEGOCIADA") return `${cobranca} foi renegociada. Este boleto não deve ser pago: valem as cobranças novas.`;
  return `Este link não está mais disponível. Se necessário, solicite novamente ${l.empresa ? `a ${l.empresa}` : "a quem enviou a cobrança"}.`;
}

/**
 * O boleto que o cliente abre pelo link do e-mail ou do WhatsApp, sem login e no celular: valor, vencimento, Pix (QR e
 * copia e cola), linha digitável e o PDF do banco. O link que não se paga mais diz por quê: paga, renegociada ou
 * indisponível (como no Conta Azul).
 */
export default async function BoletoPublicoPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const b = await boletoDoLink(token);
  const encerrado = b ? null : await linkEncerrado(token);
  const noPortal = await clienteNoPortalDoBoleto(token);

  return (
    <main className="mx-auto max-w-md space-y-4 px-4 py-6 sm:py-10" data-boleto-publico>
      {noPortal && (
        <Link href="/portal/dashboard" className="-my-3 inline-flex min-h-[44px] items-center gap-1 text-sm font-medium text-acento hover:underline" data-voltar-portal>
          <ChevronLeft className="w-4 h-4" aria-hidden /> Voltar ao portal
        </Link>
      )}
      {!b ? (
        <div className="bg-white rounded-card border border-surface-border flex items-start gap-3 p-5 text-sm text-ink" data-boleto-invalido={encerrado!.motivo}>
          {encerrado!.motivo === "PAGA" ? <CheckCircle2 className="h-5 w-5 shrink-0 text-ok-texto" aria-hidden /> : <AlertCircle className="h-5 w-5 shrink-0 text-atencao" aria-hidden />}
          <p>{textoDoLinkEncerrado(encerrado!)}</p>
        </div>
      ) : (
        <>
          <header className="bg-white rounded-card border border-surface-border p-5 space-y-3">
            <div className="flex items-center gap-3 min-w-0">
              {b.logo && (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={b.logo} alt="" className="h-9 w-auto max-w-[120px] object-contain shrink-0" data-empresa-logo />
              )}
              <p className="min-w-0 text-sm font-semibold text-ink break-words" data-empresa>{b.empresa}</p>
            </div>
            <div className="flex items-end justify-between gap-3">
              <div>
                <p className="text-xs text-ink-muted">Valor</p>
                <p className="text-2xl font-bold text-ink" data-valor>{formatarMoeda(b.valor)}</p>
              </div>
              <div className="text-right">
                <p className="text-xs text-ink-muted">Vencimento</p>
                <p className="text-base font-semibold text-ink" data-vencimento>{b.vencimento ? formatarData(b.vencimento) : "—"}</p>
                {b.semJuros && <p className="text-xs text-ink-muted" data-sem-juros>{b.semJuros}</p>}
              </div>
            </div>
            {b.vencido && <p className="text-sm text-ink" data-boleto-vencido>{MSG_BOLETO_VENCIDO}</p>}
            <p className="text-xs text-ink-muted">Cobrança {b.numero}</p>
          </header>

          {b.pix && (
            <section className="bg-white rounded-card border border-surface-border p-5 space-y-3" data-pix>
              <h2 className="text-base font-semibold text-ink">Pix</h2>
              {b.qrPix && (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={b.qrPix} alt="QR code do Pix" width={220} height={220} className="mx-auto w-56 h-56" data-qr-pix />
              )}
              <p className="font-mono text-xs text-ink break-all bg-surface-alt rounded-lg p-3" data-pix-copia-e-cola>{b.pix}</p>
              <BotaoCopiar texto={b.pix} rotulo="Copiar código Pix" aviso="Código Pix copiado" />
            </section>
          )}

          {b.linhaDigitavel && (
            <section className="bg-white rounded-card border border-surface-border p-5 space-y-3" data-linha>
              <h2 className="text-base font-semibold text-ink">Boleto</h2>
              <p className="font-mono text-sm text-ink break-all bg-surface-alt rounded-lg p-3" data-linha-digitavel>{b.linhaDigitavel}</p>
              <BotaoCopiar texto={b.linhaDigitavel.replace(/\D/g, "")} rotulo="Copiar linha digitável" aviso="Linha digitável copiada" />
            </section>
          )}

          <a href={b.urlPdf} target="_blank" rel="noopener"
            className="flex items-center justify-center gap-2 w-full rounded-lg border border-surface-border bg-white px-4 py-3 text-sm font-semibold text-ink hover:bg-surface-alt" data-pdf>
            <Download className="w-4 h-4" aria-hidden /> Baixar boleto em PDF
          </a>
        </>
      )}
    </main>
  );
}
