"use client";

import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { useRouter } from "next/navigation";
import { Pencil } from "lucide-react";
import { Modal } from "@/components/ui/modal";
import { Button } from "@/components/ui/button";
import { cn, formatarData } from "@/lib/utils";
import { limparAcaoDaUrl } from "@/lib/contratos/acoes-linha";
import { descricaoDaParcela, type AplicarValor, type ProximaParcela } from "@/lib/contratos/valor-contrato";
import { type Repeticao } from "@/lib/financeiro/contrato-previsao";

/** A edição do contrato, já com a escolha feita (`?aplicar=`) */
export const hrefEditarContrato = (id: string, aplicar?: AplicarValor) => `/contratos/${id}/editar${aplicar ? `?aplicar=${aplicar}` : ""}`;

/**
 * "Editar" do contrato (23/12, como no Conta Azul): antes de abrir, pergunta se a mudança vale só para a próxima cobrança
 * ou para todas as próximas. Sem cobrança prevista (`proxima` null: suspenso, encerrado, tudo já gerado), abre direto.
 */
export function EditarContrato({ contratoId, proxima, repeticao, referencia, abrirAoCarregar = false }: {
  contratoId: string;
  proxima: ProximaParcela | null;
  repeticao?: Repeticao | null;
  referencia?: string | null;
  /** O "Editar" da linha da lista (`?acao=editar`) */
  abrirAoCarregar?: boolean;
}) {
  const router = useRouter();
  const [aberto, setAberto] = useState(false);
  const [escolha, setEscolha] = useState<AplicarValor>("TODAS");
  function editar() {
    if (proxima) setAberto(true); else router.push(hrefEditarContrato(contratoId));
  }
  useEffect(() => {
    if (!abrirAoCarregar) return;
    limparAcaoDaUrl();
    if (proxima) setAberto(true); else router.replace(hrefEditarContrato(contratoId));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [abrirAoCarregar]);

  const opcoes: { valor: AplicarValor; titulo: string; dica: string }[] = proxima ? [
    {
      valor: "PROXIMA",
      titulo: proxima.vencimento ? `Só a próxima cobrança, de ${formatarData(proxima.vencimento)}` : "Só a próxima cobrança",
      dica: `Muda os itens e o valor da ${descricaoDaParcela(proxima, repeticao, referencia)}. O contrato fica como está.`,
    },
    { valor: "TODAS", titulo: "Todas as próximas cobranças", dica: "Muda o contrato. As cobranças previstas acompanham." },
  ] : [];

  return (
    <>
      <button type="button" onClick={editar} data-editar-contrato className="btn-secondary min-h-[44px]">
        <Pencil className="hidden sm:block w-4 h-4" aria-hidden /> Editar
      </button>
      {aberto && createPortal(
        <Modal aberto onFechar={() => setAberto(false)} tamanho="sm" titulo="O que editar?">
          <div className="space-y-4" data-dialogo-editar-contrato>
            <div className="space-y-2" role="radiogroup" aria-label="O que editar">
              {opcoes.map((o) => (
                <label key={o.valor} data-editar-o-que={o.valor}
                  className={cn("flex gap-3 items-start border rounded-lg p-3 cursor-pointer transition-colors", escolha === o.valor ? "border-acento bg-acento-claro/40" : "border-surface-border hover:border-primary-200")}>
                  <input type="radio" name="editar-o-que" value={o.valor} checked={escolha === o.valor} onChange={() => setEscolha(o.valor)} className="mt-1 accent-current" />
                  <span className="min-w-0">
                    <span className="block text-sm font-semibold text-ink">{o.titulo}</span>
                    <span className="block text-xs text-ink-muted mt-0.5">{o.dica}</span>
                  </span>
                </label>
              ))}
            </div>
            <p className="text-xs text-ink-muted">O que já foi recebido, faturado ou tem boleto não muda.</p>
            <div className="flex justify-end gap-2">
              <Button type="button" variant="secondary" onClick={() => setAberto(false)}>Cancelar</Button>
              <Button type="button" onClick={() => { setAberto(false); router.push(hrefEditarContrato(contratoId, escolha)); }} data-continuar-edicao>Continuar</Button>
            </div>
          </div>
        </Modal>,
        document.body,
      )}
    </>
  );
}
