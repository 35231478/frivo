import { confirmar, toast } from "@/components/ui/avisos";

/** CE-04 e CE-05: reabre a conta cancelada, a pagar ou a receber. Quando a origem não deixa, mostra o motivo do servidor */
export async function reabrirCancelada(url: string, numero: string, aoReabrir: () => void) {
  if (!(await confirmar({ titulo: `Reabrir a conta ${numero}?`, mensagem: "A conta volta às listas e aos totais, com o mesmo valor e vencimento.", confirmarTexto: "Reabrir", cancelarTexto: "Voltar" }))) return;
  try {
    const r = await fetch(url, { method: "POST" });
    const d = await r.json().catch(() => ({}));
    if (r.status === 409) { await confirmar({ titulo: "Não dá para reabrir", mensagem: d.erro ?? "A conta mudou.", confirmarTexto: "Fechar", soAviso: true }); return; }
    if (!r.ok) { toast(d.erro ?? "Não foi possível reabrir. Tente de novo.", "erro"); return; }
    toast(d.recebida ? `Conta ${numero} reaberta e recebida pelo boleto.` : `Conta ${numero} reaberta.`);
    aoReabrir();
  } catch { toast("Sem conexão. Tente de novo.", "erro"); }
}
