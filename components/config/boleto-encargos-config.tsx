"use client";

import { useEffect, useState } from "react";
import { toast } from "@/components/ui/avisos";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Dica } from "@/components/ui/dica";
import { FormField, FormGrid } from "@/components/ui/form-field";
import { erroDaResposta, usePodeGerenciarConfig } from "@/components/config/permissao-config";
import { ENCARGO_MAXIMO } from "@/lib/financeiro/boleto-encargos";

/**
 * Configurações › Banco Inter › Multa e juros do boleto: o padrão da empresa, que todo boleto leva (a rotina
 * dos contratos inclusive). Na emissão, só quem tem Financeiro › "Mudar multa e juros do boleto" usa outros.
 */
export function BoletoEncargosConfig() {
  const podeEditar = usePodeGerenciarConfig();
  const [multa, setMulta] = useState("");
  const [juros, setJuros] = useState("");
  const [salvando, setSalvando] = useState(false);
  const [erro, setErro] = useState("");
  // Salvar só depois de ler o que está gravado: antes (ou se a leitura falhar) os campos vazios gravariam 0%
  const [leitura, setLeitura] = useState<"lendo" | "ok" | "falhou">("lendo");

  useEffect(() => {
    fetch("/api/configuracoes/boleto").then((r) => (r.ok ? r.json() : null)).then((d) => {
      if (!d) { setLeitura("falhou"); return; }
      setMulta(String(d.multaPercentual));
      setJuros(String(d.jurosPercentualMes));
      setLeitura("ok");
    }).catch(() => setLeitura("falhou"));
  }, []);

  async function salvar() {
    if (leitura !== "ok") return;
    if (!multa.trim() || !juros.trim()) { setErro("Preencha a multa e os juros. Para não cobrar, use 0."); return; }
    setErro(""); setSalvando(true);
    try {
      const res = await fetch("/api/configuracoes/boleto", {
        method: "PUT", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ multaPercentual: Number(multa.replace(",", ".")), jurosPercentualMes: Number(juros.replace(",", ".")) }),
      });
      if (!res.ok) { setErro(await erroDaResposta(res, "Não foi possível salvar.")); return; }
      toast("Multa e juros salvos.");
    } catch { setErro("Erro de conexão."); } finally { setSalvando(false); }
  }

  return (
    <div className="space-y-4" data-encargos-boleto>
      <h3 className="text-sm font-semibold text-ink flex items-center gap-1">
        Multa e juros do boleto <Dica rotulo="Multa e juros do boleto" texto="O que todo boleto da empresa cobra depois do vencimento, a rotina dos contratos inclusive. Na emissão, só quem tem Financeiro › Mudar multa e juros do boleto usa outros valores." />
      </h3>
      <fieldset disabled={!podeEditar} className="min-w-0">
        <FormGrid>
          <FormField label="Multa por atraso (%)" hint={`De 0 a ${ENCARGO_MAXIMO}`}>
            <Input type="number" step="0.01" min={0} max={ENCARGO_MAXIMO} value={multa} onChange={(e) => setMulta(e.target.value)} data-multa-padrao />
          </FormField>
          <FormField label="Juros ao mês (%)" hint={`De 0 a ${ENCARGO_MAXIMO}`}>
            <Input type="number" step="0.01" min={0} max={ENCARGO_MAXIMO} value={juros} onChange={(e) => setJuros(e.target.value)} data-juros-padrao />
          </FormField>
        </FormGrid>
      </fieldset>
      {leitura === "falhou" && <p role="alert" className="text-sm text-atrasado-texto" data-encargos-falha-leitura>Não foi possível ler a multa e os juros. Recarregue a página.</p>}
      {erro && <p role="alert" className="text-sm text-atrasado-texto">{erro}</p>}
      {podeEditar && (
        <div className="flex justify-end">
          <Button type="button" variant="secondary" loading={salvando} disabled={leitura !== "ok"} onClick={salvar} data-salvar-encargos>Salvar multa e juros</Button>
        </div>
      )}
    </div>
  );
}
