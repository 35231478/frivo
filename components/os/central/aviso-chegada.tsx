"use client";

import { useState } from "react";
import Link from "next/link";
import { BellOff, Check } from "lucide-react";
import { Button } from "@/components/ui/button";
import { toast } from "@/components/ui/avisos";
import { formatarDataHora } from "@/lib/utils";
import { hrefSecaoConfig, itemConfig, podeVerItemConfig } from "@/lib/navegacao/configuracoes";
import { usePermissoes } from "@/components/providers/permissoes-provider";
import { CAUSA_AVISO, causasDistintas, TITULO_AVISO_CHEGADA, type AvisoChegadaNaoSaiu } from "@/lib/os/aviso-chegada";

/**
 * Pedido da sessão App: o "Cheguei" registrou a chegada, mas o cliente não foi avisado por algo que o escritório
 * resolve (lib/os/aviso-chegada). Fica no topo do Resumo da OS, com o motivo, onde resolver e "Ciente" (Ordens ›
 * Editar), que tira o aviso da OS e das Pendências. O histórico da OS continua com o registro de cada toque.
 */
export function AvisoChegadaOs({ osId, clienteId, avisos: iniciais }: { osId: string; clienteId: string; avisos: AvisoChegadaNaoSaiu[] }) {
  const { pode, permissoes, role } = usePermissoes();
  const podeMarcar = pode("ordens", "editar");
  const podeVerCliente = pode("clientes", "visualizar");
  const itemEmail = itemConfig("email");
  const podeConfigurar = !!itemEmail && podeVerItemConfig(itemEmail, permissoes, role);
  const [avisos, setAvisos] = useState(iniciais);
  const [salvando, setSalvando] = useState(false);
  if (!avisos.length) return null;

  async function ciente() {
    setSalvando(true);
    try {
      const res = await fetch(`/api/ordens/${osId}/aviso-chegada`, { method: "POST" });
      const d = await res.json().catch(() => ({}));
      if (!res.ok) { toast(d.erro ?? "Não foi possível marcar. Tente de novo.", "erro"); return; }
      setAvisos([]);
      toast("Aviso marcado como ciente.");
    } catch { toast("Sem conexão. Tente de novo.", "erro"); } finally { setSalvando(false); }
  }

  const ultimo = avisos[0];
  return (
    <section role="status" data-aviso-chegada={avisos.length} className="rounded-xl border border-atencao/30 bg-atencao-claro/50 px-4 py-3 text-sm text-atencao-texto">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-start gap-2 min-w-0">
          <BellOff className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
          <div className="min-w-0 space-y-1">
            <p className="font-semibold">{TITULO_AVISO_CHEGADA}</p>
            <p className="text-xs" data-aviso-chegada-quando>
              {avisos.length === 1
                ? `Chegada em "${ultimo.atividade}", ${formatarDataHora(ultimo.em)}.`
                : `${avisos.length} chegadas sem aviso; a última em "${ultimo.atividade}", ${formatarDataHora(ultimo.em)}.`}
            </p>
            <ul className="text-xs space-y-0.5">
              {causasDistintas(avisos).map((c) => {
                const causa = CAUSA_AVISO[c];
                const href = causa.onde === "cliente" ? (podeVerCliente ? `/clientes/${clienteId}?aba=comunicacao` : null) : (podeConfigurar ? hrefSecaoConfig("email") : null);
                return (
                  <li key={c} data-aviso-chegada-causa={c}>
                    {causa.texto}{href && <> <Link href={href} className="font-semibold text-primary-600 hover:underline">{causa.acao}</Link></>}
                  </li>
                );
              })}
            </ul>
          </div>
        </div>
        {podeMarcar && (
          <Button size="sm" variant="outline" onClick={ciente} loading={salvando} data-acao="aviso-chegada-ciente"><Check className="w-4 h-4" /> Ciente</Button>
        )}
      </div>
    </section>
  );
}
