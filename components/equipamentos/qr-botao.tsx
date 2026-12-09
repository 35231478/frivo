"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { QrCode } from "lucide-react";
import { Modal } from "@/components/ui/modal";
import { EquipamentoQrSection, type PodeQr } from "@/components/forms/equipamento-qr-section";

/**
 * EQP-01: o QR do equipamento por um botão só na ficha. "QR Code" abre a mesma seção da aba QR da edição, com
 * imprimir a etiqueta, baixar, gerar, vincular e desvincular, cada um com a sua permissão. Antes eram quatro pontos
 * (Etiqueta QR, QR Code, o cartão da Ficha técnica e o "Gerar QR" de quem só cria). Quem chama confere o módulo.
 */
export function QrBotao({
  equipamentoId, qr, variante = "botao", ...pode
}: { equipamentoId: string; qr: { id: string; codigo: string } | null; variante?: "botao" | "link" } & PodeQr) {
  const router = useRouter();
  const [aberto, setAberto] = useState(false);
  return (
    <>
      <button type="button" onClick={() => setAberto(true)} data-qr-botao={variante}
        className={variante === "botao"
          ? "inline-flex items-center gap-1.5 text-sm text-ink border border-surface-border rounded-lg px-3 py-2 hover:border-primary-300 hover:text-primary-600"
          : "text-xs text-primary-600 hover:text-primary-700"}>
        {variante === "botao" && <QrCode className="w-4 h-4" aria-hidden />}{variante === "botao" ? "QR Code" : "Abrir"}
      </button>
      <Modal aberto={aberto} onFechar={() => setAberto(false)} titulo={qr ? `QR Code ${qr.codigo}` : "QR Code"}>
        <EquipamentoQrSection equipamentoId={equipamentoId} qrInicial={qr} semMoldura onMudou={() => router.refresh()} {...pode} />
      </Modal>
    </>
  );
}
