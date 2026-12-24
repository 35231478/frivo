import { Link2Off } from "lucide-react";

/**
 * O link público (relatório, orçamento, medição, pedido de compra) que não existe mais ou foi trocado por um novo.
 * Sem marca nenhuma: quem abre é o cliente da empresa, e o 404 geral do site levava à página comercial do produto.
 * `aguardeMin`: muitos links recusados seguidos deste aparelho (lib/acesso/limite); mostra em quanto tempo tentar.
 */
export function LinkIndisponivel({ aguardeMin }: { aguardeMin?: number } = {}) {
  return (
    <main className="min-h-screen flex flex-col items-center justify-center p-6 text-center" data-link-indisponivel>
      <Link2Off className="w-12 h-12 text-ink-subtle mb-4" aria-hidden />
      <h1 className="text-xl font-bold text-ink">{aguardeMin ? "Muitas tentativas" : "Link indisponível"}</h1>
      <p className="text-sm text-ink-muted mt-2 max-w-sm">
        {aguardeMin ? `Tente de novo em ${aguardeMin} min.` : "Este link não existe mais ou foi substituído por um novo. Peça um novo link à empresa que o enviou."}
      </p>
    </main>
  );
}
