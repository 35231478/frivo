"use client";

import { confirmar, toast } from "@/components/ui/avisos";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { Ban, Loader2, RotateCcw } from "lucide-react";
import { cn } from "@/lib/utils";
import { usePermissoes } from "@/components/providers/permissoes-provider";
import { ItemMenu } from "@/components/ui/menu-acoes";
import { Modal } from "@/components/ui/modal";
import { Button } from "@/components/ui/button";
import { plural } from "@/lib/texto/plural";

/**
 * Inativa (DELETE = soft-delete, exige "excluir") ou reativa (PATCH, exige "editar")
 * um equipamento. Inativar pede confirmação; reativar vai direto (D-18: se o equipamento voltaria a OS futuras de um
 * plano, pergunta antes, com "Recolocar nas OS futuras do plano (N)" já marcado). Sem a permissão correspondente, não
 * renderiza nada. O histórico de OS, formulários e o QR Code são preservados. Toda gravação avisa (toast);
 * recusada pelo servidor, a tela fica como está.
 */
export function EquipamentoAtivoBotao({
  id, nome, ativo, variante = "icone", fechar,
}: {
  id: string;
  nome: string;
  ativo: boolean;
  /** "item": Inativar no menu de opções (Reativar pode abrir uma janela e continua botão) */
  variante?: "icone" | "botao" | "item";
  /** Fecha o menu antes de perguntar (variante "item") */
  fechar?: () => void;
}) {
  const router = useRouter();
  const { pode } = usePermissoes();
  const [carregando, setCarregando] = useState(false);
  // D-18: a pergunta do Reativar (quantas OS futuras dos planos) e a caixa já marcada
  const [recolocar, setRecolocar] = useState<{ total: number; planos: { nome: string; n: number }[] } | null>(null);
  const [marcado, setMarcado] = useState(true);

  const permitido = ativo ? pode("equipamentos", "excluir") : pode("equipamentos", "editar");
  if (!permitido) return null;

  async function executar() {
    if (!ativo) {
      // D-18: antes de reativar, quantas OS futuras dos planos o receberiam de volta (nenhuma = reativa direto)
      setCarregando(true);
      const d = await fetch(`/api/equipamentos/${id}/recolocar`, { cache: "no-store" }).then((r) => (r.ok ? r.json() : null)).catch(() => null);
      setCarregando(false);
      if (d?.total > 0) { setMarcado(true); setRecolocar(d); return; }
      return gravar(false);
    }
    return gravar(false);
  }

  async function gravar(recolocarNasFuturas: boolean) {
    setRecolocar(null);
    // Reativar não destrói nada: vai direto. Inativar pede confirmação.
    // PMOC B-1: o impacto diz de quais OS futuras dos planos ele sai sozinho
    // Enquanto busca o impacto, o botão fica travado (o clique responde na hora, mesmo com a rede lenta)
    if (ativo) setCarregando(true);
    const avisos: string[] = ativo ? await fetch(`/api/equipamentos/${id}/impacto`, { cache: "no-store" }).then((r) => (r.ok ? r.json() : {})).then((d: { avisos?: string[] }) => d.avisos ?? []).catch(() => []) : [];
    setCarregando(false);
    if (ativo && !(await confirmar({
      titulo: `Inativar ${nome}?`,
      mensagem: ["Sai das listas de seleção. O histórico e o QR Code ficam, e o equipamento pode ser reativado.", ...avisos].join("\n\n"),
      perigo: true, confirmarTexto: "Inativar",
    }))) return;
    setCarregando(true);
    try {
      const res = ativo
        ? await fetch(`/api/equipamentos/${id}`, { method: "DELETE" })
        : await fetch(`/api/equipamentos/${id}`, {
            method: "PATCH",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ ativo: true }),
          });
      if (!res.ok) {
        const e = await res.json().catch(() => ({}));
        toast(e.erro ?? "Não foi possível alterar o equipamento. Tente de novo.", "erro");
        return;
      }
      const d = await res.json().catch(() => ({}));
      let extra = d.pmoc ? ` ${d.pmoc}` : "";
      if (recolocarNasFuturas) {
        // Reativado; a volta às OS futuras é um segundo passo: se falhar, o aviso diz e o equipamento fica ativo
        const r = await fetch(`/api/equipamentos/${id}/recolocar`, { method: "POST" }).then(async (x) => ({ ok: x.ok, d: await x.json().catch(() => ({})) })).catch(() => ({ ok: false, d: {} as { erro?: string } }));
        const motivo = String(r.d.erro ?? "sem conexão").replace(/\.$/, "");
        if (!r.ok) { toast(`Equipamento reativado. Não voltou para as OS futuras: ${motivo}. Use Reagendar no plano.`, "erro"); router.refresh(); return; }
        if (r.d.pmoc) extra = ` ${r.d.pmoc}`;
      }
      toast((ativo ? "Equipamento inativado." : "Equipamento reativado.") + extra);
      router.refresh();
    } catch {
      toast("Sem conexão. Tente de novo.", "erro");
    } finally {
      setCarregando(false);
    }
  }

  const Icone = carregando ? Loader2 : ativo ? Ban : RotateCcw;
  const rotulo = ativo ? "Inativar" : "Reativar";

  const pergunta = recolocar && (
    <Modal aberto onFechar={() => setRecolocar(null)} titulo={`Reativar ${nome}?`} tamanho="sm">
      <div className="space-y-4" data-reativar-equipamento>
        <p className="text-sm text-ink-muted">Volta para as listas de seleção.</p>
        <label className="flex items-start gap-2 text-sm text-ink bg-surface-alt rounded-lg px-3 py-2">
          <input type="checkbox" checked={marcado} onChange={(e) => setMarcado(e.target.checked)} className="mt-0.5 w-4 h-4 rounded border-surface-border text-primary-600" data-recolocar-futuras />
          <span>
            Recolocar nas OS futuras do plano ({recolocar.total})
            <span className="block text-xs text-ink-muted">{recolocar.planos.map((p) => `${plural(p.n, "OS futura", "OS futuras")} do ${p.nome}`).join("; ")}</span>
          </span>
        </label>
        <div className="flex gap-2 justify-end">
          <Button type="button" variant="secondary" onClick={() => setRecolocar(null)}>Cancelar</Button>
          <Button type="button" onClick={() => gravar(marcado)} data-confirmar-reativar>Reativar</Button>
        </div>
      </div>
    </Modal>
  );

  if (variante === "item") return <ItemMenu id="inativar" icone={Ban} dados={{ "data-alternar-equipamento": id }} onClick={() => { fechar?.(); void executar(); }}>Inativar</ItemMenu>;

  if (variante === "icone") {
    return (
      <>
      {pergunta}
      <button
        type="button"
        title={rotulo} aria-label={`${rotulo} ${nome}`} data-alternar-equipamento={id}
        disabled={carregando}
        onClick={executar}
        className={cn(
          "p-1.5 rounded hover:bg-surface-alt disabled:opacity-50",
          ativo ? "text-ink-muted hover:text-atrasado" : "text-ink-muted hover:text-ok-texto",
        )}
      >
        <Icone className={cn("w-4 h-4", carregando && "animate-spin")} />
      </button>
      </>
    );
  }

  return (
    <>
    {pergunta}
    <button
      type="button" data-alternar-equipamento={id}
      disabled={carregando}
      onClick={executar}
      className={cn(
        "inline-flex items-center gap-1.5 text-sm border rounded-lg px-3 py-2 disabled:opacity-50 transition-colors",
        ativo
          ? "text-atrasado border-atrasado/20 hover:bg-atrasado-claro"
          : "text-ok-texto border-ok/20 hover:bg-ok-claro",
      )}
    >
      <Icone className={cn("w-4 h-4", carregando && "animate-spin")} /> {rotulo}
    </button>
    </>
  );
}
