"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { PackageMinus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dica } from "@/components/ui/dica";
import { toast } from "@/components/ui/avisos";
import { usePermissoes } from "@/components/providers/permissoes-provider";
import type { EquipamentoDesinstalado } from "@/lib/equipamento/desinstalados";

/**
 * O equipamento que esta OS desinstalou e continua ativo (24/12). Um toque do escritório inativa pela rota de sempre: sai
 * das listas do local e das OS futuras do PMOC; o "Desfazer" reativa e recoloca nas futuras (o reativado à mão não se
 * oferece de novo). Nada acontece sozinho. Só
 * aparece para quem pode inativar equipamento.
 */
export function DesinstaladosOs({ itens: iniciais }: { itens: EquipamentoDesinstalado[] }) {
  const router = useRouter();
  const { pode } = usePermissoes();
  const [itens, setItens] = useState(iniciais);
  const [ocupado, setOcupado] = useState(false);
  const [erros, setErros] = useState<Record<string, string>>({});
  if (!itens.length || !pode("equipamentos", "excluir")) return null;

  async function desfazer(feitos: EquipamentoDesinstalado[]) {
    let falha: string | null = null;
    const voltaram: EquipamentoDesinstalado[] = [];
    for (const i of feitos) {
      try {
        const r = await fetch(`/api/equipamentos/${i.equipamentoId}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ativo: true }) });
        if (!r.ok) { falha = (await r.json().catch(() => ({}))).erro ?? "Não foi possível reativar o equipamento. Tente de novo."; continue; }
        voltaram.push(i);
        if (i.futuras && !(await fetch(`/api/equipamentos/${i.equipamentoId}/recolocar`, { method: "POST" })).ok) falha = `${i.equipamento} reativado, fora das OS futuras. Use Reagendar no plano.`;
      } catch { falha = "Sem conexão. Tente de novo."; }
    }
    if (falha) toast(falha, "erro");
    else toast(voltaram.length === 1 ? `${voltaram[0].equipamento} reativado.` : `${voltaram.length} equipamentos reativados.`);
    router.refresh();
  }

  async function inativar(lista: EquipamentoDesinstalado[]) {
    setOcupado(true); setErros({});
    const feitos: EquipamentoDesinstalado[] = [], pmoc: string[] = [];
    for (const i of lista) {
      let erro: string | null = null;
      try {
        const r = await fetch(`/api/equipamentos/${i.equipamentoId}`, { method: "DELETE" });
        const d = await r.json().catch(() => ({}));
        if (r.ok) { feitos.push(i); if (d.pmoc) pmoc.push(d.pmoc); } else erro = d.erro ?? "Não foi possível inativar o equipamento. Tente de novo.";
      } catch { erro = "Sem conexão. Tente de novo."; }
      if (erro) setErros((e) => ({ ...e, [i.equipamentoId]: erro! }));
    }
    setOcupado(false);
    if (!feitos.length) return;
    setItens((l) => l.filter((x) => !feitos.includes(x)));
    const um = feitos.length === 1;
    toast(`${um ? `${feitos[0].equipamento} inativado.` : `${feitos.length} equipamentos inativados.`}${um && pmoc[0] ? ` ${pmoc[0]}` : ""}`, "sucesso",
      pode("equipamentos", "editar") ? { rotulo: "Desfazer", onClick: () => void desfazer(feitos) } : undefined);
    router.refresh();
  }

  return (
    <section role="status" data-desinstalados={itens.length} className="rounded-xl border border-surface-border bg-surface-alt px-4 py-3 text-sm text-ink space-y-2">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="font-semibold flex items-center gap-2">
          <PackageMinus className="w-4 h-4 shrink-0 text-ink-muted" aria-hidden="true" />
          {itens.length === 1 ? "Equipamento desinstalado ainda ativo" : `${itens.length} equipamentos desinstalados ainda ativos`}
          <Dica rotulo="Equipamento desinstalado" texto="Inativado, sai das listas do local e das OS futuras do PMOC. O histórico e o QR Code ficam, e o equipamento pode ser reativado." />
        </h3>
        {itens.length > 1 && (
          <Button type="button" size="sm" variant="secondary" loading={ocupado} onClick={() => void inativar(itens)} data-inativar-todos>Inativar todos</Button>
        )}
      </div>
      <ul className="space-y-2">
        {itens.map((i) => (
          <li key={i.equipamentoId} className="flex items-center justify-between gap-3" data-desinstalado={i.equipamentoId}>
            <span className="min-w-0 flex-1 break-words">
              <span className="font-medium">{i.equipamento}</span>
              {i.futuras && <span className="block text-xs text-ink-muted" data-futuras>Está em {i.futuras}</span>}
              {erros[i.equipamentoId] && <span className="block text-xs text-atrasado mt-0.5" role="alert">{erros[i.equipamentoId]}</span>}
            </span>
            <Button type="button" size="sm" variant="secondary" className="shrink-0" disabled={ocupado} loading={ocupado && itens.length === 1} onClick={() => void inativar([i])} data-inativar-desinstalado>Inativar</Button>
          </li>
        ))}
      </ul>
    </section>
  );
}
