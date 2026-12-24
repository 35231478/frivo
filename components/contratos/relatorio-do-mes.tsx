"use client";

import { Download, FileText } from "lucide-react";
import { FormField } from "@/components/ui/form-field";
import { ItemMenu } from "@/components/ui/menu-acoes";
import { Modal } from "@/components/ui/modal";
import { Select } from "@/components/ui/select";
import { LocalDoRelatorio } from "@/components/contratos/local-do-relatorio";
import { mesPadraoDoRelatorio, tituloDoMes } from "@/lib/contratos/relatorio-mensal";
import { hojeISO } from "@/lib/pmoc";

export interface DadosRelatorioDoMes { meses: string[]; locais: { id: string; nome: string }[] }

/** O item em Outras ações do contrato que já começou */
export const ItemRelatorioDoMes = ({ onClick }: { onClick: () => void }) => <ItemMenu id="relatorio-mensal" icone={FileText} onClick={onClick}>Relatório mensal</ItemMenu>;

/** "Relatório mensal" (Outras ações do contrato): o PDF que o cliente baixa no portal, do contrato inteiro ou de um local */
export function JanelaRelatorioDoMes({ contratoId, numero, dados, onFechar }: { contratoId: string; numero: string; dados: DadosRelatorioDoMes; onFechar: () => void }) {
  return (
    <Modal aberto onFechar={onFechar} tamanho="sm" titulo={`Relatório mensal do contrato ${numero}`}>
      <form action={`/api/contratos/${encodeURIComponent(contratoId)}/relatorio-mensal`} method="get" target="_blank" className="space-y-4" data-dialogo-relatorio-mensal>
        {dados.locais.length > 1 && (
          <FormField label="Local"><LocalDoRelatorio id="relatorio-local" locais={dados.locais} className="w-full" /></FormField>
        )}
        <FormField label="Mês">
          <Select id="relatorio-mes" name="mes" defaultValue={mesPadraoDoRelatorio(dados.meses, hojeISO())}>
            {dados.meses.map((m) => <option key={m} value={m}>{tituloDoMes(m)}</option>)}
          </Select>
        </FormField>
        <div className="flex justify-end">
          <button type="submit" className="btn-primary min-h-[44px]" data-baixar-relatorio-mensal><Download className="w-4 h-4" aria-hidden /> Baixar PDF</button>
        </div>
      </form>
    </Modal>
  );
}
