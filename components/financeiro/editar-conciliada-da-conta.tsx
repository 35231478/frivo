"use client";

import { useState } from "react";
import { createPortal } from "react-dom";
import { useRouter } from "next/navigation";
import { Modal } from "@/components/ui/modal";
import { DesfazerConciliacao } from "@/components/financeiro/conciliacao/desfazer-conciliacao";
import { EditarLancamentoConciliado } from "@/components/financeiro/editar-lancamento-conciliado";

/**
 * O Editar da conta conciliada com o extrato do banco, a partir do detalhe (Contas a receber, Contas a pagar, Competência
 * e Conciliação): a mesma tela do Extrato, com o aviso, a descrição e os anexos livres e o Desfazer a conciliação. Antes
 * abria o formulário inteiro e o servidor só recusava ao salvar.
 */
export function EditarConciliadaDaConta({ lado, conta, baixaId, onFechar, onAlterada, onExcluida }: {
  lado: "receber" | "pagar";
  conta: { id: string; numero: string; descricao: string };
  /** O recebimento ou o pagamento conciliado */
  baixaId: string;
  onFechar: () => void;
  onAlterada: () => void;
  /** "Desfazer e excluir": a conta saiu, o detalhe fecha */
  onExcluida: () => void;
}) {
  const router = useRouter();
  const [desfazendo, setDesfazendo] = useState(false);
  const linhaId = `${lado === "receber" ? "r" : "p"}-${baixaId}`;
  return (
    <>
      <EditarLancamentoConciliado l={{ lista: lado, ...conta, linhaId }} onFechar={onFechar} onSalvo={onAlterada} onDetalhes={onFechar}
        onDesfazer={() => setDesfazendo(true)} onClonar={() => router.push(`/financeiro/contas-${lado}/nova?clonar=${encodeURIComponent(conta.id)}`)} />
      {desfazendo && createPortal(
        <Modal aberto onFechar={() => setDesfazendo(false)} titulo="Desfazer conciliação" tamanho="grande">
          <DesfazerConciliacao movimento={linhaId} onFechar={(feito, modo) => {
            setDesfazendo(false);
            if (!feito) return;
            if (modo === "EXCLUIR") { onExcluida(); return; }
            onFechar(); onAlterada();
          }} />
        </Modal>,
        document.body)}
    </>
  );
}
