"use client";

import { VoltarAoPadrao } from "@/components/config/voltar-ao-padrao";
import { PADRAO_ENCARGOS } from "@/lib/config/padroes";
import { useEffect, useState } from "react";
import { AlertTriangle, Scale } from "lucide-react";
import { toast } from "@/components/ui/avisos";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { FormField, FormGrid } from "@/components/ui/form-field";
import { erroDaResposta, usePodeGerenciarConfig } from "@/components/config/permissao-config";
import { ENCARGO_MAXIMO } from "@/lib/financeiro/boleto-encargos";
import {
  MEIOS_COBRANCA, MSG_COBRANCAS, ROTULO_MEIO_COBRANCA, avisosLegais, lerPercentual, motivoNaoSalvarEncargos,
  type EncargosPorMeio, type MeioCobranca,
} from "@/lib/financeiro/cobranca-encargos";

type Textos = Record<MeioCobranca, { multa: string; juros: string }>;
const VAZIO: Textos = { BOLETO: { multa: "", juros: "" }, PIX: { multa: "", juros: "" } };

/** O que cada meio faz com a multa e os juros (abaixo do nome) */
const USO_DO_MEIO: Record<MeioCobranca, string> = {
  BOLETO: "Vai ao banco em todo boleto emitido, a rotina dos contratos inclusive",
  PIX: "Sugerido no Informar recebimento da parcela paga com atraso",
};

/**
 * Configurações › Multa e juros: a multa e os juros padrão do boleto e do Pix numa tela só, com o aviso dos
 * limites legais. Salvar só depois de ler o que está gravado: antes (ou se a leitura falhar) os campos vazios
 * gravariam 0%. Editar: Configurações › gerenciar.
 */
export function CobrancasConfig() {
  const podeEditar = usePodeGerenciarConfig();
  const [textos, setTextos] = useState<Textos>(VAZIO);
  const [salvando, setSalvando] = useState(false);
  const [erro, setErro] = useState("");
  const [leitura, setLeitura] = useState<"lendo" | "ok" | "falhou">("lendo");

  const deEncargos = (d: EncargosPorMeio): Textos => ({
    BOLETO: { multa: String(d.BOLETO.multaPercentual), juros: String(d.BOLETO.jurosPercentualMes) },
    PIX: { multa: String(d.PIX.multaPercentual), juros: String(d.PIX.jurosPercentualMes) },
  });

  useEffect(() => {
    fetch("/api/configuracoes/cobrancas").then((r) => (r.ok ? r.json() : null)).then((d: EncargosPorMeio | null) => {
      if (!d?.BOLETO || !d.PIX) { setLeitura("falhou"); return; }
      setTextos(deEncargos(d));
      setLeitura("ok");
    }).catch(() => setLeitura("falhou"));
  }, []);

  const mudar = (m: MeioCobranca, campo: "multa" | "juros", v: string) => setTextos((t) => ({ ...t, [m]: { ...t[m], [campo]: v } }));

  async function salvar() {
    if (leitura !== "ok") return;
    const motivo = motivoNaoSalvarEncargos(textos);
    if (motivo) { setErro(motivo); return; }
    setErro(""); setSalvando(true);
    const corpo = Object.fromEntries(MEIOS_COBRANCA.map((m) => [m, { multaPercentual: lerPercentual(textos[m].multa), jurosPercentualMes: lerPercentual(textos[m].juros) }]));
    try {
      const res = await fetch("/api/configuracoes/cobrancas", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(corpo) });
      if (!res.ok) { setErro(await erroDaResposta(res, "Não foi possível salvar. Tente de novo.")); return; }
      toast(MSG_COBRANCAS.salvo);
    } catch { setErro("Sem conexão. Tente de novo."); } finally { setSalvando(false); }
  }

  return (
    <div className="space-y-4" data-config-cobrancas>
      <fieldset disabled={!podeEditar} className="min-w-0 space-y-4">
        {MEIOS_COBRANCA.map((m) => {
          const avisos = avisosLegais({ multaPercentual: lerPercentual(textos[m].multa) ?? 0, jurosPercentualMes: lerPercentual(textos[m].juros) ?? 0 });
          return (
            <section key={m} className="bg-white rounded-card border border-surface-border p-4 sm:p-5 space-y-3" data-meio={m}>
              <div>
                <h3 className="text-sm font-semibold text-ink">{ROTULO_MEIO_COBRANCA[m]}</h3>
                <p className="text-xs text-ink-muted">{USO_DO_MEIO[m]}</p>
              </div>
              <FormGrid>
                <FormField label="Multa por atraso (%)" hint={`De 0 a ${ENCARGO_MAXIMO}`}>
                  <Input type="number" step="0.01" min={0} max={ENCARGO_MAXIMO} inputMode="decimal" value={textos[m].multa}
                    onChange={(e) => mudar(m, "multa", e.target.value)} aria-label={`Multa por atraso do ${ROTULO_MEIO_COBRANCA[m]} (%)`} data-multa-meio={m} />
                </FormField>
                <FormField label="Juros ao mês (%)" hint={`De 0 a ${ENCARGO_MAXIMO}`}>
                  <Input type="number" step="0.01" min={0} max={ENCARGO_MAXIMO} inputMode="decimal" value={textos[m].juros}
                    onChange={(e) => mudar(m, "juros", e.target.value)} aria-label={`Juros ao mês do ${ROTULO_MEIO_COBRANCA[m]} (%)`} data-juros-meio={m} />
                </FormField>
              </FormGrid>
              {avisos.length > 0 && (
                <ul className="space-y-1" data-avisos-legais={m}>
                  {avisos.map((a) => (
                    <li key={a} className="flex items-start gap-2 text-sm text-atencao-texto"><AlertTriangle className="w-4 h-4 mt-0.5 shrink-0" /> {a}</li>
                  ))}
                </ul>
              )}
            </section>
          );
        })}
      </fieldset>
      <p className="flex items-start gap-2 rounded-lg bg-atencao-claro border border-atencao px-3 py-2.5 text-sm text-atencao-texto" data-limites-legais>
        <Scale className="w-4 h-4 mt-0.5 shrink-0" /> {MSG_COBRANCAS.limites}
      </p>
      {leitura === "falhou" && <p role="alert" className="text-sm text-atrasado-texto" data-encargos-falha-leitura>{MSG_COBRANCAS.falhaLeitura}</p>}
      {erro && <p role="alert" className="text-sm text-atrasado-texto">{erro}</p>}
      {podeEditar && (
        <div className="flex flex-wrap justify-end gap-2">
          <VoltarAoPadrao disabled={leitura !== "ok"} aplicar={() => {
            setTextos({
              BOLETO: { multa: String(PADRAO_ENCARGOS.boletoMultaPercentual), juros: String(PADRAO_ENCARGOS.boletoJurosMesPercentual) },
              PIX: { multa: String(PADRAO_ENCARGOS.pixMultaPercentual), juros: String(PADRAO_ENCARGOS.pixJurosMesPercentual) },
            });
            setErro("");
          }} />
          <Button type="button" loading={salvando} disabled={leitura !== "ok"} onClick={salvar} data-salvar-encargos>Salvar</Button>
        </div>
      )}
    </div>
  );
}
