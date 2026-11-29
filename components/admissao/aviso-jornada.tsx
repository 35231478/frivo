import { AlertTriangle, MailX } from "lucide-react";
import { Dica } from "@/components/ui/dica";
import { cn } from "@/lib/utils";
import { AVISO_JORNADA_VAZIA, DICA_JORNADA_VAZIA, DICA_SEM_EMAIL } from "@/lib/admissao/admissao";

/**
 * PJ4.2 (decisão 6): o contrato usa {{jornada}} e a ficha está sem jornada. Só avisa (o link e a assinatura seguem);
 * o porquê fica na dica. `curto`: na lista ("Sem jornada"); inteiro no painel da ficha.
 */
export function AvisoJornadaContrato({ curto = false, className }: { curto?: boolean; className?: string }) {
  return (
    <span className={cn("inline-flex items-center gap-1 text-xs text-atencao-texto", className)} data-aviso-jornada-contrato>
      <AlertTriangle className="w-3.5 h-3.5 shrink-0" aria-hidden />
      <span>{curto ? "Sem jornada" : AVISO_JORNADA_VAZIA}</span>
      <Dica rotulo="Jornada do contrato" texto={DICA_JORNADA_VAZIA} />
    </span>
  );
}

/**
 * Na lista do RH, junto ao nome (a coluna de progresso corta o texto): a jornada em branco no contrato (decisão 6) e o
 * "Não tenho e-mail" esperando a confirmação na ficha (decisão 9). Nada a avisar: nada aparece.
 */
export function AvisosDaAdmissao({ semJornada, semEmailAguardando, compacto = false }: { semJornada: boolean; semEmailAguardando: boolean; compacto?: boolean }) {
  if (!semJornada && !semEmailAguardando) return null;
  // Na tabela, só os ícones (o nome não pode sumir); o porquê fica na dica do próprio ícone
  if (compacto) {
    return (
      <span className="inline-flex items-center gap-1.5 shrink-0 text-atencao-texto">
        {semJornada && <span title={DICA_JORNADA_VAZIA} aria-label={AVISO_JORNADA_VAZIA} role="img" data-aviso-jornada-contrato><AlertTriangle className="w-3.5 h-3.5" aria-hidden /></span>}
        {semEmailAguardando && <span title={DICA_SEM_EMAIL} aria-label="Sem e-mail: confirmar na ficha" role="img" data-aviso-sem-email><MailX className="w-3.5 h-3.5" aria-hidden /></span>}
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-2 shrink-0">
      {semJornada && <AvisoJornadaContrato curto />}
      {semEmailAguardando && (
        <span className="inline-flex items-center gap-1 text-xs text-atencao-texto" data-aviso-sem-email>
          <MailX className="w-3.5 h-3.5 shrink-0" aria-hidden />
          <span>Sem e-mail</span>
          <Dica rotulo="Sem e-mail" texto={DICA_SEM_EMAIL} />
        </span>
      )}
    </span>
  );
}
