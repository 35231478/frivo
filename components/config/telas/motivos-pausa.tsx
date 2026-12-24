"use client";

import { useEffect, useState } from "react";
import { Plus } from "lucide-react";
import { CadastroPadrao } from "@/components/cadastros/cadastro-padrao";
import { usePermissoes } from "@/components/providers/permissoes-provider";
import { toast } from "@/components/ui/avisos";
import { Button } from "@/components/ui/button";
import { MOTIVO_OFICINA, ordemDoMotivoOficina } from "@/lib/pausas/regras";

/** D1 — Motivos de pausa da atividade no app do técnico (cadastro padronizado: lib/cadastros/registro.ts). */
export function TelaMotivosPausa() {
  const { pode } = usePermissoes();
  return (
    <div data-tela-cadastro-lista>
      <CadastroPadrao
        entidade="motivos-pausa" titulo="Motivos de pausa"
        aviso={pode("configuracoes", "gerenciar") ? (recarregar) => <SugestaoOficina onAdicionado={recarregar} /> : undefined}
        ajuda="O que o técnico escolhe ao pausar uma atividade no app. Impedimento avisa o escritório e permite encerrar a visita como “Não concluída — precisa voltar”. Intervalo (almoço) só para o relógio, sem contar como execução."
      />
    </div>
  );
}

const ROTA = "/api/cadastros/motivos-pausa";

/**
 * 24/12 (decisão do Edione): a empresa nova já nasce com "Retirado para a oficina"; na que já usa os motivos, o cadastro
 * é dela e nada entra sozinho. Aqui, um toque acrescenta. Some quando há um motivo de oficina, ativo ou inativo.
 */
function SugestaoOficina({ onAdicionado }: { onAdicionado: () => void }) {
  const [ordem, setOrdem] = useState<number | null>(null);
  const [enviando, setEnviando] = useState(false);
  useEffect(() => {
    let vivo = true;
    void (async () => {
      try {
        const r = await fetch(`${ROTA}?ativo=todos&por=100`);
        const itens = r.ok ? (await r.json())?.itens : null;
        if (vivo && Array.isArray(itens) && itens.length) setOrdem(ordemDoMotivoOficina(itens.map((m) => ({ nome: String(m.nome), pedeTexto: !!m.pedeTexto, ordem: Number(m.ordem) || 0 }))));
      } catch { /* sem a lista, sem sugestão */ }
    })();
    return () => { vivo = false; };
  }, []);
  async function adicionar() {
    setEnviando(true);
    try {
      const { nome, tipo, pedeTexto } = MOTIVO_OFICINA;
      const r = await fetch(ROTA, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ nome, tipo, pedeTexto: String(pedeTexto), ordem: String(ordem) }) });
      const d = await r.json().catch(() => null);
      if (!r.ok) { toast(d?.erro ?? "Motivo não adicionado. Tente de novo.", "erro"); return; }
      setOrdem(null);
      toast(`Motivo “${nome}” adicionado.`);
      onAdicionado();
    } catch { toast("Sem conexão. Tente de novo.", "erro"); } finally { setEnviando(false); }
  }
  if (ordem === null) return null;
  return (
    <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-surface-border bg-surface-alt/50 px-3 py-2 text-sm" data-sugestao-oficina>
      <span className="text-ink">Sugestão: {MOTIVO_OFICINA.nome}</span>
      <Button type="button" variant="secondary" size="sm" onClick={() => void adicionar()} loading={enviando} disabled={enviando} data-adicionar-oficina><Plus className="w-4 h-4" aria-hidden /> Adicionar</Button>
    </div>
  );
}
