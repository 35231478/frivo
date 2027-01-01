import { AlertTriangle } from "lucide-react";
import { LinkSePode } from "@/components/ui/link-se-pode";
import { Dica } from "@/components/ui/dica";
import { formatarQtd } from "@/lib/estoque/regras";
import { formatarMoeda } from "@/lib/utils";
import type { ADesfazer } from "@/lib/compras/nota-cancelada-server";

/** A nota lançada que o emitente cancelou: o que ela deixou no estoque e no Contas a pagar. Nada é desfeito sozinho. */
export function NotaCanceladaADesfazer({ aDesfazer: { estoque, contas, compra }, veContasPagar, podeDevolver }: { aDesfazer: ADesfazer; veContasPagar: boolean; podeDevolver: boolean }) {
  const nada = !estoque.length && !contas.length && !compra;
  const link = "font-semibold underline";
  return (
    <div className="flex items-start gap-2 rounded-lg border border-atencao/20 bg-atencao-claro px-3 py-2 text-sm text-atencao-texto" role="status" data-aviso-nota="cancelada">
      <AlertTriangle className="w-4 h-4 mt-0.5 shrink-0" aria-hidden />
      <div className="min-w-0 space-y-1.5">
        <p>O emitente cancelou esta NF depois do lançamento.{nada ? " Nada a desfazer." : " A desfazer:"}{" "}
          {podeDevolver && estoque.length > 0 && <Dica rotulo="NF cancelada" texto="Devolver ao fornecedor tira a mercadoria do estoque e abate o valor das contas em aberto. O que já foi pago vira crédito a receber do fornecedor." />}
        </p>
        {compra && <p data-desfazer-compra>A compra <LinkSePode href={`/compras/pedidos/${compra.id}`} className={link}>{compra.numero}</LinkSePode>, que deu a entrada no estoque e gerou as contas.</p>}
        {estoque.length > 0 && (
          <ul className="space-y-0.5" data-desfazer-estoque>
            {estoque.map((e) => <li key={e.produtoId}>Estoque: <LinkSePode href={`/estoque/${e.produtoId}`} className={link}>{e.nome}</LinkSePode>, {formatarQtd(e.quantidade)} {e.unidade}</li>)}
          </ul>
        )}
        {contas.length > 0 && (
          <ul className="space-y-0.5" data-desfazer-contas>
            {contas.map((c) => (
              <li key={c.id}>Conta a pagar: {veContasPagar ? <LinkSePode href={`/financeiro/contas-pagar/${c.id}`} className={link}>{c.numero}</LinkSePode> : c.numero}, {formatarMoeda(c.valor)}
                {c.pago > 0 && ` (pago ${formatarMoeda(c.pago)})`}</li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}
