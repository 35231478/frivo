"use client";

import { useEffect, useState } from "react";
import { FormField } from "@/components/ui/form-field";
import { Select } from "@/components/ui/select";
import { CampoBoleto } from "@/components/financeiro/campo-boleto";
import { FormLancamento, type EstadoDoLancamento } from "@/components/financeiro/lancamento/form-lancamento";
import { usePermissoes } from "@/components/providers/permissoes-provider";
import { useModulos } from "@/components/providers/modulos-provider";

/** Pedido de compra: só quando o fornecedor tem pedido (FIN-36), só os dele e só o número */
function CampoPedidoCompra({ fornecedorId, valor, onChange }: { fornecedorId: string; valor: string; onChange: (v: string) => void }) {
  const [pedidos, setPedidos] = useState<{ id: string; numero: string }[]>([]);
  useEffect(() => {
    if (!fornecedorId) { setPedidos([]); return; }
    let vivo = true;
    fetch(`/api/pedidos-compra?resumo=1&fornecedorId=${encodeURIComponent(fornecedorId)}`)
      .then((r) => r.json()).then((d) => { if (vivo) setPedidos(Array.isArray(d) ? d : []); }).catch(() => {});
    return () => { vivo = false; };
  }, [fornecedorId]);
  // Trocou o fornecedor: o pedido escolhido era do outro
  useEffect(() => { if (valor && !pedidos.some((p) => p.id === valor)) onChange(""); }, [pedidos]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!pedidos.length) return null;
  return (
    <FormField label="Pedido de compra">
      <Select value={valor} onChange={(e) => onChange(e.target.value)} data-pedido-compra>
        <option value="">Nenhum</option>
        {pedidos.map((p) => <option key={p.id} value={p.id}>{p.numero}</option>)}
      </Select>
    </FormField>
  );
}

/** Obra (Projetos O-3): o custo real da obra */
function CampoObra({ valor, onChange }: { valor: string; onChange: (v: string) => void }) {
  const [obras, setObras] = useState<{ id: string; rotulo: string }[]>([]);
  useEffect(() => { fetch("/api/projetos").then((r) => r.json()).then((d) => setObras(Array.isArray(d) ? d : [])).catch(() => {}); }, []);
  return (
    <div className="max-w-md">
      <FormField label="Obra" name="projetoId">
        <Select value={valor} onChange={(e) => onChange(e.target.value)} data-campo-obra-conta>
          <option value="">Sem obra</option>
          {obras.map((o) => <option key={o.id} value={o.id}>{o.rotulo}</option>)}
        </Select>
      </FormField>
    </div>
  );
}

/**
 * NOVA DESPESA (docs/contas-pagar/proposta.md, Parte 1, P1): o formulário comum da Nova receita no tipo despesa.
 * O que só a despesa tem entra pelos encaixes: pedido de compra ao lado do fornecedor, obra no fim das informações e
 * linha digitável abaixo da forma (Boleto, à vista, sem repetir). Repetir lançamento é o bloco comum (P4,
 * lib/financeiro/recorrencia.ts: sempre com fim, com o rateio e o código), o mesmo da receita.
 */
export function NovaDespesa({ contaPadraoId }: { contaPadraoId?: string | null }) {
  const { pode } = usePermissoes();
  const comObra = useModulos().tem("projetos") && pode("projetos", "visualizar");
  const [pedidoCompraId, setPedidoCompraId] = useState("");
  const [projetoId, setProjetoId] = useState("");
  const [boleto, setBoleto] = useState("");

  // A linha digitável é de UMA conta: com parcelas ou repetindo, cada conta recebe a dela depois
  const comBoleto = (e: EstadoDoLancamento) => e.forma === "BOLETO" && !e.parcelado && !e.repetindo;

  return (
    <FormLancamento tipo="despesa" contaPadraoId={contaPadraoId}
      encaixes={{
        aoLadoDaContraparte: (e) => <CampoPedidoCompra fornecedorId={e.contraparteId} valor={pedidoCompraId} onChange={setPedidoCompraId} />,
        fimDasInformacoes: comObra ? <CampoObra valor={projetoId} onChange={setProjetoId} /> : null,
        abaixoDaForma: (e) => comBoleto(e) ? (
          // id: o "Adicionar boleto" do detalhe abre a edição aqui (#boleto)
          <div id="boleto" className="max-w-xl scroll-mt-20">
            <CampoBoleto valor={boleto} onChange={setBoleto} name="boleto" rotulo="Linha digitável" valorParcela={e.valor} vencimentoParcela={e.vencimento} />
          </div>
        ) : null,
      }}
      extras={(e) => ({
        pedidoCompraId: pedidoCompraId || null,
        ...(comObra && { projetoId: projetoId || null }),
        boleto: comBoleto(e) ? boleto.trim() || null : null,
      })}
    />
  );
}
