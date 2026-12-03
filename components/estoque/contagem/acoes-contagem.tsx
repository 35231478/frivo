"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Trash2, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Modal } from "@/components/ui/modal";
import { Input } from "@/components/ui/input";
import { confirmar, toast } from "@/components/ui/avisos";

const MSG_EXCLUIR = "Ninguém contou nada nela ainda. Ela some da lista (o número não volta).";

/**
 * Anotações 01/12 (F): CANCELAR A CONTAGEM, com o motivo — o mesmo botão e o mesmo pedido na lista, na tela de contar e
 * na conferência (Estoque › Aprovar contagem; o servidor confere). Os itens já aprovados continuam no razão.
 * `depois`: para onde ir ao cancelar (vazio = recarregar a tela).
 */
export function CancelarContagem({ id, numero, depois, compacto }: { id: string; numero: string; depois?: string; compacto?: boolean }) {
  const router = useRouter();
  const [aberto, setAberto] = useState(false);
  const [motivo, setMotivo] = useState("");
  const [erro, setErro] = useState("");
  const [enviando, setEnviando] = useState(false);

  async function cancelar(e: React.FormEvent) {
    e.preventDefault();
    if (motivo.trim().length < 3) { setErro("Informe o motivo."); return; }
    setEnviando(true);
    try {
      const res = await fetch(`/api/estoque/contagens/${id}/cancelar`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ motivo }) });
      const j = await res.json().catch(() => ({}));
      if (!res.ok) { setErro(j.erro ?? "Não foi possível cancelar."); return; }
      toast("Contagem cancelada.");
      setAberto(false);
      if (depois) router.push(depois); else router.refresh();
    } catch { setErro("Sem conexão. Tente de novo."); } finally { setEnviando(false); }
  }

  return (
    <>
      <Button type="button" variant="secondary" size={compacto ? "sm" : undefined} onClick={() => { setMotivo(""); setErro(""); setAberto(true); }} data-cancelar={id}>
        <X className="w-4 h-4" /> Cancelar contagem
      </Button>
      <Modal aberto={aberto} onFechar={() => setAberto(false)} titulo={`Cancelar a contagem ${numero}`} tamanho="sm">
        <form onSubmit={cancelar} className="space-y-3" noValidate data-form-cancelar-contagem>
          <Input value={motivo} onChange={(e) => { setMotivo(e.target.value); setErro(""); }} placeholder="Motivo" maxLength={500} aria-label="Motivo" error={!!erro} data-motivo-cancelamento />
          {erro && <p role="alert" className="text-sm text-atrasado">{erro}</p>}
          <div className="flex justify-end gap-2">
            <Button type="button" variant="secondary" onClick={() => setAberto(false)}>Voltar</Button>
            <Button type="submit" loading={enviando} variant="danger" data-confirmar-cancelamento>Cancelar contagem</Button>
          </div>
        </form>
      </Modal>
    </>
  );
}

/** Anotações 01/12 (F): EXCLUIR só a contagem sem nenhum item contado (a com contagem se cancela, com o motivo). */
export function ExcluirContagem({ id, numero }: { id: string; numero: string }) {
  const router = useRouter();
  const [enviando, setEnviando] = useState(false);
  async function excluir() {
    if (!(await confirmar({ titulo: `Excluir a contagem ${numero}?`, mensagem: MSG_EXCLUIR, confirmarTexto: "Excluir", perigo: true }))) return;
    setEnviando(true);
    try {
      const res = await fetch(`/api/estoque/contagens/${id}`, { method: "DELETE" });
      const j = await res.json().catch(() => ({}));
      if (!res.ok) { toast(j.erro ?? "Não foi possível excluir.", "erro"); return; }
      toast("Contagem excluída.");
      router.refresh();
    } catch { toast("Sem conexão. Tente de novo.", "erro"); } finally { setEnviando(false); }
  }
  return (
    <Button type="button" variant="ghost" size="sm" onClick={excluir} loading={enviando} data-excluir={id}>
      <Trash2 className="w-4 h-4" /> Excluir
    </Button>
  );
}
