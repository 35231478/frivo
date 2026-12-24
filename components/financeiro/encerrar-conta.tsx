"use client";

import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { BuscaSelect } from "@/components/ui/busca-select";
import { FormField } from "@/components/ui/form-field";
import { Modal, RodapeJanela } from "@/components/ui/modal";
import { toast } from "@/components/ui/avisos";
import { LogoBanco } from "@/components/financeiro/logo-banco";
import { formatarMoeda } from "@/lib/utils";
import { MSG_ENCERRAR, partesEmAberto, precisaDeDestino, temSaldoParaMover, type SituacaoExclusao } from "@/lib/financeiro/encerrar-conta";

/** O pedido de quem clicou em Excluir (excluir-conta-financeira.ts); `resolver` devolve se a conta foi encerrada */
export const EVENTO_ENCERRAR_CONTA = "frivo:encerrar-conta";
export interface PedidoEncerrar { conta: { id: string; nome: string }; situacao: SituacaoExclusao; resolver: (ok: boolean) => void }

interface ContaDestino { id: string; nome: string; tipo: string | null; codigoBanco?: string | null; banco?: string | null }

/**
 * Excluir a conta com lançamentos, como no Conta Azul: a conta que recebe o saldo e o que está em aberto. O que já foi
 * baixado fica no histórico, na conta marcada "(Encerrada)". Montada no layout das contas financeiras.
 */
export function EncerrarConta() {
  const [pedido, setPedido] = useState<PedidoEncerrar | null>(null);
  useEffect(() => {
    const ouvir = (e: Event) => setPedido((e as CustomEvent<PedidoEncerrar>).detail);
    window.addEventListener(EVENTO_ENCERRAR_CONTA, ouvir);
    return () => window.removeEventListener(EVENTO_ENCERRAR_CONTA, ouvir);
  }, []);
  if (!pedido) return null;
  return <Janela key={pedido.conta.id} {...pedido} onFim={(ok) => { setPedido(null); pedido.resolver(ok); }} />;
}

function Janela({ conta, situacao, onFim }: PedidoEncerrar & { onFim: (ok: boolean) => void }) {
  const [contas, setContas] = useState<ContaDestino[] | null>(null);
  const [destino, setDestino] = useState("");
  const [erro, setErro] = useState("");
  const [gravando, setGravando] = useState(false);
  const precisa = precisaDeDestino(situacao);
  const partes = [...(temSaldoParaMover(situacao.saldo) ? [`saldo de ${formatarMoeda(situacao.saldo)}`] : []), ...partesEmAberto(situacao.emAberto)];

  useEffect(() => {
    if (!precisa) return;
    void (async () => {
      const r = await fetch("/api/cadastros/contas-bancarias?ativo=sim", { cache: "no-store" }).catch(() => null);
      const d = await r?.json().catch(() => null);
      if (!r?.ok || !Array.isArray(d)) { setErro("Não foi possível carregar as contas. Atualize a página."); setContas([]); return; }
      setContas((d as ContaDestino[]).filter((c) => c.id !== conta.id && !(situacao.emAberto.cartoes && c.tipo === "CARTAO_CREDITO")));
    })();
  }, [precisa, conta.id, situacao.emAberto.cartoes]);

  async function excluir() {
    if (precisa && !destino) { setErro(MSG_ENCERRAR.destino); return; }
    setGravando(true); setErro("");
    try {
      const r = await fetch(`/api/contas-bancarias/${encodeURIComponent(conta.id)}/encerrar`, {
        method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ destinoId: destino || null }),
      });
      const d = await r.json().catch(() => null);
      if (!r.ok) { setErro(d?.erro ?? "Não foi possível excluir a conta. Tente de novo."); return; }
      toast(d?.destino ? `Conta excluída. O saldo e os lançamentos em aberto passaram para ${d.destino}.` : "Conta excluída. O histórico ficou guardado.");
      onFim(true);
    } catch { setErro("Sem conexão. Tente de novo."); } finally { setGravando(false); }
  }

  return (
    <Modal aberto onFechar={() => onFim(false)} titulo="Excluir conta financeira" tamanho="media">
      <div className="space-y-4 pb-5" data-encerrar-conta={conta.id}>
        {precisa ? (
          <>
            <p className="text-sm text-ink">“{conta.nome}” tem <span data-em-aberto>{partes.join(", ")}</span>.</p>
            <FormField label="Passar para a conta" required>
              <BuscaSelect value={destino} onChange={(v) => { setDestino(v); setErro(""); }} rotulo="Passar para a conta"
                placeholder={contas ? "Selecione a conta" : "Carregando…"} disabled={!contas} atributos={{ "data-conta-destino": true }}
                options={(contas ?? []).map((c) => ({ value: c.id, label: c.nome, icone: <LogoBanco codigoBanco={c.codigoBanco} banco={c.banco} /> }))} />
            </FormField>
          </>
        ) : <p className="text-sm text-ink">“{conta.nome}” não tem saldo nem lançamentos em aberto.</p>}
        <p className="text-sm text-ink-muted">Os lançamentos já baixados continuam no histórico, com “(Encerrada)” no nome da conta.</p>
        {erro && <p role="alert" className="text-sm text-atrasado-texto" data-erro-encerrar>{erro}</p>}
      </div>
      <RodapeJanela>
        <Button variant="secondary" onClick={() => onFim(false)} data-cancelar-janela>Cancelar</Button>
        <Button variant="danger" loading={gravando} onClick={() => void excluir()} data-confirmar-encerrar>Excluir conta</Button>
      </RodapeJanela>
    </Modal>
  );
}
