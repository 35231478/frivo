import Link from "next/link";
import { MessageCircle } from "lucide-react";

/**
 * QA-08: /atendimento com o módulo "Atendimento pelo WhatsApp" desligado. Antes, a tela inteira aparecia e cada filtro
 * dava 403 na API (que já barra o módulo desligado). Agora a página diz que o módulo está desligado e, para quem abre
 * Configurações › Módulos, leva até lá; para quem não abre, diz a quem pedir. Nada de filtros nem de lista.
 */
export function AtendimentoDesligado({ nomeModulo, hrefModulos }: { nomeModulo: string; hrefModulos: string | null }) {
  return (
    <div className="card p-6 sm:p-8 flex flex-col items-center text-center gap-3" data-atendimento-desligado>
      <MessageCircle className="w-8 h-8 text-ink-muted" aria-hidden />
      <p className="text-base font-semibold text-ink">Módulo desligado: {nomeModulo}</p>
      <p className="text-sm text-ink-muted max-w-md">
        Com o módulo ligado, as conversas do WhatsApp da empresa chegam aqui. As conversas já recebidas continuam guardadas.
      </p>
      {hrefModulos ? (
        <Link href={hrefModulos} className="btn-primary inline-flex items-center justify-center min-h-[44px] sm:min-h-0" data-atalho-modulos>
          Abrir Configurações › Módulos
        </Link>
      ) : (
        <p className="text-sm text-ink-muted" data-sem-atalho-modulos>Quem administra a empresa liga o módulo em Configurações › Módulos.</p>
      )}
    </div>
  );
}
