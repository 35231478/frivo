"use client";

import { aVista } from "@/components/ui/a-vista";
import { useGravarConfig } from "@/lib/ao-mesmo-tempo/gravar";
import { VoltarAoPadrao } from "@/components/config/voltar-ao-padrao";
import { PADRAO_ENCARGOS } from "@/lib/config/padroes";
import { useEffect, useState, type ComponentProps } from "react";
import { AlertTriangle, Scale } from "lucide-react";
import { toast } from "@/components/ui/avisos";
import { Button } from "@/components/ui/button";
import { Drawer } from "@/components/ui/drawer";
import { Input } from "@/components/ui/input";
import { FormField, FormGrid } from "@/components/ui/form-field";
import { SomenteLeitura, erroDaResposta, usePodeGerenciarConfig } from "@/components/config/permissao-config";
import { ENCARGO_MAXIMO } from "@/lib/financeiro/boleto-encargos";
import {
  MEIOS_COBRANCA, MSG_COBRANCAS, ROTULO_MEIO_COBRANCA, avisosLegais, lerPercentual, motivoNaoSalvarEncargos,
  type EncargosPorMeio, type MeioCobranca,
} from "@/lib/financeiro/cobranca-encargos";
import { ErroAoCarregar } from "@/components/ui/sem-dado";

type Textos = Record<MeioCobranca, { multa: string; juros: string }>;
const VAZIO: Textos = { BOLETO: { multa: "", juros: "" }, PIX: { multa: "", juros: "" } };

/** O que cada meio faz com a multa e os juros (abaixo do nome) */
const USO_DO_MEIO: Record<MeioCobranca, string> = {
  BOLETO: "Vai ao banco em todo boleto emitido, a rotina dos contratos inclusive",
  PIX: "Sugerido no Informar recebimento da parcela paga com atraso",
};

/** O campo do percentual com o % à direita */
function InputPercentual(props: ComponentProps<typeof Input>) {
  return (
    <div className="relative">
      <Input type="text" inputMode="decimal" autoComplete="off" {...props} className="pr-9" />
      <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-sm text-ink-muted" aria-hidden>%</span>
    </div>
  );
}

const texto = (n: number) => String(n).replace(".", ",");
const deEncargos = (d: EncargosPorMeio): Textos => ({
  BOLETO: { multa: texto(d.BOLETO.multaPercentual), juros: texto(d.BOLETO.jurosPercentualMes) },
  PIX: { multa: texto(d.PIX.multaPercentual), juros: texto(d.PIX.jurosPercentualMes) },
});

/**
 * Configurações › Configurar cobranças (e a gaveta da tela Inadimplentes): a multa e os juros padrão do boleto e do Pix numa tela só, com o aviso dos
 * limites legais. Salvar só depois de ler o que está gravado: antes (ou se a leitura falhar) os campos vazios
 * gravariam 0%. Editar: Configurações › gerenciar.
 */
