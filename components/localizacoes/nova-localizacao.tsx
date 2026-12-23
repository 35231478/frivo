"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { ChevronLeft } from "lucide-react";
import { FormField } from "@/components/ui/form-field";
import { ClienteCombobox } from "@/components/ui/cliente-combobox";
import { ProtegerSaida } from "@/components/ui/proteger-saida";
import { UnidadesManager } from "@/components/forms/unidades-manager";
import { abrirFichaCriada } from "@/components/listagem/painel-sobre-lista";

type Cliente = { id: string; nome: string; unidades: any[]; contatosCliente: { id: string; nome: string }[] } & Record<string, any>;

/** Escolhe o cliente e preenche o local, com o mesmo formulário da ficha do cliente */
export function NovaLocalizacao() {
  const [clienteId, setClienteId] = useState("");
  const [cliente, setCliente] = useState<Cliente | null>(null);
  const [erro, setErro] = useState("");
  useEffect(() => {
    setCliente(null); setErro("");
    if (!clienteId) return;
    let vivo = true;
    fetch(`/api/clientes/${encodeURIComponent(clienteId)}`, { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : Promise.reject(r)))
      .then((c) => { if (vivo) setCliente(c); })
      .catch(() => { if (vivo) setErro("Não foi possível carregar o cliente. Escolha de novo."); });
    return () => { vivo = false; };
  }, [clienteId]);

  return (
    <div className="max-w-3xl mx-auto space-y-4" data-nova-localizacao>
      <header className="flex items-center gap-2">
        <Link href="/localizacoes" aria-label="Voltar às localizações" className="p-2 -ml-2 rounded-lg text-ink-muted hover:text-ink hover:bg-white"><ChevronLeft className="w-5 h-5" aria-hidden /></Link>
        <h1 className="page-title">Nova localização</h1>
      </header>
      <ProtegerSaida>
        <div className="space-y-4">
          <div className="rounded-card border border-surface-border bg-white p-4">
            <FormField label="Cliente" required><ClienteCombobox value={clienteId} onChange={setClienteId} soDoTipo /></FormField>
            {erro && <p className="mt-2 text-sm text-atrasado-texto" role="alert">{erro}</p>}
          </div>
          {clienteId && !cliente && !erro && <p className="text-sm text-ink-muted">Carregando o cliente…</p>}
          {cliente && (
            <UnidadesManager key={cliente.id} clienteId={cliente.id} unidadesIniciais={cliente.unidades} enderecoCliente={cliente as never} contatos={cliente.contatosCliente}
              razaoSocialCliente={cliente.nome} unico="novo" aoSalvarUnico={(u) => abrirFichaCriada(`/localizacoes/${u.id}`)} />
          )}
        </div>
      </ProtegerSaida>
    </div>
  );
}
