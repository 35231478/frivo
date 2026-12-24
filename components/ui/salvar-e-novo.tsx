"use client";

/**
 * Ctrl+Shift+Enter: "Salvar e nova" sem abrir a seta do Salvar. O botão não aparece; fica dentro da tela ou da janela do
 * formulário, e a camada do topo o aciona (components/ui/padrao-janela.ts). Quem grava é a própria tela.
 */
export function SalvarENovo({ onSalvar, desabilitado }: { onSalvar: () => void; desabilitado?: boolean }) {
  return <button type="button" hidden tabIndex={-1} aria-hidden disabled={desabilitado} onClick={onSalvar} data-salvar-e-novo />;
}
