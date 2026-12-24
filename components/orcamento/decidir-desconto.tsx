"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { ShieldCheck, ShieldX } from "lucide-react";
import { Button } from "@/components/ui/button";
import { FormField } from "@/components/ui/form-field";
import { ItemMenu, SeparadorMenu } from "@/components/ui/menu-acoes";
import { Modal } from "@/components/ui/modal";
import { Textarea } from "@/components/ui/textarea";
import { toast } from "@/components/ui/avisos";
import { usePermissoes } from "@/components/providers/permissoes-provider";
import { CLASSE_DESCONTO, MOTIVO_RECUSA_DESCONTO_MAX, ROTULO_DESCONTO, pctBR, type SituacaoDesconto } from "@/lib/orcamentos/aprovacao-desconto";
import { cn, formatarData } from "@/lib/utils";

/** O que a tela precisa saber do desconto que passou do limite. `naoDecide`: por que esta pessoa não aprova nem recusa */
export interface DescontoNaTela { situacao: SituacaoDesconto; naoDecide: string | null }

/** O selo que toma o lugar de "Rascunho" enquanto o desconto espera (ou foi recusado) */
export function SeloDesconto({ situacao }: { situacao: SituacaoDesconto }) {
  return <span className={cn("badge-base whitespace-nowrap", CLASSE_DESCONTO[situacao])} data-selo-desconto={situacao}>{ROTULO_DESCONTO[situacao]}</span>;
}

/** Aprovar (direto) e Recusar (com motivo): o detalhe, o menu da linha e o rodapé usam o mesmo */
export function useDecidirDesconto({ id, codigo }: { id: string; codigo: string }) {
  const router = useRouter();
  const [ocupado, setOcupado] = useState(false);
  const [recusando, setRecusando] = useState(false);

  /** Devolve o erro (null = gravou) */
  async function decidir(corpo: { acao: "aprovar" } | { acao: "recusar"; motivo: string }): Promise<string | null> {
    if (ocupado) return null;
    setOcupado(true);
    try {
      const r = await fetch(`/api/orcamentos/${id}/desconto`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(corpo) });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) return d.erro ?? "Não foi possível concluir. Tente de novo.";
      toast(corpo.acao === "aprovar" ? `Desconto do ${codigo} aprovado.` : `Desconto do ${codigo} recusado.`);
      setRecusando(false);
      router.refresh();
      return null;
    } catch {
      return "Sem conexão. Tente de novo.";
    } finally {
      setOcupado(false);
    }
  }
  const aprovar = async () => { const erro = await decidir({ acao: "aprovar" }); if (erro) toast(erro, "erro"); };
  const janela = (
    <Modal aberto={recusando} onFechar={() => { if (!ocupado) setRecusando(false); }} titulo={`Recusar desconto do ${codigo}`} folha>
      <Recusar ocupado={ocupado} onVoltar={() => setRecusando(false)} recusar={(motivo) => decidir({ acao: "recusar", motivo })} />
    </Modal>
  );
  return { ocupado, aprovar, abrirRecusa: () => setRecusando(true), janela };
}
type Decidir = ReturnType<typeof useDecidirDesconto>;

function Recusar({ ocupado, onVoltar, recusar }: { ocupado: boolean; onVoltar: () => void; recusar: (motivo: string) => Promise<string | null> }) {
  const [motivo, setMotivo] = useState("");
  const [erro, setErro] = useState("");
  async function confirmar() {
    if (motivo.trim().length < 3) { setErro("Informe o motivo da recusa."); return; }
    setErro((await recusar(motivo.trim())) ?? "");
  }
  return (
    <div className="space-y-4" data-recusar-desconto>
      <FormField label="Motivo" required error={erro || undefined}>
        <Textarea value={motivo} onChange={(e) => { setMotivo(e.target.value); setErro(""); }} rows={2} maxLength={MOTIVO_RECUSA_DESCONTO_MAX} aria-label="Motivo da recusa" data-motivo-recusa />
      </FormField>
      <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-2">
        <Button variant="secondary" onClick={onVoltar} disabled={ocupado}>Voltar</Button>
        <Button variant="danger" loading={ocupado} onClick={confirmar} data-confirmar-recusa><ShieldX className="w-4 h-4" aria-hidden /> Recusar desconto</Button>
      </div>
    </div>
  );
}

