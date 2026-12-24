"use client";

/** "Transportadora e volumes" da NF-e de produto: a mesma seção na nota da venda e na avulsa (compra e remessa) */
import { ChevronDown } from "lucide-react";
import { FormField } from "@/components/ui/form-field";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { MODALIDADES_FRETE, type TransporteNfe } from "@/lib/nfe/nota-nfe";
import { numeroDigitado } from "@/lib/forms/erros";

export interface Transporte {
  modalidadeFrete: number; transpNome: string; transpCpfCnpj: string; transpInscricaoEstadual: string; transpEndereco: string;
  transpCidade: string; transpUf: string; volumesQuantidade: string; volumesEspecie: string; pesoLiquido: string; pesoBruto: string;
}
export const TRANSPORTE_VAZIO: Transporte = {
  modalidadeFrete: 9, transpNome: "", transpCpfCnpj: "", transpInscricaoEstadual: "", transpEndereco: "", transpCidade: "", transpUf: "",
  volumesQuantidade: "", volumesEspecie: "", pesoLiquido: "", pesoBruto: "",
};
const numeroOuNulo = (t: string) => (t.trim() === "" ? null : numeroDigitado(t) ?? NaN);

/** O que está digitado, no formato que a rota recebe */
export const transporteDoPedido = (t: Transporte): TransporteNfe => ({
  modalidadeFrete: t.modalidadeFrete, transpNome: t.transpNome, transpCpfCnpj: t.transpCpfCnpj, transpInscricaoEstadual: t.transpInscricaoEstadual,
  transpEndereco: t.transpEndereco, transpCidade: t.transpCidade, transpUf: t.transpUf, volumesQuantidade: numeroOuNulo(t.volumesQuantidade),
  volumesEspecie: t.volumesEspecie, pesoLiquido: numeroOuNulo(t.pesoLiquido), pesoBruto: numeroOuNulo(t.pesoBruto),
});
/** O que está gravado na nota, de volta para os campos */
export const transporteDaNota = (t: TransporteNfe | null | undefined): Transporte => {
  const num = (v: number | null | undefined) => (v == null ? "" : v.toLocaleString("pt-BR", { maximumFractionDigits: 3, useGrouping: false }));
  return t ? {
    modalidadeFrete: t.modalidadeFrete, transpNome: t.transpNome ?? "", transpCpfCnpj: t.transpCpfCnpj ?? "", transpInscricaoEstadual: t.transpInscricaoEstadual ?? "",
    transpEndereco: t.transpEndereco ?? "", transpCidade: t.transpCidade ?? "", transpUf: t.transpUf ?? "", volumesQuantidade: num(t.volumesQuantidade),
    volumesEspecie: t.volumesEspecie ?? "", pesoLiquido: num(t.pesoLiquido), pesoBruto: num(t.pesoBruto),
  } : TRANSPORTE_VAZIO;
};

export function TransporteCampos({ transporte, onChange, aberto, onAbrir }: {
  transporte: Transporte; onChange: (f: (t: Transporte) => Transporte) => void; aberto: boolean; onAbrir: (v: boolean) => void;
}) {
  const tp = (k: keyof Transporte) => (e: React.ChangeEvent<HTMLInputElement>) => { const v = e.target.value; onChange((t) => ({ ...t, [k]: v })); };
  return (
    <section className="rounded-lg border border-line">
      <button type="button" className="w-full flex items-center justify-between px-3 py-2 text-sm font-semibold text-ink" aria-expanded={aberto}
        onClick={() => onAbrir(!aberto)} data-acao="ver-transporte">
        Transportadora e volumes (opcional)<ChevronDown className={`w-4 h-4 transition-transform ${aberto ? "rotate-180" : ""}`} />
      </button>
      {aberto && (
        <div className="grid gap-3 sm:grid-cols-2 px-3 pb-3" data-transporte-nfe>
          <FormField label="Quem paga o frete" className="sm:col-span-2">
            <Select value={String(transporte.modalidadeFrete)} onChange={(e) => { const v = Number(e.target.value); onChange((t) => ({ ...t, modalidadeFrete: v })); }} data-campo="modalidade-frete">
              {MODALIDADES_FRETE.map((m) => <option key={m.codigo} value={m.codigo}>{m.label}</option>)}
            </Select>
          </FormField>
          <FormField label="Transportadora"><Input value={transporte.transpNome} onChange={tp("transpNome")} maxLength={120} /></FormField>
          <FormField label="CPF/CNPJ"><Input value={transporte.transpCpfCnpj} onChange={tp("transpCpfCnpj")} inputMode="numeric" maxLength={18} /></FormField>
          <FormField label="Inscrição estadual"><Input value={transporte.transpInscricaoEstadual} onChange={tp("transpInscricaoEstadual")} maxLength={20} /></FormField>
          <FormField label="Endereço"><Input value={transporte.transpEndereco} onChange={tp("transpEndereco")} maxLength={120} /></FormField>
          <FormField label="Cidade"><Input value={transporte.transpCidade} onChange={tp("transpCidade")} maxLength={60} /></FormField>
          <FormField label="UF"><Input value={transporte.transpUf} onChange={tp("transpUf")} maxLength={2} /></FormField>
          <FormField label="Volumes"><Input value={transporte.volumesQuantidade} onChange={tp("volumesQuantidade")} inputMode="numeric" /></FormField>
          <FormField label="Espécie"><Input value={transporte.volumesEspecie} onChange={tp("volumesEspecie")} placeholder="Caixa" maxLength={60} /></FormField>
          <FormField label="Peso líquido (kg)"><Input value={transporte.pesoLiquido} onChange={tp("pesoLiquido")} inputMode="decimal" /></FormField>
          <FormField label="Peso bruto (kg)"><Input value={transporte.pesoBruto} onChange={tp("pesoBruto")} inputMode="decimal" /></FormField>
        </div>
      )}
    </section>
  );
}
