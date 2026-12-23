"use client";

import { useEffect, useState } from "react";
import { ToggleSwitch } from "@/components/ui/toggle-switch";

const DESCRICAO_LIGADO = "O Usuário de local vê e aprova, no Início do portal, o orçamento enviado para um local dele.";
const DESCRICAO_DESLIGADO = "Só o Administrador aprova pelo portal. O link do orçamento continua valendo para quem o recebe.";

/**
 * Acessos por local (#607, item f; PC2-17): "Aprovar orçamento do local", na aba Portal da ficha do cliente.
 * Desligado por padrão. Carrega e salva sozinho (/api/clientes/[id]/portal-orcamento-local).
 */
export function PortalOrcamentoLocal({ clienteId, ativo }: { clienteId: string; ativo: boolean }) {
  const [ligado, setLigado] = useState<boolean | null>(null);
  const [salvando, setSalvando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);

  useEffect(() => {
    if (!ativo || ligado !== null) return;
    fetch(`/api/clientes/${clienteId}/portal-orcamento-local`).then((r) => (r.ok ? r.json() : null)).then((d) => { if (d) setLigado(d.ligado === true); }).catch(() => {});
  }, [ativo, clienteId, ligado]);

  async function trocar(v: boolean) {
    setSalvando(true); setErro(null);
    try {
      const r = await fetch(`/api/clientes/${clienteId}/portal-orcamento-local`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ligado: v }) });
      if (!r.ok) { const e = await r.json().catch(() => ({})); setErro(e.erro ?? "Não foi possível salvar. Tente de novo."); return; }
      setLigado(v);
    } catch { setErro("Sem conexão. Tente de novo."); } finally { setSalvando(false); }
  }

  if (ligado === null) return null;
  return (
    <div className="border border-surface-border rounded-lg px-3" data-orcamento-local={ligado ? "ligado" : "desligado"}>
      <ToggleSwitch
        checked={ligado} disabled={salvando} onChange={trocar}
        label="Aprovar orçamento do local"
        description={ligado ? DESCRICAO_LIGADO : DESCRICAO_DESLIGADO}
      />
      {erro && <p className="text-xs text-atrasado-texto pb-2">{erro}</p>}
    </div>
  );
}
