import Link from "next/link";
import { ArrowLeft } from "lucide-react";

/**
 * Casca mínima para o técnico puro nas poucas telas do sistema que ele usa fora do app (checklist do
 * veículo, "sem permissão"): sem o menu do sistema, só a volta para "Meu dia".
 *
 * Varredura g1-51: o topo é o da barra interna do app (components/tecnico/barra-interna): barra fina de 48 px e a seta
 * de voltar sozinha à esquerda (o rótulo vai no aria-label). A BarraInterna em si é do lado do cliente (o voltar é um
 * onClick e ela mede a rolagem); aqui, componente do servidor no layout, o voltar é um link com o mesmo desenho.
 */
export function CascaTecnico({ children }: { children: React.ReactNode }) {
  return (
    <div className="min-h-screen bg-surface-page">
      <header className="sticky top-0 z-30 bg-white border-b border-surface-border safe-top">
        <div className="flex items-center gap-1 h-12 px-1 max-w-2xl mx-auto" data-barra-casca>
          <Link href="/tecnico" aria-label="Voltar para Meu dia" title="Meu dia" data-voltar-casca
            className="shrink-0 inline-flex items-center justify-center rounded-full text-primary-700 active:bg-surface-alt touch-target">
            <ArrowLeft className="w-6 h-6" aria-hidden />
          </Link>
        </div>
      </header>
      <main className="p-4 pb-24">{children}</main>
    </div>
  );
}
