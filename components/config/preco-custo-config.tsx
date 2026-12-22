"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { toast } from "@/components/ui/avisos";
import { FormField, FormGrid, FormSection } from "@/components/ui/form-field";
import { conferirConfigPreco, precoPeloCusto, type ConfigPreco } from "@/lib/ia/orcamento/preco";

/**
 * FRIVO IA, FASE 3 (Entrega C): Configurações › Orçamentos e propostas › Preço pelo custo. A margem, os impostos e o
 * deslocamento que o "Elaborar com a IA" usa para sugerir o preço de cada linha pelo custo. Só aparece para quem
 * pode ver custo de compra; sem Configurações › gerenciar, só leitura.
 */

const DICA = "Na lista de materiais e serviços lida dos documentos do orçamento, o preço de cada linha sai do custo: preço = custo ÷ (1 − margem − impostos). Material pelo custo médio do estoque (sem entrada, a última nota de compra); serviço pelas horas × o custo-hora médio da equipe de campo. Sem custo, o preço fica em branco. O preço entra como rascunho: a pessoa confere e salva.";

const paraTexto = (n: number | null) => (n == null ? "" : String(n).replace(".", ","));
const lerNumero = (s: string): number | null => {
  const t = s.includes(",") ? s.trim().replace(/\./g, "").replace(",", ".") : s.trim();
  if (!t) return null;
  const n = Number(t);
  return Number.isFinite(n) ? n : NaN;
};
const brl = (n: number) => n.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });

export function PrecoCustoConfig({ inicial, podeEditar }: { inicial: ConfigPreco; podeEditar: boolean }) {
  const [margem, setMargem] = useState(paraTexto(inicial.margemPct));
  const [impostos, setImpostos] = useState(paraTexto(inicial.impostosPct));
  const [km, setKm] = useState(paraTexto(inicial.custoKm));
  const [visita, setVisita] = useState(paraTexto(inicial.custoVisita));
  const [salvando, setSalvando] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);

  const cfg: ConfigPreco = { margemPct: lerNumero(margem) ?? 0, impostosPct: lerNumero(impostos) ?? 0, custoKm: lerNumero(km), custoVisita: lerNumero(visita) };
  const problema = conferirConfigPreco(cfg);
  const exemplo = problema ? null : precoPeloCusto(100, cfg);

  async function salvar() {
    if (problema) { setMsg(problema); return; }
    setSalvando(true); setMsg(null);
    try {
      const r = await fetch("/api/configuracoes/preco-custo", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(cfg) });
      const d = await r.json().catch(() => null);
      if (!r.ok) { setMsg(typeof d?.erro === "string" ? d.erro : "Não foi possível salvar."); return; }
      toast("Preço pelo custo salvo.");
    } catch {
      setMsg("Sem conexão. Tente de novo.");
    } finally { setSalvando(false); }
  }

  return (
    <div className="bg-white rounded-card border border-surface-border p-6 space-y-6 mt-6" data-preco-custo-config>
      <fieldset disabled={!podeEditar} className="space-y-6 disabled:opacity-90">
        <FormSection title="Preço pelo custo" dica={DICA}>
          <FormGrid cols={2}>
            <FormField label="Margem padrão (%)" dica="A parte do preço que fica como margem, depois do custo e dos impostos.">
              <Input inputMode="decimal" value={margem} onChange={(e) => setMargem(e.target.value)} placeholder="0" data-margem-padrao />
            </FormField>
            <FormField label="Impostos sobre a venda (%)" dica="Os impostos que saem do preço de venda (por exemplo Simples Nacional ou ISS).">
              <Input inputMode="decimal" value={impostos} onChange={(e) => setImpostos(e.target.value)} placeholder="0" data-impostos-venda />
            </FormField>
            <FormField label="Custo por km (R$)" dica="Combustível e desgaste do veículo por km rodado, ida e volta.">
              <Input inputMode="decimal" value={km} onChange={(e) => setKm(e.target.value)} placeholder="Sem custo por km" data-custo-km />
            </FormField>
            <FormField label="Custo fixo por visita (R$)" dica="Pedágio, estacionamento e o tempo de trajeto de cada ida à obra.">
              <Input inputMode="decimal" value={visita} onChange={(e) => setVisita(e.target.value)} placeholder="Sem custo por visita" data-custo-visita />
            </FormField>
          </FormGrid>
          <p className="mt-3 text-sm text-ink-muted" data-exemplo-preco>
            {exemplo != null ? `Exemplo: custo de ${brl(100)} vira preço de ${brl(exemplo)}.` : problema}
          </p>
        </FormSection>
      </fieldset>
      {msg && <div role="alert" className="bg-atrasado-claro border border-atrasado/20 text-atrasado-texto text-sm rounded-lg px-4 py-3" data-erro-preco-custo>{msg}</div>}
      {podeEditar && (
        <div className="flex justify-end pt-2 border-t border-surface-linha">
          <Button onClick={salvar} loading={salvando} disabled={!!problema} data-salvar-preco-custo>Salvar preço pelo custo</Button>
        </div>
      )}
    </div>
  );
}
