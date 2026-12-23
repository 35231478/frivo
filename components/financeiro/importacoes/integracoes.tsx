"use client";

/** IMPORTAÇÕES › Integrações (auditoria de 23/12, linha 253): por onde os documentos chegam sozinhos, numa aba só */
import Link from "next/link";
import { Mail, MessagesSquare } from "lucide-react";
import { StatusPill } from "@/components/ui/status-pill";
import { FormCaixaEmail } from "@/components/financeiro/importacoes/caixa-email";
import type { TelaCaixaEmail } from "@/lib/importacoes/email-server";

export function Integracoes({ caixaEmail, whatsapp }: { caixaEmail: TelaCaixaEmail | null; whatsapp: boolean }) {
  return (
    <div className="grid items-start gap-4 lg:grid-cols-2" data-integracoes>
      <section className="card-padded space-y-4" data-integracao="email">
        <h2 className="flex items-center gap-2 font-semibold text-ink"><Mail className="w-5 h-5 text-primary-700" aria-hidden /><span className="flex-1">E-mail</span>
          <StatusPill tom={caixaEmail?.ligado && caixaEmail.endereco && caixaEmail.ativa ? "ok" : "previsto"} tamanho="sm">{caixaEmail?.ligado && caixaEmail.endereco && caixaEmail.ativa ? "Ligado" : "Desligado"}</StatusPill></h2>
        {caixaEmail?.ligado
          ? <FormCaixaEmail inicial={caixaEmail} />
          : <p className="text-sm text-ink-muted" data-email-indisponivel>O recebimento por e-mail ainda não está disponível. Envie os arquivos pela aba Pendentes.</p>}
      </section>
      <section className="card-padded space-y-3" data-integracao="whatsapp">
        <h2 className="flex items-center gap-2 font-semibold text-ink"><MessagesSquare className="w-5 h-5 text-primary-700" aria-hidden /><span className="flex-1">WhatsApp</span>
          <StatusPill tom={whatsapp ? "ok" : "previsto"} tamanho="sm">{whatsapp ? "Ligado" : "Desligado"}</StatusPill></h2>
        <p className="text-sm text-ink-muted">
          {whatsapp ? "Na conversa do Atendimento, use Mandar para Importações na foto ou no PDF recebido." : "Com o número da empresa ligado ao Atendimento, a foto ou o PDF da conversa vem para cá com um clique."}
        </p>
        {whatsapp && <Link href="/atendimento" className="btn-secondary h-9 w-fit py-0">Ver conversas</Link>}
      </section>
    </div>
  );
}
