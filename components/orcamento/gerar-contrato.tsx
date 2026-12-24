import Link from "next/link";
import { FileSignature } from "lucide-react";
import { Dica } from "@/components/ui/dica";

const AJUDA = "Abre o contrato novo com o cliente, o local, a descrição e o valor deste orçamento, para conferir e salvar. Já faturado, os itens e o valor mensal ficam em branco.";

/**
 * OR-07: o orçamento comum aprovado vira contrato, já preenchido. O botão leva ao contrato novo com ?orcamentoId=;
 * o contrato salvo guarda a origem e o orçamento passa a mostrar o vínculo (nunca oferece outro). Aparece só com o
 * módulo Contratos ligado e Contratos › Criar (a mesma exigência do POST /api/contratos).
 */
export function GerarContrato({ orcamentoId }: { orcamentoId: string }) {
  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
      <p className="text-sm text-ink flex items-center gap-1">
        Sem contrato.
        <Dica texto={AJUDA} rotulo="Gerar contrato" lado="direita" />
      </p>
      <Link href={`/contratos/novo?orcamentoId=${encodeURIComponent(orcamentoId)}`} data-gerar-contrato
        className="btn-secondary inline-flex items-center justify-center gap-1.5 text-sm w-full sm:w-auto sm:ml-auto">
        <FileSignature className="w-4 h-4" aria-hidden /> Gerar contrato
      </Link>
    </div>
  );
}
