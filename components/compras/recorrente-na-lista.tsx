"use client";

import { enviarConferindoRepetida } from "@/lib/ao-mesmo-tempo/enviar";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { Copy, Pause, Pencil, Play, Trash2, Zap } from "lucide-react";
import { Modal } from "@/components/ui/modal";
import { ItemMenu, MenuAcoes, SeparadorMenu } from "@/components/ui/menu-acoes";
import { toast, confirmar } from "@/components/ui/avisos";
import { EditorRecorrencia } from "@/components/compras/editor-recorrencia";
import type { RecorrenciaTela } from "@/lib/compras/recorrencia-server";

const br = (d: string) => d.split("-").reverse().join("/");

/** As ações do pedido recorrente na lista de Compras: editar, clonar, gerar um pedido agora, pausar, retomar e excluir */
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
    const mensagem = r.pedidos ? "Nenhum pedido novo será gerado. Os pedidos já gerados ficam na lista." : "Nenhum pedido será gerado.";
    if (!(await confirmar({ titulo: `Excluir “${r.nome}”?`, mensagem, confirmarTexto: "Excluir", perigo: true }))) return;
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
          <SeparadorMenu />
          <ItemMenu id="excluir" icone={Trash2} perigo onClick={() => { fechar(); void excluir(r); }}>Excluir</ItemMenu>
        </>
      )}
    </MenuAcoes>
  );
  const aberta = editando ?? clonando;
  const fecharJanela = () => { setEditando(null); setClonando(null); };
  const janela = (
    <Modal aberto={!!aberta} onFechar={fecharJanela} titulo={clonando ? "Clonar pedido recorrente" : "Editar pedido recorrente"} tamanho="xl">
      {aberta && <EditorRecorrencia key={aberta.id} regra={aberta} copia={!!clonando} hoje={hoje} onCancelar={fecharJanela}
        onSalvo={() => { fecharJanela(); toast(clonando ? "Pedido recorrente criado." : "Pedido recorrente salvo."); router.refresh(); }} />}
    </Modal>
  );
  return { editar: setEditando, acoes, janela };
}
