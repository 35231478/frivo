"use client";

/**
 * O campo Modelo do orçamento aberto (Field): "Padrão do sistema" ou o mesmo documento sem a lista de materiais dentro
 * de cada serviço. Vale no link do cliente, na impressão e no PDF. O custo nunca vai ao documento.
 * Sem Orçamentos › editar, ou com o orçamento vencido, aprovado ou cancelado: só leitura.
 */
import { useState } from "react";
import { useRouter } from "next/navigation";
import { Select } from "@/components/ui/select";
import { toast } from "@/components/ui/avisos";
import { MODELOS_DOCUMENTO, ROTULO_MODELO, modeloDoDocumento, type ModeloDocumento } from "@/lib/orcamentos/documento-opcoes";

export function ModeloDocumentoCampo({ orcamentoId, inicial, podeEditar, travado }: {
  orcamentoId: string;
  inicial: { mostrarMateriais: boolean };
  /** Orçamentos › editar */
  podeEditar: boolean;
  /** Por que não muda (vencido, aprovado, cancelado), no hover; null = dá para mudar */
  travado: string | null;
}) {
  const router = useRouter();
  const [modelo, setModelo] = useState<ModeloDocumento>(modeloDoDocumento(inicial));
  const [salvando, setSalvando] = useState(false);

  async function salvar(novo: ModeloDocumento) {
    const antes = modelo;
    setModelo(novo);
    setSalvando(true);
    try {
      const r = await fetch(`/api/orcamentos/${orcamentoId}/opcoes-documento`, {
        method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ mostrarMateriais: novo === "PADRAO" }),
      });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) { setModelo(antes); toast(d.erro ?? "Não foi possível salvar o modelo. Tente de novo.", "erro"); return; }
      toast("Modelo do documento atualizado.");
      router.refresh();
    } catch {
      setModelo(antes);
      toast("Sem conexão. Tente de novo.", "erro");
    } finally { setSalvando(false); }
  }

  if (!podeEditar || travado) return <span title={travado ?? undefined} data-modelo-documento="leitura">{ROTULO_MODELO[modelo]}</span>;
  return (
    <Select value={modelo} onChange={(e) => salvar(e.target.value as ModeloDocumento)} disabled={salvando} aria-label="Modelo do documento" className="sm:max-w-xs" data-modelo-documento>
      {MODELOS_DOCUMENTO.map((m) => <option key={m} value={m}>{ROTULO_MODELO[m]}</option>)}
    </Select>
  );
}
