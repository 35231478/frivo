"use client";

import { confirmar } from "@/components/ui/avisos";
import { useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { FileSignature, CheckCircle2, AlertCircle, ArrowRight } from "lucide-react";
import { usePermissoes } from "@/components/providers/permissoes-provider";
import { useModulos } from "@/components/providers/modulos-provider";
import { permissaoDeModuloDesligado } from "@/lib/modulos/catalogo";

interface ConverterContratoProps {
  orcamentoId: string;
}

export function ConverterContrato({ orcamentoId }: ConverterContratoProps) {
  const router = useRouter();
  const [carregando, setCarregando] = useState(false);
  const [erro, setErro] = useState("");
  const [sucesso, setSucesso] = useState<{ contratoId: string; numero: string } | null>(null);
  // auditoria 05/12, O5: a mesma exigência da API (Contratos › Criar, com o módulo dono da permissão ligado)
  const { pode } = usePermissoes();
  const { desligados } = useModulos();
  const podeConverter = pode("contratos", "criar") && !permissaoDeModuloDesligado(new Set(desligados), "contratos", "criar");
  if (!podeConverter && !sucesso) return null;

  async function converter() {
    if (!(await confirmar({ titulo: "Converter em contrato?", mensagem: "Cria um contrato ativo com estes dados; a proposta passa para Convertida. O contrato pode ser editado depois.", confirmarTexto: "Converter em contrato" }))) return;
    setCarregando(true);
    setErro("");
    try {
      const res = await fetch(`/api/orcamentos/${orcamentoId}/gerar-contrato`, { method: "POST" });
      const data = await res.json();
      if (!res.ok) {
        setErro(data.erro ?? "Não foi possível converter a proposta. Tente de novo.");
        return;
      }
      setSucesso({ contratoId: data.contratoId, numero: data.numero });
      router.refresh();
    } catch {
      setErro("Sem conexão. Tente de novo.");
    } finally {
      setCarregando(false);
    }
  }

  if (sucesso) {
    return (
      <div className="bg-success-50 border-2 border-success-500 text-success-700 rounded-card px-5 py-4 flex items-center justify-between gap-3 flex-wrap">
        <div className="flex items-center gap-3">
          <CheckCircle2 className="w-6 h-6 shrink-0" />
          <p className="font-semibold">Contrato {sucesso.numero} criado.</p>
        </div>
        <Link href={`/contratos/${sucesso.contratoId}`} className="inline-flex items-center gap-1.5 font-semibold hover:underline">
          Ver contrato <ArrowRight className="w-4 h-4" />
        </Link>
      </div>
    );
  }

  return (
    <div className="bg-success-50/60 border border-success-500/40 rounded-card px-5 py-4 flex items-center justify-between gap-3 flex-wrap">
      <div>
        <p className="font-semibold text-ink flex items-center gap-2"><FileSignature className="w-4 h-4 text-success-600" /> Proposta aprovada pelo cliente</p>
        <p className="text-sm text-ink-muted">Gere o contrato. Depois, os planos de manutenção saem daqui em rascunho, já preenchidos.</p>
        {erro && <p className="text-sm text-atrasado mt-1 flex items-center gap-1"><AlertCircle className="w-3.5 h-3.5" /> {erro}</p>}
      </div>
      <Button type="button" variant="primary" loading={carregando} onClick={converter}>
        <FileSignature className="w-4 h-4" /> Converter em Contrato
      </Button>
    </div>
  );
}
