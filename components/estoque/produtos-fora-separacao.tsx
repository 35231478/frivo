import Link from "next/link";
import { Info } from "lucide-react";
import { formatarQtd } from "@/lib/estoque/regras";
import { avisoProdutosFora, type ProdutoForaDaSeparacao } from "@/lib/estoque/separacao";

/**
 * QA-38: o produto do catálogo vendido como item da OS (fora de um serviço) não entra na separação. Em vez de a tela
 * dizer só "nada a separar", ela lista esses produtos, diz por que ficam de fora e leva à aba Comercial da OS, onde
 * o produto vira material de um serviço. `linkOs` = null para quem não abre a OS (só Estoque › separar); dentro da
 * própria OS, `onIrComercial` troca de aba sem recarregar.
 */
export function ProdutosForaSeparacao({ produtos, linkOs = null, onIrComercial }: { produtos: ProdutoForaDaSeparacao[]; linkOs?: string | null; onIrComercial?: () => void }) {
  if (!produtos.length) return null;
  return (
    <div className="flex items-start gap-2 rounded-lg border border-atencao/30 bg-atencao-claro/50 px-3 py-2.5 text-sm text-atencao-texto" data-produtos-fora-separacao={produtos.length}>
      <Info className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
      <div className="min-w-0 space-y-1">
        <p>{avisoProdutosFora(produtos.length)}</p>
        <ul className="text-xs space-y-0.5">
          {produtos.map((p) => (
            <li key={p.id} data-produto-fora={p.id}><span className="font-semibold">{p.descricao}</span> · {formatarQtd(p.quantidade)} {p.unidade}</li>
          ))}
        </ul>
        {onIrComercial
          ? <button type="button" onClick={onIrComercial} className="text-xs font-semibold text-primary-600 hover:underline" data-acao="ir-comercial">Abrir a aba Comercial</button>
          : linkOs && <Link href={linkOs} className="inline-block text-xs font-semibold text-primary-600 hover:underline" data-acao="ir-comercial">Abrir a aba Comercial da OS</Link>}
      </div>
    </div>
  );
}
