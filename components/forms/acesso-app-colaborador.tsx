"use client";

import { AcessoPorConvite, type EstadoAcesso } from "@/components/acesso/acesso-por-convite";

interface Props {
  tecnicoId: string;
  nome: string;
  /** E-mail SALVO do colaborador (é a identidade de login; mudar o e-mail é em Dados pessoais). */
  emailSalvo: string | null;
  telefone?: string | null;
  empresaNome?: string | null;
  inicial: EstadoAcesso;
  /** false: a empresa não tem e-mail configurado */
  emailSai?: boolean;
  /** O e-mail informado aqui (a ficha ainda não tinha): Dados pessoais acompanha, para o próximo salvar não o apagar */
  onEmail?: (email: string) => void;
}

/**
 * Ficha do colaborador › Acesso ao app: o login do APP DO TÉCNICO (cai em "Meu dia", só as OS dele, sem o painel).
 * O caminho padrão é o convite por e-mail — o técnico cria a própria senha pelo link (components/acesso). Bloquear
 * e "Avançado › Definir senha manualmente" ficam aqui; a API é /api/tecnicos/[id]/acesso.
 */
export function AcessoAppColaborador({ tecnicoId, nome, emailSalvo, telefone, empresaNome, inicial, emailSai, onEmail }: Props) {
  return (
    <div className="space-y-4">
      <AcessoPorConvite
        endpoint={`/api/tecnicos/${tecnicoId}/acesso`} nome={nome} email={emailSalvo} telefone={telefone}
        empresaNome={empresaNome} inicial={inicial} bloquear avancado destino="no app" emailNaHora emailSai={emailSai}
        onMudou={(e) => { if (!emailSalvo && e.email) onEmail?.(e.email); }}
      />
    </div>
  );
}
