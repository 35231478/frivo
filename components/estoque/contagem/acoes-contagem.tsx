"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { UserRoundCog, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Modal } from "@/components/ui/modal";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { FormField } from "@/components/ui/form-field";
import { confirmar, toast } from "@/components/ui/avisos";

const MSG_EXCLUIR = "Nenhum produto foi contado. O inventário sai da lista e o número não volta.";

/**
 * Anotações 01/12 (F): CANCELAR O INVENTÁRIO, com o motivo: o mesmo botão e o mesmo pedido na lista, na tela de contar e
 * na conferência (Estoque › Aprovar contagem; o servidor confere). Os itens já aprovados continuam no razão.
 * `depois`: para onde ir ao cancelar (vazio = recarregar a tela).
 */
export function CancelarContagem({ compacto, ...janela }: { id: string; numero: string; depois?: string; compacto?: boolean }) {
  const [aberto, setAberto] = useState(false);
  return (
    <>
      <Button type="button" variant="secondary" size={compacto ? "sm" : undefined} onClick={() => setAberto(true)} data-cancelar={janela.id}>
        <X className="w-4 h-4" /> Cancelar inventário
      </Button>
      {aberto && <JanelaCancelar {...janela} onFechar={() => setAberto(false)} />}
    </>
  );
}

/** A janela do motivo, aberta também pelo menu Ações da lista */
export function JanelaCancelar({ id, numero, depois, onFechar }: { id: string; numero: string; depois?: string; onFechar: () => void }) {
  const router = useRouter();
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
      if (!res.ok) { setErro(j.erro ?? "Não foi possível cancelar. Tente de novo."); return; }
      toast("Inventário cancelado.");
      onFechar();
      if (depois) router.push(depois); else router.refresh();
    } catch { setErro("Sem conexão. Tente de novo."); } finally { setEnviando(false); }
  }

  return (
      <Modal aberto onFechar={onFechar} titulo={`Cancelar o inventário ${numero}?`} tamanho="sm">
        <form onSubmit={cancelar} className="space-y-3" noValidate data-form-cancelar-contagem>
          {/* VO-20: o motivo é obrigatório; com rótulo e asterisco, como o "Quem vai contar" ao lado */}
          <FormField label="Motivo" required name="motivoCancelamento">
            <Input value={motivo} onChange={(e) => { setMotivo(e.target.value); setErro(""); }} maxLength={500} error={!!erro} name="motivoCancelamento" data-motivo-cancelamento />
          </FormField>
          {erro && <p role="alert" className="text-sm text-atrasado">{erro}</p>}
          <div className="flex justify-end gap-2">
            <Button type="button" variant="secondary" onClick={onFechar}>Voltar</Button>
            <Button type="submit" loading={enviando} variant="danger" data-confirmar-cancelamento>Cancelar inventário</Button>
          </div>
        </form>
      </Modal>
  );
}

/** Anotações 01/12 (F): EXCLUIR só o inventário sem nenhum produto contado (o que tem contagem se cancela, com o motivo). */
export function useExcluirInventario({ id, numero }: { id: string; numero: string }) {
  const router = useRouter();
  const [enviando, setEnviando] = useState(false);
  async function excluir() {
    if (!(await confirmar({ titulo: `Excluir o inventário ${numero}?`, mensagem: MSG_EXCLUIR, confirmarTexto: "Excluir", perigo: true }))) return;
    setEnviando(true);
    try {
      const res = await fetch(`/api/estoque/contagens/${id}`, { method: "DELETE" });
      const j = await res.json().catch(() => ({}));
      if (!res.ok) { toast(j.erro ?? "Não foi possível excluir. Tente de novo.", "erro"); return; }
      toast("Inventário excluído.");
      router.refresh();
    } catch { toast("Sem conexão. Tente de novo.", "erro"); } finally { setEnviando(false); }
  }
  return { excluir, enviando };
}

interface Trocar { id: string; numero: string; responsavelId: string; pessoas: { id: string; nome: string }[] }

/**
 * ES-09 (varredura 16/12): "Trocar quem conta" enquanto a contagem está aberta (Estoque › Aprovar contagem). O que já
 * foi contado fica; quem entra continua de onde parou. `pessoas`: quem tem Estoque › Contar.
 */
export function TrocarQuemConta({ compacto, ...janela }: Trocar & { compacto?: boolean }) {
  const [aberto, setAberto] = useState(false);
  return (
    <>
      <Button type="button" variant="secondary" size={compacto ? "sm" : undefined} onClick={() => setAberto(true)} data-trocar-quem-conta={janela.id}>
        <UserRoundCog className="w-4 h-4" /> Trocar quem conta
      </Button>
      {aberto && <JanelaTrocarQuemConta {...janela} onFechar={() => setAberto(false)} />}
    </>
  );
}

/** A janela de trocar quem conta, aberta também pelo menu Ações da lista */
export function JanelaTrocarQuemConta({ id, numero, responsavelId, pessoas, onFechar }: Trocar & { onFechar: () => void }) {
  const router = useRouter();
  const [escolhido, setEscolhido] = useState(responsavelId);
  const [erro, setErro] = useState("");
  const [enviando, setEnviando] = useState(false);

  async function trocar(e: React.FormEvent) {
    e.preventDefault();
    if (!escolhido) { setErro("Escolha quem vai contar."); return; }
    if (escolhido === responsavelId) { onFechar(); return; }
    setEnviando(true);
    try {
      const res = await fetch(`/api/estoque/contagens/${id}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ responsavelId: escolhido }) });
      const j = await res.json().catch(() => ({}));
      if (!res.ok) { setErro(j.campos?.responsavelId ?? j.erro ?? "Não foi possível trocar. Tente de novo."); return; }
      toast(`Agora quem conta é ${j.responsavel}.`);
      onFechar();
      router.refresh();
    } catch { setErro("Sem conexão. Tente de novo."); } finally { setEnviando(false); }
  }

  return (
      <Modal aberto onFechar={onFechar} titulo={`Trocar quem conta o ${numero}`} tamanho="sm">
        <form onSubmit={trocar} className="space-y-3" noValidate data-form-trocar-quem-conta>
          <FormField label="Quem vai contar" required error={erro || undefined} name="responsavelId" hint="O que já foi contado fica.">
            <Select value={escolhido} onChange={(e) => { setEscolhido(e.target.value); setErro(""); }} placeholder="Escolha" error={!!erro} name="responsavelId">
              {pessoas.map((p) => <option key={p.id} value={p.id}>{p.nome}</option>)}
            </Select>
          </FormField>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="secondary" onClick={onFechar}>Voltar</Button>
            <Button type="submit" loading={enviando} data-confirmar-troca>Trocar</Button>
          </div>
        </form>
      </Modal>
  );
}