/** Os dois itens no alto do menu, só com o desconto aguardando e para quem tem Aprovar desconto */
export function ItensMenuDesconto({ desconto, decidir, fechar }: { desconto: DescontoNaTela | null; decidir: Decidir; fechar: () => void }) {
  const { pode } = usePermissoes();
  if (desconto?.situacao !== "AGUARDANDO" || !pode("orcamentos", "aprovarDesconto")) return null;
  const motivo = desconto.naoDecide;
  return (
    <>
      <ItemMenu id="aprovar-desconto" icone={ShieldCheck} onClick={() => { fechar(); void decidir.aprovar(); }} desabilitado={!!motivo || decidir.ocupado} motivo={motivo}>Aprovar desconto</ItemMenu>
      <ItemMenu id="recusar-desconto" icone={ShieldX} onClick={() => { fechar(); decidir.abrirRecusa(); }} desabilitado={!!motivo || decidir.ocupado} motivo={motivo}>Recusar desconto</ItemMenu>
      <SeparadorMenu />
    </>
  );
}

/** O rodapé do orçamento aberto: Recusar e Aprovar, como em Aprovar pagamento */
export function RodapeDesconto({ id, codigo, desconto }: { id: string; codigo: string; desconto: DescontoNaTela | null }) {
  const { pode } = usePermissoes();
  const decidir = useDecidirDesconto({ id, codigo });
  if (desconto?.situacao !== "AGUARDANDO" || desconto.naoDecide || !pode("orcamentos", "aprovarDesconto")) return null;
  return (
    <div className="shrink-0 border-t border-surface-border bg-white px-4 sm:px-6 py-3 pb-[calc(0.75rem+var(--area-segura-baixo))] flex items-center justify-end gap-2" data-rodape-desconto>
      <Button variant="secondary" onClick={decidir.abrirRecusa} disabled={decidir.ocupado} className="max-sm:min-h-11" data-recusar-desconto-rodape>Recusar</Button>
      <Button onClick={() => void decidir.aprovar()} loading={decidir.ocupado} className="max-sm:flex-1 max-sm:min-h-11 whitespace-nowrap" data-aprovar-desconto-rodape><ShieldCheck className="w-4 h-4" aria-hidden /> Aprovar desconto</Button>
      {decidir.janela}
    </div>
  );
}

/** A situação do desconto numa faixa: quem pediu ou decidiu, quando, quanto e o motivo da recusa */
export function FaixaDesconto({ situacao, percentual, por, em, motivo, observacao }: {
  situacao: SituacaoDesconto; percentual: number | null; por: string | null; em: Date | string | null; motivo?: string | null; observacao?: string | null;
}) {
  const quem = [por && `por ${por}`, em && `em ${formatarData(em, "dd/MM/yyyy 'às' HH:mm")}`].filter(Boolean).join(" ");
  const quanto = percentual == null ? "" : `desconto de ${pctBR(percentual)}`;
  return (
    <p className={cn("rounded-lg px-3 py-2 text-sm [overflow-wrap:anywhere]", CLASSE_DESCONTO[situacao])} data-faixa-desconto={situacao}>
      <strong className="font-semibold">{ROTULO_DESCONTO[situacao]}</strong>
      {situacao === "AGUARDANDO" ? <>{quanto && `: ${quanto}`}{quem && `, pedido ${quem}`}</> : <>{quem && ` ${quem}`}{situacao === "RECUSADO" ? motivo && `: ${motivo}` : percentual != null && `: ${pctBR(percentual)}`}</>}
      {observacao && `. ${observacao}`}
    </p>
  );
}
