"use client";

import { useEffect, useState } from "react";
import { FormField } from "@/components/ui/form-field";
import { Select } from "@/components/ui/select";
import { CampoBoleto } from "@/components/financeiro/campo-boleto";
import { CamposRecorrencia } from "@/components/financeiro/campos-recorrencia";
import { FormLancamento, type EstadoDoLancamento } from "@/components/financeiro/lancamento/form-lancamento";
import { usePermissoes } from "@/components/providers/permissoes-provider";
import { useModulos } from "@/components/providers/modulos-provider";
import { chaveHojeBR } from "@/lib/fuso";
import type { DadosLancamento } from "@/lib/financeiro/lancamento";
import { corpoDaRecorrencia, formRecorrenciaDoVencimento, validarRegra } from "@/lib/financeiro/conta-pagar-recorrencia";

function hojeBR() {
  const [ano, mes, dia] = chaveHojeBR().split("-").map(Number);
  return { ano, mes, dia };
}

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
 * O que só a despesa tem entra pelos encaixes: pedido de compra ao lado do fornecedor, obra no fim das informações,
 * linha digitável abaixo da forma (Boleto, à vista) e a repetição de hoje (até o módulo comum, P4), com o
 * colaborador (salário, pró-labore) dentro dela.
 */
export const MSG_RATEIO_NA_REPETICAO = "Repetir com rateio ainda não dá: desligue o rateio ou salve sem repetir.";

export function NovaDespesa({ contaPadraoId }: { contaPadraoId?: string | null }) {
  const { pode } = usePermissoes();
  const comObra = useModulos().tem("projetos") && pode("projetos", "visualizar");
  const [pedidoCompraId, setPedidoCompraId] = useState("");
  const [projetoId, setProjetoId] = useState("");
  const [boleto, setBoleto] = useState("");

  // Repetir lançamento: a regra de hoje (lib/financeiro/conta-pagar-recorrencia.ts)
  const [repetir, setRepetir] = useState(false);
  const [rec, setRec] = useState(() => formRecorrenciaDoVencimento(hojeBR(), null));
  const [tecnicoId, setTecnicoId] = useState("");
  const [colaboradores, setColaboradores] = useState<{ id: string; nome: string }[]>([]);
  useEffect(() => {
    if (!repetir || colaboradores.length) return;
    fetch("/api/tecnicos").then((r) => r.json()).then((d) => setColaboradores(Array.isArray(d) ? d : [])).catch(() => {});
  }, [repetir, colaboradores.length]);

  const comBoleto = (e: EstadoDoLancamento) => e.forma === "BOLETO" && !e.parcelado;

  async function salvarRegra(d: DadosLancamento): Promise<{ aviso: string } | { erro: string }> {
    const corpo = { ...corpoDaRecorrencia(rec), descricao: d.descricao.trim(), valor: d.valor };
    const problema = validarRegra(corpo);
    if (problema) return { erro: problema };
    if (!tecnicoId && !d.contraparteId) return { erro: "Escolha o fornecedor ou o colaborador." };
    // A regra da repetição guarda uma categoria só; o rateio na repetição entra com o P4 (repetição no módulo comum)
    if (d.rateio) return { erro: MSG_RATEIO_NA_REPETICAO };
    try {
      const res = await fetch("/api/contas-pagar/recorrencias", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...corpo,
          fornecedorId: tecnicoId ? null : d.contraparteId,
          tecnicoId: tecnicoId || null,
          categoriaId: d.categoriaId || null,
          centroCustoId: d.centroCustoId || null,
          formaPagamento: d.formaPagamento || null,
          contaBancariaId: d.contaBancariaId || null,
          observacao: d.observacao.trim() || null,
        }),
      });
      if (!res.ok) { const e = await res.json().catch(() => ({})); return { erro: e.erro ?? "Não foi possível criar a despesa repetida." }; }
      const n = Number((await res.json().catch(() => ({})))?.contasGeradas ?? 0);
      return { aviso: n > 1 ? `${n} despesas criadas.` : "Despesa criada." };
    } catch { return { erro: "Erro de conexão." }; }
  }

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
      repeticao={{
        ligada: repetir,
        alternar: (ligada, vencimento) => {
          // A regra parte do vencimento em vigor (1º vencimento e dia do mês), não de hoje (QA-51)
          if (ligada) setRec(formRecorrenciaDoVencimento(hojeBR(), vencimento));
          setRepetir(ligada);
        },
        campos: (e) => (
          <div className="space-y-4">
            <div className="max-w-md">
              <FormField label="Colaborador" hint="Salário, pró-labore: no lugar do fornecedor">
                <Select value={tecnicoId} onChange={(ev) => setTecnicoId(ev.target.value)} data-colaborador aria-label="Colaborador">
                  <option value="">Nenhum</option>
                  {colaboradores.map((c) => <option key={c.id} value={c.id}>{c.nome}</option>)}
                </Select>
              </FormField>
            </div>
            <CamposRecorrencia valor={rec} onChange={setRec} anoBase={hojeBR().ano} descricao={e.descricao} valorOcorrencia={e.valor ?? 0} />
          </div>
        ),
        salvar: salvarRegra,
      }}
    />
  );
}