function useCobrancas(aoSalvar?: () => void) {
  const podeEditar = usePodeGerenciarConfig();
  const [textos, setTextos] = useState<Textos>(VAZIO);
  const [salvando, setSalvando] = useState(false);
  const [erro, setErro] = useState("");
  const [leitura, setLeitura] = useState<"lendo" | "ok" | "falhou">("lendo");
  const [mudou, setMudou] = useState(false);
  const [tentativa, setTentativa] = useState(0);
  const montar = () => Object.fromEntries(MEIOS_COBRANCA.map((m) => [m, { multaPercentual: lerPercentual(textos[m].multa), jurosPercentualMes: lerPercentual(textos[m].juros) }]));
  const gravar = useGravarConfig("/api/configuracoes/cobrancas", montar(), { pronto: leitura === "ok" });
  const lerDeNovo = () => { setLeitura("lendo"); setTentativa((n) => n + 1); };

  useEffect(() => {
    fetch("/api/configuracoes/cobrancas").then((r) => (r.ok ? r.json() : null)).then((d: EncargosPorMeio | null) => {
      if (!d?.BOLETO || !d.PIX) { setLeitura("falhou"); return; }
      setTextos(deEncargos(d));
      setLeitura("ok");
    }).catch(() => setLeitura("falhou"));
  }, [tentativa]);

  const mudar = (m: MeioCobranca, campo: "multa" | "juros", v: string) => { setMudou(true); setTextos((t) => ({ ...t, [m]: { ...t[m], [campo]: v } })); };

  async function salvar() {
    if (leitura !== "ok") return;
    const motivo = motivoNaoSalvarEncargos(textos);
    if (motivo) { setErro(motivo); return; }
    setErro(""); setSalvando(true);
    const corpo = montar();
    try {
      const res = await gravar(corpo);
      if (!res.ok) { setErro(await erroDaResposta(res, "Não foi possível salvar. Tente de novo.")); return; }
      toast(MSG_COBRANCAS.salvo);
      setMudou(false);
      aoSalvar?.();
    } catch { setErro("Sem conexão. Tente de novo."); } finally { setSalvando(false); }
  }

  function voltarAoPadrao() {
    setMudou(true);
    setTextos({
      BOLETO: { multa: texto(PADRAO_ENCARGOS.boletoMultaPercentual), juros: texto(PADRAO_ENCARGOS.boletoJurosMesPercentual) },
      PIX: { multa: texto(PADRAO_ENCARGOS.pixMultaPercentual), juros: texto(PADRAO_ENCARGOS.pixJurosMesPercentual) },
    });
    setErro("");
  }

  return { podeEditar, textos, salvando, erro, leitura, lerDeNovo, mudou, mudar, salvar, voltarAoPadrao };
}

function CamposCobrancas({ podeEditar, textos, mudar, leitura, lerDeNovo, erro }: ReturnType<typeof useCobrancas>) {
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
              <h4 className="text-xs font-medium text-ink-muted">Multa e juros por atraso</h4>
              <FormGrid>
                <FormField label="Multa por atraso" hint={`De 0 a ${ENCARGO_MAXIMO}`}>
                  <InputPercentual value={textos[m].multa}
                    onChange={(e) => mudar(m, "multa", e.target.value)} aria-label={`Multa por atraso do ${ROTULO_MEIO_COBRANCA[m]} (%)`} data-multa-meio={m} />
                </FormField>
                <FormField label="Juros ao mês" hint={`De 0 a ${ENCARGO_MAXIMO}`}>
                  <InputPercentual value={textos[m].juros}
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
      {leitura === "falhou" && <ErroAoCarregar compacto oque="a multa e os juros" onTentar={lerDeNovo} data-encargos-falha-leitura />}
      {erro && <p ref={aVista} role="alert" className="text-sm text-atrasado-texto">{erro}</p>}
    </div>
  );
}

export function CobrancasConfig() {
  const c = useCobrancas();
  return (
    <div className="space-y-4">
      <CamposCobrancas {...c} />
      {c.podeEditar && (
        <div className="flex flex-wrap justify-end gap-2">
          <VoltarAoPadrao disabled={c.leitura !== "ok"} aplicar={c.voltarAoPadrao} />
          <Button type="button" loading={c.salvando} disabled={c.leitura !== "ok"} onClick={c.salvar} data-salvar-encargos>Salvar</Button>
        </div>
      )}
    </div>
  );
}

/** A mesma tela na gaveta, com Cancelar e Salvar no rodapé */
export function GavetaCobrancas({ aberta, onFechar }: { aberta: boolean; onFechar: () => void }) {
  return aberta ? <ConteudoGaveta onFechar={onFechar} /> : null;
}

function ConteudoGaveta({ onFechar }: { onFechar: () => void }) {
  const c = useCobrancas(onFechar);
  return (
    <Drawer aberto onFechar={onFechar} titulo="Configurar cobranças" tamanho="media" setaVoltar alteracoesNaoSalvas={c.mudou}
      rodape={
        <>
          <Button type="button" variant="secondary" onClick={onFechar} data-cancelar-cobrancas>{c.podeEditar ? "Cancelar" : "Fechar"}</Button>
          {c.podeEditar && <Button type="button" loading={c.salvando} disabled={c.leitura !== "ok"} onClick={c.salvar} data-salvar-encargos>Salvar</Button>}
        </>
      }>
      <div className="space-y-4" data-gaveta-cobrancas>
        {!c.podeEditar && <SomenteLeitura />}
        <CamposCobrancas {...c} />
      </div>
    </Drawer>
  );
}
