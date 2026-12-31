"use client";

import { useRouter } from "next/navigation";
import { useGravarConfig } from "@/lib/ao-mesmo-tempo/gravar";
import { useState } from "react";
import { VoltarAoPadrao } from "@/components/config/voltar-ao-padrao";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { toast } from "@/components/ui/avisos";
import { FormField, FormGrid, FormSection } from "@/components/ui/form-field";
import { CONFIG_PRECO_PADRAO, conferirConfigPreco, precoPeloCusto, type ConfigPreco } from "@/lib/ia/orcamento/preco";
import { numeroDigitado } from "@/lib/forms/erros";
import { textoDinheiro } from "@/lib/ui/dinheiro";

/**
 * Configurações › Orçamentos e propostas › Formação de preço: a margem, os impostos, o custo da hora e o deslocamento que
 * dão o preço sugerido no cadastro do serviço e nas linhas lidas dos documentos do orçamento. Só aparece para quem pode
 * ver custo de compra; sem Configurações › gerenciar, só leitura.
 */

const DICA = "Base do preço sugerido no cadastro do serviço e nas linhas lidas dos documentos do orçamento. Preço = custo ÷ (1 − margem − impostos). Preço já cadastrado não muda.";

const paraTexto = (n: number | null) => (n == null ? "" : String(n).replace(".", ","));
/** Valor em R$ com os centavos; com mais de duas casas, como foi gravado (abrir e salvar não muda o número) */
const emReais = (n: number | null) => (n != null && Math.abs(n * 100 - Math.round(n * 100)) > 1e-6 ? paraTexto(n) : textoDinheiro(n));
const lerNumero = (s: string): number | null => (s.trim() ? numeroDigitado(s) ?? NaN : null);
const brl = (n: number) => n.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });

export function PrecoCustoConfig({ inicial, custoHoraDaEquipe = null, podeEditar }: { inicial: ConfigPreco; custoHoraDaEquipe?: number | null; podeEditar: boolean }) {
  const router = useRouter();
  const [margem, setMargem] = useState(paraTexto(inicial.margemPct));
  const [impostos, setImpostos] = useState(paraTexto(inicial.impostosPct));
  const [km, setKm] = useState(emReais(inicial.custoKm));
  const [visita, setVisita] = useState(emReais(inicial.custoVisita));
  const [hora, setHora] = useState(emReais(inicial.custoHora));
  const [kmVisita, setKmVisita] = useState(paraTexto(inicial.kmVisita));
  const [salvando, setSalvando] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);

  const cfg: ConfigPreco = { margemPct: lerNumero(margem) ?? 0, impostosPct: lerNumero(impostos) ?? 0, custoKm: lerNumero(km), custoVisita: lerNumero(visita), custoHora: lerNumero(hora), kmVisita: lerNumero(kmVisita) };
  const gravar = useGravarConfig("/api/configuracoes/preco-custo", cfg);
  const problema = conferirConfigPreco(cfg);
  const exemplo = problema ? null : precoPeloCusto(100, cfg);

  async function salvar() {
    if (problema) { setMsg(problema); return; }
    setSalvando(true); setMsg(null);
    try {
      const r = await gravar(cfg);
      const d = await r.json().catch(() => null);
      if (!r.ok) { setMsg(typeof d?.erro === "string" ? d.erro : "Não foi possível salvar. Tente de novo."); return; }
      toast("Formação de preço salva.");
      router.refresh();
    } catch {
      setMsg("Sem conexão. Tente de novo.");
    } finally { setSalvando(false); }
  }

  return (
    <div className="bg-white rounded-card border border-surface-border p-6 space-y-6 mt-6" id="formacao-de-preco" data-preco-custo-config>
      <fieldset disabled={!podeEditar} className="space-y-6 disabled:opacity-90">
        <FormSection title="Formação de preço" dica={DICA}>
          <FormGrid cols={3}>
            <FormField label="Margem padrão (%)" dica="A parte do preço que fica como margem, depois do custo e dos impostos.">
              <Input inputMode="decimal" value={margem} onChange={(e) => setMargem(e.target.value)} placeholder="0" data-margem-padrao />
            </FormField>
            <FormField label="Impostos sobre a venda (%)" dica="Os impostos que saem do preço de venda (por exemplo Simples Nacional ou ISS).">
              <Input inputMode="decimal" value={impostos} onChange={(e) => setImpostos(e.target.value)} placeholder="0" data-impostos-venda />
            </FormField>
            <FormField label="Custo da hora por pessoa (R$)" dica="Salário, encargos e benefícios de uma pessoa, divididos pelas horas trabalhadas no mês. Em branco, vale a média do Custo de pessoal.">
              <Input inputMode="decimal" value={hora} onChange={(e) => setHora(e.target.value)} placeholder={custoHoraDaEquipe != null ? `${brl(custoHoraDaEquipe)} (Custo de pessoal)` : "Sem custo da hora"} data-custo-hora />
            </FormField>
            <FormField label="Km por visita (ida e volta)" dica="A distância média de um atendimento. Com o custo por km, dá o deslocamento de cada visita.">
              <Input inputMode="decimal" value={kmVisita} onChange={(e) => setKmVisita(e.target.value)} placeholder="Sem km por visita" data-km-visita />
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
        <div className="flex flex-wrap justify-end gap-2 pt-2 border-t border-surface-linha">
          <VoltarAoPadrao aplicar={() => {
            const d = CONFIG_PRECO_PADRAO;
            setMargem(paraTexto(d.margemPct)); setImpostos(paraTexto(d.impostosPct)); setKm(emReais(d.custoKm)); setVisita(emReais(d.custoVisita)); setHora(emReais(d.custoHora)); setKmVisita(paraTexto(d.kmVisita)); setMsg(null);
          }} />
          <Button onClick={salvar} loading={salvando} disabled={!!problema} data-salvar-preco-custo>Salvar formação de preço</Button>
        </div>
      )}
    </div>
  );
}
