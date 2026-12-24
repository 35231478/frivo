"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { FormField } from "@/components/ui/form-field";
import { toast } from "@/components/ui/avisos";
import { SomenteLeitura } from "@/components/config/permissao-config";
import { VoltarAoPadrao } from "@/components/config/voltar-ao-padrao";
import { useModulos } from "@/components/providers/modulos-provider";
import { PADRAO_PRAZOS_AVISO } from "@/lib/config/padroes";
import { COLUNA_PRAZO, PRAZO_AVISO_MAX, prazosAvisoSchema, type PrazosAviso } from "@/lib/prazos-aviso";
import { veiculoAvisoDiasSchema } from "@/lib/veiculos/despesas";

type Chave = keyof PrazosAviso | "veiculo";
type Dias = Record<Chave, number>;
type Textos = Record<Chave, string>;

/** `modulo`: o campo some (e não é gravado) quando a empresa desligou o módulo */
const CAMPOS: { chave: Chave; label: string; dica: string; modulo?: string }[] = [
  { chave: "garantiaEquipamento", label: "Garantia do equipamento (dias)", dica: "A garantia do equipamento aparece como vencendo quando o fim está dentro destes dias. 0 = só no próprio dia." },
  { chave: "foraDaFaixa", label: "Medições fora da faixa (dias)", dica: "O painel inicial e a lista de equipamentos contam as medições fora da faixa dos últimos dias. Mínimo de 1." },
  { chave: "garantiaObra", label: "Garantia da obra (dias)", dica: "A obra entregue mostra “Garantia a vencer” quando o fim está dentro destes dias. 0 = só no próprio dia.", modulo: "projetos" },
  { chave: "veiculo", label: "Documentos e revisões do veículo (dias)", dica: "O documento e a revisão do veículo avisam quando a data está dentro destes dias. 0 = só no próprio dia.", modulo: "veiculos" },
];
const PADRAO: Dias = {
  garantiaEquipamento: PADRAO_PRAZOS_AVISO[COLUNA_PRAZO.garantiaEquipamento], foraDaFaixa: PADRAO_PRAZOS_AVISO[COLUNA_PRAZO.foraDaFaixa],
  garantiaObra: PADRAO_PRAZOS_AVISO[COLUNA_PRAZO.garantiaObra], veiculo: PADRAO_PRAZOS_AVISO.veiculoAvisoDias,
};
const emTexto = (d: Dias) => Object.fromEntries(Object.entries(d).map(([k, v]) => [k, String(v)])) as Textos;

/**
 * PRAZOS DE AVISO da empresa (GER-05 e VE-18): com quantos dias de antecedência cada aviso aparece. As rotas já existiam;
 * aqui é a tela delas, embaixo das etapas com prazo. Sem Configurações › gerenciar: só leitura.
 */
export function PrazosAvisoClient({ inicial, podeEditar }: { inicial: Dias; podeEditar: boolean }) {
  const router = useRouter();
  const { tem } = useModulos();
  const campos = CAMPOS.filter((c) => !c.modulo || tem(c.modulo));
  const [dias, setDias] = useState<Textos>(emTexto(inicial));
  const [erros, setErros] = useState<Partial<Textos>>({});
  const [erro, setErro] = useState<string | null>(null);
  const [salvando, setSalvando] = useState(false);

  /** O mesmo limite da rota, no campo */
  function conferir(): Partial<Textos> {
    const r: Partial<Textos> = {};
    for (const { chave } of campos) {
      if (!dias[chave].trim()) { r[chave] = "Informe os dias."; continue; }
      const n = Number(dias[chave]);
      const lido = chave === "veiculo" ? veiculoAvisoDiasSchema.safeParse({ avisoDias: n }) : prazosAvisoSchema.safeParse({ [chave]: n });
      if (!lido.success) r[chave] = lido.error.issues[0]?.message ?? `No máximo ${PRAZO_AVISO_MAX} dias.`;
    }
    return r;
  }

  async function gravar(rota: string, corpo: Record<string, number>): Promise<string | null> {
    const r = await fetch(`/api/configuracoes/${rota}`, { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(corpo) });
    if (r.ok) return null;
    const j = await r.json().catch(() => ({}));
    return j.erro ?? "Não foi possível salvar. Tente de novo.";
  }

  async function salvar() {
    const e = conferir();
    setErros(e); setErro(null);
    if (Object.keys(e).length) return;
    setSalvando(true);
    try {
      // Só o que está na tela: o campo do módulo desligado fica como está no banco
      const avisos = Object.fromEntries(campos.filter((c) => c.chave !== "veiculo").map((c) => [c.chave, Number(dias[c.chave])]));
      const falha = (await gravar("prazos-aviso", avisos))
        ?? (campos.some((c) => c.chave === "veiculo") ? await gravar("veiculos", { avisoDias: Number(dias.veiculo) }) : null);
      if (falha) { setErro(falha); return; }
      toast("Prazos de aviso salvos.");
      router.refresh();
    } catch {
      setErro("Sem conexão. Tente de novo.");
    } finally { setSalvando(false); }
  }

  return (
    <section className="card-padded space-y-4 mt-6" data-prazos-aviso>
      <h3 className="section-title">Prazos de aviso</h3>
      <fieldset disabled={!podeEditar} className="grid grid-cols-1 sm:grid-cols-2 gap-4 min-w-0">
        {campos.map((c) => (
          <FormField key={c.chave} label={c.label} dica={c.dica} error={erros[c.chave]}>
            <Input type="number" inputMode="numeric" min={c.chave === "foraDaFaixa" ? 1 : 0} max={PRAZO_AVISO_MAX} value={dias[c.chave]} className="max-w-[10rem]"
              onChange={(e) => { const v = e.target.value; setDias((d) => ({ ...d, [c.chave]: v })); setErros((x) => ({ ...x, [c.chave]: undefined })); }} data-prazo-aviso={c.chave} />
          </FormField>
        ))}
      </fieldset>
      {erro && <p role="alert" className="text-sm font-medium text-atrasado" data-erro-prazos-aviso>{erro}</p>}
      {podeEditar ? (
        <div className="flex flex-wrap justify-end gap-2">
          <VoltarAoPadrao aplicar={() => { setDias((d) => ({ ...d, ...Object.fromEntries(campos.map((c) => [c.chave, String(PADRAO[c.chave])])) })); setErros({}); setErro(null); }} />
          <Button type="button" onClick={salvar} loading={salvando} data-salvar-prazos-aviso>Salvar</Button>
        </div>
      ) : <SomenteLeitura />}
    </section>
  );
}
