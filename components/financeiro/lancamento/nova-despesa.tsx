"use client";

import { useEffect, useState } from "react";
import { FormField } from "@/components/ui/form-field";
import { Select } from "@/components/ui/select";
import { CampoBoleto } from "@/components/financeiro/campo-boleto";
import { FormLancamento, type CamposDaConta, type EstadoDoLancamento } from "@/components/financeiro/lancamento/form-lancamento";
import { usePermissoes } from "@/components/providers/permissoes-provider";
import { useModulos } from "@/components/providers/modulos-provider";
import { Dica } from "@/components/ui/dica";
import { lerBoleto } from "@/lib/financeiro/boleto";
import { contraparteDaDespesa } from "@/lib/financeiro/lancamento";
import { ConferenciaDocumento, ERRO_CONFERENCIA, LerDocumento, preenchimentoDaLeitura } from "@/components/financeiro/lancamento/ler-documento";
import type { LeituraCompleta } from "@/lib/financeiro/documento-despesa-server";

/** O módulo Frivo IA (lib/modulos/catalogo.ts; o mesmo de MODULO_IA, que mora num arquivo do servidor) */
const MODULO_IA = "frivoIa";

const AJUDA_VALOR_ESTIMADO = "Para energia, água e cartão: cada conta nasce com o valor previsto e marcada a confirmar. O ajuste vem com o boleto.";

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

/** Obra (Projetos O-3): o custo real da obra. `incluir`: a obra que a conta já tem (no Editar, mesmo encerrada) */
export function CampoObra({ valor, onChange, incluir }: { valor: string; onChange: (v: string) => void; incluir?: string | null }) {
  const [obras, setObras] = useState<{ id: string; rotulo: string }[]>([]);
  useEffect(() => {
    fetch(`/api/projetos${incluir ? `?incluir=${encodeURIComponent(incluir)}` : ""}`).then((r) => r.json()).then((d) => setObras(Array.isArray(d) ? d : [])).catch(() => {});
  }, [incluir]);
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
export function NovaDespesa({ contaPadraoId, copia }: { contaPadraoId?: string | null; copia?: CamposDaConta }) {
  const { pode } = usePermissoes();
  const modulos = useModulos();
  const comObra = modulos.tem("projetos") && pode("projetos", "visualizar");
  // Ler documento (Frivo IA, Fase 2): só na Nova em branco (não no Clonar) e com o módulo Frivo IA ligado
  const comLeitura = !copia && modulos.tem(MODULO_IA);
  const [leitura, setLeitura] = useState<LeituraCompleta | null>(null);
  const [versaoLeitura, setVersaoLeitura] = useState(0);
  const [conferido, setConferido] = useState(false);
  const aoLer = (l: LeituraCompleta) => {
    setLeitura(l); setConferido(false); setVersaoLeitura((v) => v + 1);
    setBoleto(l.leitura.tipo === "BOLETO" ? l.leitura.linhaDigitavel ?? "" : "");
  };
  const [pedidoCompraId, setPedidoCompraId] = useState("");
  const [projetoId, setProjetoId] = useState("");
  const [boleto, setBoleto] = useState("");
  // Valor a confirmar (energia, água, cartão): só na repetição, como antes (proposta, tabela 1.3)
  const [valorEstimado, setValorEstimado] = useState(false);

  // A linha digitável é de UMA conta: com parcelas ou repetindo, cada conta recebe a dela depois
  const comBoleto = (e: EstadoDoLancamento) => e.forma === "BOLETO" && !e.parcelado && !e.repetindo;

  return (
    // A leitura troca a tela inteira pelo que foi lido (key): os campos entram preenchidos e marcados
    <FormLancamento key={versaoLeitura} tipo="despesa" contaPadraoId={contaPadraoId} copia={copia}
      documento={leitura ? preenchimentoDaLeitura(leitura) : undefined}
      aoSalvar={() => { setLeitura(null); setConferido(false); }}
      encaixes={{
        antesDasInformacoes: comLeitura ? <LerDocumento leitura={leitura} onLido={aoLer} /> : null,
        // Pedido de compra é do fornecedor: com um colaborador escolhido, não há o que buscar
        aoLadoDaContraparte: (e) => <CampoPedidoCompra fornecedorId={contraparteDaDespesa(e.contraparteId).fornecedorId ?? ""} valor={pedidoCompraId} onChange={setPedidoCompraId} />,
        fimDasInformacoes: comObra ? <CampoObra valor={projetoId} onChange={setProjetoId} /> : null,
        abaixoDaForma: (e) => comBoleto(e) || leitura ? (
          <>
            {comBoleto(e) && (
              // id: o "Adicionar boleto" do detalhe abre a edição aqui (#boleto)
              <div id="boleto" className="max-w-xl scroll-mt-20">
                <CampoBoleto valor={boleto} onChange={setBoleto} name="boleto" rotulo="Linha digitável" valorParcela={e.valor} vencimentoParcela={e.vencimento} />
              </div>
            )}
            {leitura && <div className={comBoleto(e) ? "mt-4" : undefined}><ConferenciaDocumento marcado={conferido} onChange={setConferido} /></div>}
          </>
        ) : null,
        naRepeticao: (
          <label className="flex items-start gap-2 text-sm text-ink cursor-pointer" data-valor-estimado>
            <input type="checkbox" className="mt-0.5" checked={valorEstimado} onChange={(ev) => setValorEstimado(ev.target.checked)} />
            <span className="inline-flex items-center gap-1">
              Valor a confirmar
              <Dica rotulo="Valor a confirmar" texto={AJUDA_VALOR_ESTIMADO} />
            </span>
          </label>
        ),
      }}
      validarEncaixes={(e): Record<string, string> => {
        // Aberta pela leitura de um documento: valor e vencimento sempre conferidos pela pessoa antes de gravar
        const conferencia: Record<string, string> = leitura && !conferido ? { conferencia: ERRO_CONFERENCIA } : {};
        // O boleto é conferido aqui também (o dígito errado não chega ao servidor)
        if (!comBoleto(e) || !boleto.replace(/\D/g, "")) return conferencia;
        const b = lerBoleto(boleto);
        return b.ok ? conferencia : { ...conferencia, boleto: `Boleto: ${b.erro}` };
      }}
      extras={(e) => ({
        pedidoCompraId: pedidoCompraId || null,
        ...(comObra && { projetoId: projetoId || null }),
        boleto: comBoleto(e) ? boleto.trim() || null : null,
        ...(e.repetindo && valorEstimado && { valorEstimado: true }),
      })}
    />
  );
}
