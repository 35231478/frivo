"use client";

import { useState } from "react";
import { BuscaSelect } from "@/components/ui/busca-select";
import { Button } from "@/components/ui/button";
import { Drawer } from "@/components/ui/drawer";
import { FormField } from "@/components/ui/form-field";
import { ErrosDoFormulario, ResumoDeErros, useErrosDoFormulario } from "@/components/ui/formulario-erros";
import { InputData } from "@/components/ui/input-data";
import { InputDinheiro } from "@/components/ui/input-dinheiro";
import { Select } from "@/components/ui/select";
import { toast } from "@/components/ui/avisos";
import { SeletorCadastro } from "@/components/cadastros/seletor-cadastro";
import { chaveHojeBR } from "@/lib/fuso";
import { competenciaAnterior, rotuloCompetencia } from "@/lib/folha/calculo";
import { MAX_MESES_VALE, parcelasDoVale } from "@/lib/folha/vales";
import { formatarMoeda } from "@/lib/utils";

/** Novo vale (adiantamento de salário): cria a conta a pagar e o desconto na folha, na mesma gravação */
export function NovoVale({ competencia, pessoas, colaboradorId = "", contaPadraoId, exigeAprovacao, aoFechar, aoFeito }: {
  competencia: string;
  pessoas: { id: string; nome: string; /** A folha dela neste mês já foi gerada: o vale vai para o seguinte */ gerada: boolean }[];
  colaboradorId?: string;
  contaPadraoId: string | null;
  /** Com a aprovação de pagamento ligada, o vale só nasce a pagar */
  exigeAprovacao: boolean;
  aoFechar: () => void;
  aoFeito: () => void;
}) {
  const [f, setF] = useState({ colaboradorId, valor: null as number | null, data: chaveHojeBR(), contaBancariaId: contaPadraoId ?? "", pago: false, meses: 1 });
  const [enviando, setEnviando] = useState(false);
  const erros = useErrosDoFormulario();
  const mudar = <K extends keyof typeof f>(k: K, v: (typeof f)[K]) => { setF((s) => ({ ...s, [k]: v })); erros.limpar(k); };
  const primeiro = pessoas.find((p) => p.id === f.colaboradorId)?.gerada ? competenciaAnterior(competencia, -1) : competencia;
  const partes = f.valor ? parcelasDoVale({ valor: f.valor, competencia: primeiro, meses: f.meses }) : [];

  async function salvar() {
    const falta: Record<string, string> = {};
    if (!f.colaboradorId) falta.colaboradorId = "Escolha o colaborador";
    if (!f.valor || f.valor <= 0) falta.valor = "Informe o valor";
    if (!f.data) falta.data = "Informe a data";
    if (f.pago && !f.contaBancariaId) falta.contaBancariaId = "Escolha a conta";
    if (!erros.validar(falta)) return;
    setEnviando(true);
    try {
      const r = await fetch("/api/folha/vales", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ...f, contaBancariaId: f.contaBancariaId || null, competencia }) });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) { erros.erroDaApi(d, "Não foi possível lançar o vale. Tente de novo."); return; }
      toast(`Vale lançado: conta ${d.conta.numero}, desconto a partir de ${rotuloCompetencia(d.competencia, true)}.`);
      aoFeito();
    } catch { erros.definirGeral("Sem conexão. Tente de novo."); erros.focar(); } finally { setEnviando(false); }
  }

  return (
    <Drawer aberto onFechar={aoFechar} tamanho="pequena" titulo="Novo vale"
      rodape={<><Button type="button" variant="secondary" onClick={aoFechar}>Cancelar</Button><Button type="button" onClick={salvar} loading={enviando} data-salvar-vale>Lançar vale</Button></>}>
      <ErrosDoFormulario valor={erros}>
        <div className="space-y-4" data-novo-vale>
          <ResumoDeErros erros={erros} />
          <FormField label="Colaborador" name="colaboradorId" valor={f.colaboradorId} required>
            <BuscaSelect value={f.colaboradorId} onChange={(v) => mudar("colaboradorId", v)} rotulo="Colaborador" nome="colaboradorId" options={pessoas.map((p) => ({ value: p.id, label: p.nome }))} />
          </FormField>
          <div className="grid grid-cols-2 gap-4">
            <FormField label="Valor" name="valor" valor={f.valor} required><InputDinheiro valor={f.valor} onChange={(v) => mudar("valor", v)} /></FormField>
            <FormField label="Data" name="data" valor={f.data} required><InputData value={f.data} onChange={(v) => mudar("data", v)} aria-label="Data" /></FormField>
          </div>
          <FormField label="Conta" name="contaBancariaId" valor={f.contaBancariaId} required={f.pago}>
            <SeletorCadastro entidade="contas-bancarias" valor={f.contaBancariaId} onChange={(v) => mudar("contaBancariaId", v)} nome="contaBancariaId" placeholder="Escolha a conta…" />
          </FormField>
          <div className="grid grid-cols-2 gap-4">
            <FormField label="Situação" name="pago">
              <Select value={f.pago ? "1" : "0"} onChange={(e) => mudar("pago", e.target.value === "1")} data-vale-pago>
                <option value="0">A pagar</option>
                <option value="1" disabled={exigeAprovacao}>Já pago</option>
              </Select>
            </FormField>
            <FormField label="Descontar em" name="meses">
              <Select value={f.meses} onChange={(e) => mudar("meses", Number(e.target.value))} data-vale-meses>
                {Array.from({ length: MAX_MESES_VALE }, (_, i) => <option key={i} value={i + 1}>{i ? `${i + 1} meses` : "1 mês"}</option>)}
              </Select>
            </FormField>
          </div>
          {partes.length > 0 && (
            <p className="text-sm text-ink-muted" data-vale-desconto>
              {partes.length === 1 ? `Desconta na folha de ${rotuloCompetencia(primeiro, true)}.`
                : `Desconta ${formatarMoeda(partes[0].valor)} por mês, de ${rotuloCompetencia(primeiro, true)} a ${rotuloCompetencia(partes.at(-1)!.competencia, true)}.`}
            </p>
          )}
        </div>
      </ErrosDoFormulario>
    </Drawer>
  );
}
