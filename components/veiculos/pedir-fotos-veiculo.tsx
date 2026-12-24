"use client";

/**
 * FOTOS DO VEÍCULO PELO APP — o botão do escritório na tela do veículo: "Pedir fotos ao responsável". O pedido vai
 * para o app do responsável do veículo (último passo do checklist do veículo ou cartão no Meu dia); as fotos voltam
 * para o cadastro (só os ângulos enviados).
 *
 * Anotação do Edione (17/12): fica junto do CRLV, na aba Identificação do veículo (components/forms/veiculo-form.tsx),
 * logo abaixo de "Atualizar pelo documento (CRLV)"; antes ficava numa faixa solta acima das abas.
 *
 * Componente ISOLADO (lê e grava pela rota própria, /api/veiculos/:id/pedido-fotos): a tela do veículo só o importa.
 * - Sem responsável (ou veículo inativo): o botão apagado, com o motivo no ⓘ.
 * - Com pedido aberto: "Fotos pedidas a <nome> em <data>" e "Cancelar pedido".
 * - Pedir e cancelar: a permissão que já edita o veículo (Veículos › Gerenciar); sem ela, só a linha do pedido.
 */
import { useCallback, useEffect, useState } from "react";
import { Camera } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { Dica } from "@/components/ui/dica";
import { confirmar, toast } from "@/components/ui/avisos";
import { usePermissoes } from "@/components/providers/permissoes-provider";
import { TEXTO_BOTAO_PEDIR, textoAngulos, textoPedidoAberto, textoPedidoAtendido, angulosDoPedido } from "@/lib/veiculos/pedido-fotos";
import type { SituacaoPedidoVeiculo } from "@/lib/veiculos/pedido-fotos-server";

export function PedirFotosVeiculo({ veiculoId, className = "mb-4" }: { veiculoId: string; className?: string }) {
  const { pode } = usePermissoes();
  const podeGerenciar = pode("veiculos", "gerenciar");
  const [s, setS] = useState<SituacaoPedidoVeiculo | null>(null);
  const [gravando, setGravando] = useState(false);
  const url = `/api/veiculos/${veiculoId}/pedido-fotos`;

  const carregar = useCallback(async () => {
    try {
      const r = await fetch(url, { cache: "no-store" });
      if (r.ok) setS(await r.json());
    } catch { /* sem a linha: a tela do veículo segue */ }
  }, [url]);
  useEffect(() => { void carregar(); }, [carregar]);

  async function enviar(metodo: "POST" | "DELETE") {
    setGravando(true);
    try {
      const r = await fetch(url, { method: metodo, headers: { "Content-Type": "application/json" }, ...(metodo === "POST" && { body: "{}" }) });
      const d = await r.json().catch(() => null);
      if (!r.ok) { toast(d?.erro ?? metodo === "POST" ? "Não foi possível pedir as fotos. Tente de novo." : "Não foi possível cancelar o pedido. Tente de novo.", "erro"); return; }
      toast(metodo === "POST" ? "Pedido enviado ao app do responsável." : "Pedido de fotos cancelado.");
    } catch { toast("Sem conexão. Tente de novo.", "erro"); } finally {
      setGravando(false);
      await carregar();
    }
  }

  async function cancelar() {
    if (!(await confirmar({ mensagem: "Cancelar o pedido de fotos? Ele some do app do responsável." }))) return;
    await enviar("DELETE");
  }

  if (!s) return null;
  const aberto = s.aberto;
  if (!aberto && !podeGerenciar) return null;
  return (
    <div className={cn("flex flex-wrap items-center gap-x-3 gap-y-2 rounded-card border border-surface-border bg-white px-4 py-3 text-sm", className)} data-pedir-fotos-veiculo>
      {aberto ? (
        <>
          <span className="inline-flex items-center gap-2 text-ink" data-pedido-fotos-aberto>
            <Camera className="w-4 h-4 shrink-0 text-ink-muted" aria-hidden />
            {textoPedidoAberto(aberto.tecnico.nome, aberto.pedidoEm)}
            <Dica rotulo="Fotos pedidas" texto={`${textoAngulos(angulosDoPedido(aberto.angulos))}. Aparecem no app do responsável e voltam para as fotos do veículo.`} />
          </span>
          {podeGerenciar && <Button type="button" variant="ghost" size="sm" loading={gravando} onClick={cancelar} data-cancelar-pedido-fotos>Cancelar pedido</Button>}
        </>
      ) : (
        <>
          <span className="inline-flex items-center gap-1">
            <Button type="button" variant="secondary" size="sm" loading={gravando} disabled={!!s.motivoSemPedir} onClick={() => enviar("POST")} data-pedir-fotos>
              <Camera className="w-4 h-4" aria-hidden /> {TEXTO_BOTAO_PEDIR}
            </Button>
            {s.motivoSemPedir && <Dica rotulo={TEXTO_BOTAO_PEDIR} texto={s.motivoSemPedir} />}
          </span>
          {s.ultimoAtendido
            ? <span className="text-ink-muted" data-pedido-fotos-atendido>{textoPedidoAtendido(s.ultimoAtendido.tecnicoNome, s.ultimoAtendido.atendidoEm)}</span>
            : !s.motivoSemPedir && <span className="text-ink-muted" data-pedido-fotos-explica>O pedido vai para o app do responsável, e as fotos voltam para este cadastro.</span>}
        </>
      )}
    </div>
  );
}
