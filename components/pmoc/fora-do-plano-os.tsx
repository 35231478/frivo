"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { FileBadge, Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { toast } from "@/components/ui/avisos";
import { Dica } from "@/components/ui/dica";
import { usePermissoes } from "@/components/providers/permissoes-provider";
import { useModulos } from "@/components/providers/modulos-provider";
import type { EquipamentoForaDoPlano } from "@/lib/pmoc-fora-do-plano-server";

export const TITULO_FORA_DO_PLANO = "Este equipamento não está no plano de manutenção — incluir?";

/**
 * Item 4 (PMOC 12/2026): a OS num equipamento do cliente que não está no plano vigente do local. O aviso aparece para
 * quem vê PMOC (com o módulo); a ação "Incluir no plano" pede PMOC › Editar. Incluir usa a rota de sempre (a regra de
 * um plano vigente por equipamento recusa com o nome do outro plano) e, com o equipamento no plano, a ocorrência desta
 * OS entra no PMOC na hora.
 */
export function ForaDoPlanoOs({ osId, itens: iniciais }: { osId: string; itens: EquipamentoForaDoPlano[] }) {
  const router = useRouter();
  const { pode } = usePermissoes();
  const { tem } = useModulos();
  const [itens, setItens] = useState(iniciais);
  const [incluindo, setIncluindo] = useState<string | null>(null);
  const [erros, setErros] = useState<Record<string, string>>({});
  if (!itens.length || !tem("pmoc") || !pode("pmoc", "visualizar")) return null;
  const podeIncluir = pode("pmoc", "editar");

  async function incluir(i: EquipamentoForaDoPlano) {
    setIncluindo(i.equipamentoId); setErros((e) => ({ ...e, [i.equipamentoId]: "" }));
    try {
      const res = await fetch(`/api/pmocs/${i.plano.id}/equipamentos`, {
        method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ equipamentoIds: [i.equipamentoId], osId }),
      });
      const d = await res.json().catch(() => ({}));
      if (!res.ok) { setErros((e) => ({ ...e, [i.equipamentoId]: d.erro ?? "Não foi possível incluir no plano. Tente de novo." })); return; }
      setItens((l) => l.filter((x) => x.equipamentoId !== i.equipamentoId));
      toast(`${i.equipamento} incluído no ${i.plano.nome}.`);
      router.refresh();
    } catch { setErros((e) => ({ ...e, [i.equipamentoId]: "Sem conexão. Tente de novo." })); } finally { setIncluindo(null); }
  }

  return (
    <section role="status" data-fora-do-plano={itens.length} className="rounded-xl border border-atencao/30 bg-atencao-claro/50 px-4 py-3 text-sm text-atencao-texto space-y-2">
      <p className="font-semibold flex items-center gap-2">
        <FileBadge className="w-4 h-4 shrink-0" aria-hidden="true" /> {TITULO_FORA_DO_PLANO}
        <Dica rotulo="Plano de manutenção" texto="O local tem plano de manutenção vigente, mas este equipamento não está nele. Incluído, ele entra no cronograma do plano e o que esta OS registrar vai para as ocorrências do PMOC." />
      </p>
      <ul className="space-y-2">
        {itens.map((i) => (
          <li key={i.equipamentoId} className="flex flex-wrap items-center justify-between gap-2" data-fora-do-plano-equipamento={i.equipamentoId}>
            <span className="min-w-0">
              <span className="font-medium">{i.equipamento}</span>
              <span className="text-xs"> · plano vigente do local: <Link href={`/pmoc/${i.plano.id}?aba=equipamentos`} className="underline hover:no-underline">{i.plano.nome}</Link></span>
              {erros[i.equipamentoId] && <span className="block text-xs text-atrasado mt-0.5" role="alert" data-erro-incluir>{erros[i.equipamentoId]}</span>}
            </span>
            {podeIncluir && (
              <Button type="button" size="sm" variant="secondary" loading={incluindo === i.equipamentoId} disabled={!!incluindo && incluindo !== i.equipamentoId}
                onClick={() => void incluir(i)} data-incluir-no-plano={i.plano.id}>
                <Plus className="w-3.5 h-3.5" aria-hidden="true" /> Incluir no plano
              </Button>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}
