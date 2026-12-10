"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { QrCode } from "lucide-react";
import { Modal } from "@/components/ui/modal";
import { EquipamentoQrSection, type PodeQr } from "@/components/forms/equipamento-qr-section";

/**
 * EQP-01: o QR do equipamento por um botão só, no cabeçalho da ficha. "QR Code" abre imprimir a etiqueta, baixar,
 * gerar, vincular e desvincular, cada um com a sua permissão. Antes eram quatro pontos (Etiqueta QR, a aba QR Code
 * da edição, o cartão da Ficha técnica e o "Gerar QR" de quem só cria); a aba e o cartão saíram em 09/12 (proposta
 * 5.3). Quem chama confere o módulo.
 */
export function QrBotao({
  equipamentoId, qr, abertoInicial = false, ...pode
}: {
  equipamentoId: string; qr: { id: string; codigo: string } | null;
  /** Abre já aberto (a ficha com ?qr=1: lista de equipamentos, cadastro por foto e os links antigos da aba QR) */
  abertoInicial?: boolean;
} & PodeQr) {
  const router = useRouter();
  const [aberto, setAberto] = useState(abertoInicial);
  return (
    <>
      <button type="button" onClick={() => setAberto(true)} data-qr-botao
        className="inline-flex items-center gap-1.5 text-sm text-ink border border-surface-border rounded-lg px-3 py-2 hover:border-primary-300 hover:text-primary-600">
        <QrCode className="w-4 h-4" aria-hidden />QR Code
      </button>
      <Modal aberto={aberto} onFechar={() => setAberto(false)} titulo={qr ? `QR Code ${qr.codigo}` : "QR Code"}>
        <EquipamentoQrSection equipamentoId={equipamentoId} qrInicial={qr} semMoldura onMudou={() => router.refresh()} {...pode} />
      </Modal>
    </>
  );
}
