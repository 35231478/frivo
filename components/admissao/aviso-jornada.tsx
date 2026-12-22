import { AlertTriangle, MailX } from "lucide-react";
import { Dica } from "@/components/ui/dica";
import { cn } from "@/lib/utils";
import { AVISO_JORNADA_VAZIA, AVISO_SALARIO_VAZIO, DICA_JORNADA_VAZIA, DICA_SALARIO_VAZIO, DICA_SEM_EMAIL } from "@/lib/admissao/admissao";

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

/** O contrato usa {{salario}} e a ficha está sem salário: o mesmo aviso, com o texto do salário. */
export function AvisoSalarioContrato({ curto = false }: { curto?: boolean }) {
  return (
    <span className="inline-flex items-center gap-1 text-xs text-atencao-texto" data-aviso-salario-contrato>
      <AlertTriangle className="w-3.5 h-3.5 shrink-0" aria-hidden />
      <span>{curto ? "Sem salário" : AVISO_SALARIO_VAZIO}</span>
      <Dica rotulo="Salário do contrato" texto={DICA_SALARIO_VAZIO} />
    </span>
  );
}

/**
 * Na lista do RH, junto ao nome (a coluna de progresso corta o texto): a jornada em branco no contrato (decisão 6) e o
 * "Não tenho e-mail" esperando a confirmação na ficha (decisão 9). Nada a avisar: nada aparece.
 */
export function AvisosDaAdmissao({ semJornada, semSalario = false, semEmailAguardando, compacto = false }: { semJornada: boolean; semSalario?: boolean; semEmailAguardando: boolean; compacto?: boolean }) {
  if (!semJornada && !semSalario && !semEmailAguardando) return null;
  // Na tabela, só os ícones (o nome não pode sumir); o porquê fica na dica do próprio ícone
  if (compacto) {
    return (
      <span className="inline-flex items-center gap-1.5 shrink-0 text-atencao-texto">
        {semJornada && <span title={DICA_JORNADA_VAZIA} aria-label={AVISO_JORNADA_VAZIA} role="img" data-aviso-jornada-contrato><AlertTriangle className="w-3.5 h-3.5" aria-hidden /></span>}
        {semSalario && <span title={DICA_SALARIO_VAZIO} aria-label={AVISO_SALARIO_VAZIO} role="img" data-aviso-salario-contrato><AlertTriangle className="w-3.5 h-3.5" aria-hidden /></span>}
        {semEmailAguardando && <span title={DICA_SEM_EMAIL} aria-label="Sem e-mail: falta confirmar" role="img" data-aviso-sem-email><MailX className="w-3.5 h-3.5" aria-hidden /></span>}
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-2 shrink-0">
      {semJornada && <AvisoJornadaContrato curto />}
      {semSalario && <AvisoSalarioContrato curto />}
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
