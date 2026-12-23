"use client";

/**
 * No lugar de um pedaço da tela que é baixado sob demanda e não veio (sem sinal, ou uma versão nova foi publicada com a
 * aba aberta). Sem isto o erro subia e trocava a página inteira pela tela de erro.
 */
export function FalhaAoCarregar() {
  return (
    <p role="alert" className="p-4 text-sm text-ink-muted" data-falha-ao-carregar>
      Não foi possível carregar. Verifique a conexão e{" "}
      <button type="button" className="text-acento hover:text-acento-hover underline underline-offset-2" onClick={() => window.location.reload()}>recarregue a página</button>.
    </p>
  );
}
