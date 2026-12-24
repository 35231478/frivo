import { FileText } from "lucide-react";
import { AprovacaoMedicao } from "@/components/medicao/aprovacao-medicao";
import { ValoresDaFatura } from "@/components/portal/valores-da-fatura";
import type { APagarDaFatura } from "@/lib/financeiro/retencoes";
import { formatarMoeda, nomeMes } from "@/lib/utils";
import { linkDoCartaoDaFatura, tituloDaFaturaNoPortal, type ResumoDaFatura } from "@/lib/portal/fatura-portal";

const SEM_PERMISSAO = "Sem permissão para aprovar faturas. Fale com a empresa.";

/**
 * PC2-11 e PC2-12: a fatura que espera a aprovação do cliente, com o que está sendo cobrado (as OS e os itens)
 * e o "Ver a fatura", que abre o documento. O número vai sem o prefixo do escritório ("Fatura 9001").
 * `valor` nulo: o acesso não vê valores (permissão verValores), e os itens aparecem sem o valor.
 */
export function FaturaParaAprovar({ numero, mes, ano, valor, pagar = null, token, resumo, podeAprovar }: {
  numero: string;
  mes: number | null;
  ano: number | null;
  valor: number | null;
  /** Com impostos retidos: o destaque é o que o cliente paga, igual ao boleto */
  pagar?: APagarDaFatura | null;
  token: string;
  resumo: ResumoDaFatura;
  podeAprovar: boolean;
}) {
  const verValores = valor !== null;
  const link = linkDoCartaoDaFatura(token, { podeAprovar, verValores });
  return (
    <div className="px-5 py-4 space-y-3" data-fatura-para-aprovar>
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-sm font-semibold text-ink" data-fatura-rotulo>{mes ? `Fatura de ${nomeMes(mes).toLocaleLowerCase("pt-BR")}/${ano}` : "Fatura"}</p>
          <p className="text-xs text-ink-muted tabular-nums" data-fatura-numero>{tituloDaFaturaNoPortal(numero)}</p>
        </div>
        <div className="flex flex-col items-end gap-2 shrink-0">
          {verValores && !pagar && <p className="text-base font-semibold text-ink tabular-nums">{formatarMoeda(valor)}</p>}
          {verValores && pagar && <ValoresDaFatura pagar={pagar} />}
          {link && (
            <a href={link} target="_blank" rel="noopener noreferrer" className="btn-secondary touch-target" data-ver-fatura>
              <FileText className="w-4 h-4" aria-hidden /> Ver a fatura
            </a>
          )}
        </div>
      </div>

      {resumo.os.length > 0 && (
        <p className="text-xs text-ink-muted" data-fatura-os>
          <span className="font-medium text-ink">{resumo.os.length === 1 ? "OS" : "OS cobradas"}:</span> {resumo.os.join(", ")}
        </p>
      )}

      {resumo.itens.length > 0 && (
        <ul className="rounded-lg border border-surface-border divide-y divide-surface-linha text-sm" data-fatura-itens>
          {resumo.itens.map((i, n) => (
            <li key={n} className="px-3 py-2 flex items-start justify-between gap-3" data-fatura-item>
              <span className="min-w-0 text-ink">
                {i.quantidade !== 1 && <span className="text-ink-muted tabular-nums">{i.quantidade.toLocaleString("pt-BR")} × </span>}
                {i.descricao}
              </span>
              {verValores && <span className="shrink-0 tabular-nums text-ink">{formatarMoeda(i.valorTotal)}</span>}
            </li>
          ))}
          {resumo.restantes > 0 && (
            <li className="px-3 py-2 text-xs text-ink-muted" data-fatura-restantes>
              Mais {resumo.restantes} {resumo.restantes === 1 ? "item" : "itens"} na fatura.
            </li>
          )}
        </ul>
      )}

      {podeAprovar ? (
        <AprovacaoMedicao token={token} documento="fatura" />
      ) : (
        <p className="text-xs text-ink-subtle">{SEM_PERMISSAO}</p>
      )}
    </div>
  );
}
