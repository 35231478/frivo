"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Wallet } from "lucide-react";
import { enviarConferindoRepetida } from "@/lib/ao-mesmo-tempo/enviar";
import { formatarMoeda } from "@/lib/utils";
import { Modal } from "@/components/ui/modal";
import { Button } from "@/components/ui/button";
import { Select } from "@/components/ui/select";
import { InputDinheiro } from "@/components/ui/input-dinheiro";
import { InputData } from "@/components/ui/input-data";
import { FormField } from "@/components/ui/form-field";
import { toast } from "@/components/ui/avisos";
import { creditoDoPagamento, MSG_PAGAR_FATURA, rotuloMesFatura } from "@/lib/financeiro/fatura-cartao";

export interface PagarFaturaProps {
  cartaoId: string;
  /** A fatura ("AAAA-MM") e o que falta pagar nela */
  mes: string;
  aPagar: number;
  /** Quantas compras da fatura ainda sem baixa este pagamento quita */
  baixas?: number;
  /** As contas de onde a fatura pode sair (ativas, não cartão) */
  contas: { id: string; nome: string }[];
  /** A conta de pagamento do cadastro do cartão (já vem escolhida) */
  contaPadraoId: string | null;
  hoje: string;
}

/**
 * Cobrança C7 — "Pagar fatura": grava a transferência da conta escolhida para o cartão, ligada à fatura. Valor = o
 * que falta (pode ser menos: pagamento em parte; ou mais: o excedente fica de crédito no cartão e abate a próxima
 * fatura, padrão Conta Azul); data = hoje (até hoje, como toda transferência). Na conta corrente,
 * o pagamento é conciliado como qualquer transferência.
 */
export function PagarFatura({ cartaoId, mes, aPagar, baixas = 0, contas, contaPadraoId, hoje }: PagarFaturaProps) {
  const router = useRouter();
  const inicial = () => ({ contaOrigemId: contas.some((c) => c.id === contaPadraoId) ? contaPadraoId! : contas[0]?.id ?? "", data: hoje, valor: aPagar as number | null });
  const [aberto, setAberto] = useState(false);
  const [f, setF] = useState(inicial);
  const [erros, setErros] = useState<Record<string, string>>({});
  const [salvando, setSalvando] = useState(false);

  function abrir() { setF(inicial()); setErros({}); setAberto(true); }

  async function pagar() {
    if (salvando) return;
    const c: Record<string, string> = {};
    if (!f.contaOrigemId) c.contaOrigemId = MSG_PAGAR_FATURA.origem;
    if (!f.data) c.data = MSG_PAGAR_FATURA.data;
    if (!f.valor || f.valor < 0.01) c.valor = MSG_PAGAR_FATURA.valor;
    setErros(c);
    if (Object.keys(c).length) return;
    setSalvando(true);
    try {
      const r = await enviarConferindoRepetida(`/api/contas-bancarias/${encodeURIComponent(cartaoId)}/pagar-fatura`, { mes, ...f });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) { setErros(d.campos ?? {}); toast(d.erro ?? "Não foi possível registrar o pagamento. Tente de novo.", "erro"); return; }
      toast(MSG_PAGAR_FATURA.pago(rotuloMesFatura(mes)));
      setAberto(false);
      router.refresh();
    } catch { toast("Sem conexão. Tente de novo.", "erro"); } finally { setSalvando(false); }
  }

  return (
    <>
      <Button size="sm" onClick={abrir} data-pagar-fatura={mes}><Wallet className="w-4 h-4" /> Pagar fatura</Button>
      <Modal aberto={aberto} onFechar={() => setAberto(false)} titulo={`Pagar fatura de ${rotuloMesFatura(mes)}`} tamanho="sm">
        <div className="space-y-4" data-janela-pagar-fatura>
          <p className="text-sm text-ink-muted">Falta pagar <b className="text-ink tabular-nums">{formatarMoeda(aPagar)}</b>. O pagamento sai da conta escolhida e entra no cartão, nesta fatura.{baixas > 0 && <span data-baixas-da-fatura> {MSG_PAGAR_FATURA.baixas(baixas)}</span>}</p>
          {contas.length === 0 ? (
            <p className="text-sm text-atencao-texto" data-sem-contas>Cadastre uma conta corrente, poupança ou caixa para pagar a fatura.</p>
          ) : (
            <>
              <FormField label="Pagar com a conta" required error={erros.contaOrigemId}>
                <Select value={f.contaOrigemId} onChange={(e) => setF({ ...f, contaOrigemId: e.target.value })} data-campo-pagar="contaOrigemId">
                  {contas.map((c) => <option key={c.id} value={c.id}>{c.nome}</option>)}
                </Select>
              </FormField>
              <div className="grid grid-cols-2 gap-3">
                <FormField label="Data do pagamento" required error={erros.data}>
                  <InputData value={f.data} onChange={(v) => setF({ ...f, data: v })} aria-label="Data do pagamento" />
                </FormField>
                <FormField label="Valor" required error={erros.valor}>
                  <InputDinheiro valor={f.valor} onChange={(v) => setF({ ...f, valor: v })} aria-label="Valor" data-campo-pagar="valor" />
                </FormField>
              </div>
              {creditoDoPagamento({ aPagar }, f.valor) > 0 && (
                <p className="text-sm text-ink bg-surface-alt rounded-lg px-3 py-2" role="status" data-credito-pagamento>
                  {MSG_PAGAR_FATURA.credito(formatarMoeda(creditoDoPagamento({ aPagar }, f.valor)))}
                </p>
              )}
            </>
          )}
          <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-2">
            <Button variant="secondary" onClick={() => setAberto(false)} disabled={salvando}>Voltar</Button>
            <Button onClick={pagar} loading={salvando} disabled={!contas.length} data-confirmar-pagar-fatura>Registrar pagamento</Button>
          </div>
        </div>
      </Modal>
    </>
  );
}
