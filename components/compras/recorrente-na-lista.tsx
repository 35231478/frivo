"use client";

import { enviarConferindoRepetida } from "@/lib/ao-mesmo-tempo/enviar";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { Copy, Pause, Pencil, Play, Trash2, Zap } from "lucide-react";
import { Modal } from "@/components/ui/modal";
import { ItemMenu, MenuAcoes } from "@/components/ui/menu-acoes";
import { toast, confirmar } from "@/components/ui/avisos";
import { EditorRecorrencia } from "@/components/compras/editor-recorrencia";
import type { RecorrenciaTela } from "@/lib/compras/recorrencia-server";

export const MSG_EXCLUIR_RECORRENTE = "A repetição para. Os pedidos já gerados continuam na lista.";
const br = (d: string) => d.split("-").reverse().join("/");

/** As ações do pedido recorrente na lista de Compras: Editar, Clonar e Excluir, como nas compras, e gerar agora, pausar e retomar */
export function useRecorrente(hoje: string) {
  const router = useRouter();
  const [editando, setEditando] = useState<RecorrenciaTela | null>(null);
  const [clonando, setClonando] = useState<RecorrenciaTela | null>(null);
  const [ocupado, setOcupado] = useState<string | null>(null);

  async function agir(r: RecorrenciaTela, tipo: "pausar" | "retomar" | "gerar") {
    if (tipo === "gerar") {
      const qtd = `${r.itens.length} ${r.itens.length === 1 ? "item" : "itens"}`;
      const mensagem = `Cria um pedido com ${qtd}. A próxima data (${br(r.proximaEm)}) continua a mesma.`;
      if (!(await confirmar({ titulo: `Gerar um pedido de “${r.nome}” agora?`, mensagem, confirmarTexto: "Gerar pedido" }))) return;
    }
    setOcupado(r.id);
    try {
      const url = `/api/compras/recorrentes/${r.id}/${tipo}`;
      const resp = tipo === "gerar" ? await enviarConferindoRepetida(url, {}) : await fetch(url, { method: "POST" });
      const d = await resp.json().catch(() => ({}));
      if (!resp.ok) { toast(d.erro ?? "Não foi possível concluir. Tente de novo.", "erro"); return; }
      if (tipo === "gerar") { toast(`Pedido ${d.numero} criado.`); router.push(`/compras/pedidos/${d.id}`); return; }
      toast(tipo === "pausar" ? "Pedido recorrente pausado." : "Pedido recorrente retomado.");
      router.refresh();
    } catch { toast("Sem conexão. Tente de novo.", "erro"); } finally { setOcupado(null); }
  }

  async function excluir(r: RecorrenciaTela) {
    if (!(await confirmar({ titulo: `Excluir “${r.nome}”?`, mensagem: MSG_EXCLUIR_RECORRENTE, confirmarTexto: "Excluir", cancelarTexto: "Voltar", perigo: true }))) return;
    setOcupado(r.id);
    try {
      const resp = await fetch(`/api/compras/recorrentes/${r.id}`, { method: "DELETE" });
      if (!resp.ok) { toast((await resp.json().catch(() => ({}))).erro ?? "Não foi possível excluir. Tente de novo.", "erro"); return; }
      toast("Pedido recorrente excluído.");
      router.refresh();
    } catch { toast("Sem conexão. Tente de novo.", "erro"); } finally { setOcupado(null); }
  }

  const acoes = (r: RecorrenciaTela) => (
    <MenuAcoes rotulo={`Ações de ${r.nome}`} ocupado={ocupado === r.id} largura="min-w-56">
      {(fechar) => (
        <>
          <ItemMenu id="editar" icone={Pencil} onClick={() => { fechar(); setEditando(r); }}>Editar</ItemMenu>
          <ItemMenu id="clonar" icone={Copy} onClick={() => { fechar(); setClonando(r); }}>Clonar</ItemMenu>
          <ItemMenu id="gerar" icone={Zap} onClick={() => { fechar(); void agir(r, "gerar"); }}>Gerar pedido agora</ItemMenu>
          {r.ativo
            ? <ItemMenu id="pausar" icone={Pause} onClick={() => { fechar(); void agir(r, "pausar"); }}>Pausar</ItemMenu>
            : <ItemMenu id="retomar" icone={Play} onClick={() => { fechar(); void agir(r, "retomar"); }}>Retomar</ItemMenu>}
          <ItemMenu id="excluir" icone={Trash2} perigo dados={{ "data-excluir-recorrente": r.id }} onClick={() => { fechar(); void excluir(r); }}>Excluir</ItemMenu>
        </>
      )}
    </MenuAcoes>
  );
  const fechar = () => { setEditando(null); setClonando(null); };
  const janela = (
    <Modal aberto={!!(editando ?? clonando)} onFechar={fechar} titulo={clonando ? "Novo pedido recorrente" : "Editar pedido recorrente"} tamanho="xl">
      {(editando || clonando) && <EditorRecorrencia key={(editando ?? clonando)!.id} regra={editando ?? undefined} modelo={clonando ?? undefined} hoje={hoje} onCancelar={fechar}
        onSalvo={() => { toast(clonando ? "Pedido recorrente criado." : "Pedido recorrente salvo."); fechar(); router.refresh(); }} />}
    </Modal>
  );
  return { editar: setEditando, acoes, janela };
}
