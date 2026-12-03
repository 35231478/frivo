/**
 * Anotações 01/12 — orçamento CANCELADO não vale: o documento (link do cliente, impressão e PDF, a versão interna
 * também) sai com a faixa destacada "CANCELADO - NÃO VÁLIDO".
 *  - Na tela: uma faixa vermelha no topo do documento.
 *  - Na impressão/PDF: a faixa e uma marca d'água na diagonal, em TODAS as páginas (elementos `position: fixed`
 *    repetem em cada folha impressa), com as cores forçadas (o navegador tira fundo na impressão por padrão).
 * O botão de aprovar não aparece (o link público só oferece a resposta a orçamento enviado; a rota recusa o resto).
 */
import { Ban } from "lucide-react";
import { documentoCancelado, TEXTO_CANCELADO } from "@/lib/orcamentos/documento-opcoes";

export function MarcaCancelado({ status }: { status: string | null | undefined }) {
  if (!documentoCancelado(status)) return null;
  return (
    <>
      <div role="alert" className="mb-4 flex items-center justify-center gap-2 rounded-md border-2 border-atrasado bg-atrasado-claro px-4 py-2 text-center text-base font-extrabold uppercase tracking-wider text-atrasado-texto print:hidden" data-marca-cancelado="tela">
        <Ban className="w-5 h-5 shrink-0" aria-hidden /> {TEXTO_CANCELADO}
      </div>
      {/* Impressão/PDF: em cada página — a faixa no topo e a marca d'água atravessada */}
      <div aria-hidden className="hidden print:block" data-marca-cancelado="impressao">
        <style>{`@media print { [data-faixa-cancelado], [data-marca-dagua-cancelado] { -webkit-print-color-adjust: exact; print-color-adjust: exact; } }`}</style>
        <div data-faixa-cancelado className="fixed inset-x-0 top-0 z-50 border-2 border-atrasado bg-atrasado py-1 text-center text-[13px] font-extrabold uppercase tracking-[0.2em] text-white">
          {TEXTO_CANCELADO}
        </div>
        <div data-marca-dagua-cancelado className="pointer-events-none fixed inset-0 z-40 flex items-center justify-center">
          <span className="-rotate-[30deg] whitespace-nowrap border-[6px] border-atrasado/40 px-6 py-2 text-[64px] font-black uppercase tracking-widest text-atrasado/25">
            {TEXTO_CANCELADO}
          </span>
        </div>
      </div>
    </>
  );
}
