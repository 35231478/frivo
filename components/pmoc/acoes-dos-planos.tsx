"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Ban, RefreshCw } from "lucide-react";
import { JanelaLotePmoc } from "@/components/pmoc/pmoc-lote";
import { usePermissoes } from "@/components/providers/permissoes-provider";
import { confirmar, toast } from "@/components/ui/avisos";
import { Button } from "@/components/ui/button";
import { useSalvarUmaVez } from "@/components/ui/use-salvar-uma-vez";
import { plural } from "@/lib/texto/plural";

/**
 * Contrato renovado, na aba "Planos de manutenção": renova de uma vez os planos que terminam antes dele, na mesma janela
 * da lista de PMOC (um rascunho por plano; o "Publicar" da aba publica todos). Pede PMOC › Criar, como o Renovar do plano.
 */
export function RenovarPlanos({ ids }: { ids: string[] }) {
  const { pode } = usePermissoes();
  const [aberta, setAberta] = useState(false);
  if (!pode("pmoc", "criar")) return null;
  return (
    <>
      <Button type="button" size="sm" variant="secondary" onClick={() => setAberta(true)} data-renovar-planos={ids.length}>
        <RefreshCw className="h-3.5 w-3.5" aria-hidden /> {ids.length === 1 ? "Renovar o plano" : `Renovar os ${ids.length} planos`}
      </Button>
      {aberta && <JanelaLotePmoc acao="renovar" ids={ids} onFechar={() => setAberta(false)} />}
    </>
  );
}

/**
 * Local que saiu do contrato: inativa o plano dele e cancela as OS que ainda não começaram, numa confirmação só. São as
 * mesmas duas rotas do "Inativar" do plano (as iniciadas e as concluídas ficam). Pede PMOC › Excluir; sem a permissão de
 * cancelar OS, o plano para de gerar e a mensagem diz quantas ficaram na agenda.
 */
export function PararPlanos({ planos }: { planos: { id: string; nome: string }[] }) {
  const router = useRouter();
  const { pode } = usePermissoes();
  const { salvando, comecar, terminar } = useSalvarUmaVez();
  const [erro, setErro] = useState("");
  if (!pode("pmoc", "excluir")) return null;
  const n = planos.length;

  async function parar() {
    if (!comecar()) return;
    setErro("");
    try {
      const futuras = await Promise.all(planos.map(async (p) => {
        const r = await fetch(`/api/pmocs/${p.id}/futuras`, { cache: "no-store" });
        if (!r.ok) throw new Error();
        return (await r.json()) as { ordens: unknown[]; podeCancelar: boolean };
      }));
      const ordens = futuras.reduce((s, f) => s + f.ordens.length, 0), cancela = futuras.every((f) => f.podeCancelar);
      const osTexto = !ordens ? "Nenhuma OS futura." : cancela
        ? `${plural(ordens, "OS que ainda não começou sai", "OS que ainda não começaram saem")} da agenda.`
        : `${plural(ordens, "OS fica", "OS ficam")} na agenda: cancelar pede Ordens de serviço › Excluir.`;
      if (!(await confirmar({
        titulo: n === 1 ? "Inativar o plano?" : `Inativar os ${n} planos?`,
        mensagem: `${planos.map((p) => p.nome).join("\n")}\n\n${osTexto} O que já foi feito continua registrado.`,
        confirmarTexto: "Inativar", perigo: true,
      }))) return;
      let feitos = 0, canceladas = 0;
      for (const p of planos) {
        const r = await fetch(`/api/pmocs/${p.id}`, { method: "DELETE" });
        if (!r.ok) { setErro((await r.json().catch(() => ({}))).erro ?? `Não foi possível inativar ${p.nome}. Tente de novo.`); break; }
        feitos++;
        if (!cancela) continue;
        const c = await fetch(`/api/pmocs/${p.id}/futuras`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ motivo: "Local saiu do contrato." }) });
        const d = await c.json().catch(() => ({}));
        if (!c.ok) { setErro(d.erro ?? `As OS de ${p.nome} continuam na agenda. Cancele no plano.`); break; }
        canceladas += d.canceladas?.length ?? 0;
      }
      if (feitos) { toast(`${plural(feitos, "plano inativado", "planos inativados")}, ${plural(canceladas, "OS cancelada", "OS canceladas")}.`); router.refresh(); }
    } catch { setErro("Sem conexão. Tente de novo."); } finally { terminar(); }
  }

  return (
    <>
      <Button type="button" size="sm" variant="secondary" loading={salvando} onClick={() => void parar()} data-parar-planos={n}>
        <Ban className="h-3.5 w-3.5" aria-hidden /> {n === 1 ? "Inativar o plano" : `Inativar os ${n} planos`}
      </Button>
      {erro && <p role="alert" className="w-full text-xs text-atrasado-texto" data-erro-parar-planos>{erro}</p>}
    </>
  );
}
