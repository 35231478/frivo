"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Ban, Eye, Mail, Send } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ItemMenu, MenuAcoes, SeparadorMenu } from "@/components/ui/menu-acoes";
import { confirmar, toast } from "@/components/ui/avisos";
import { EnviarParaAssinar } from "@/components/colaborador/enviar-para-assinar";
import { CancelarDocumento } from "@/components/colaborador/cancelar-documento";
import { enviarEmails, textoDosEmails } from "@/components/documentos-em-lote/email-a-quem-falta";
import { plural } from "@/lib/texto/plural";
import type { DocumentoDoLote } from "@/lib/documentos/lote-server";

/** As ações de uma pessoa no envio: o link e o e-mail de quem falta, o PDF de todos */
export function AcoesDoDocumento({ loteId, documento: d, emailAtivo }: { loteId: string; documento: DocumentoDoLote; emailAtivo: boolean }) {
  const router = useRouter();
  const [janela, setJanela] = useState<"link" | "cancelar" | null>(null), [ocupado, setOcupado] = useState(false);
  const falta = d.situacao === "FALTA";
  async function email() {
    setOcupado(true);
    const r = await enviarEmails(loteId, [d.id], () => {});
    setOcupado(false);
    toast(r.erro ?? (r.enviados ? "E-mail enviado." : "E-mail não enviado. Confira o e-mail na ficha."), r.enviados ? undefined : "erro");
    router.refresh();
  }
  return (
    <>
      <MenuAcoes ocupado={ocupado} rotulo={`Ações do documento de ${d.nome}`}>
        {(fechar) => (
          <>
            {falta && <ItemMenu id="link" icone={Send} onClick={() => { fechar(); setJanela("link"); }}>Enviar para assinar</ItemMenu>}
            {falta && <ItemMenu id="email" icone={Mail} desabilitado={!emailAtivo || !d.temEmail} motivo={!emailAtivo ? "E-mail da empresa não configurado." : !d.temEmail ? "Colaborador sem e-mail no cadastro." : null} onClick={() => { fechar(); void email(); }}>Enviar por e-mail</ItemMenu>}
            <ItemMenu id="pdf" icone={Eye} href={`/api/documentos-gerados/${d.id}/pdf?ver=1`} novaAba>Ver o PDF</ItemMenu>
            {falta && <><SeparadorMenu /><ItemMenu id="cancelar" icone={Ban} perigo onClick={() => { fechar(); setJanela("cancelar"); }}>Cancelar o documento</ItemMenu></>}
          </>
        )}
      </MenuAcoes>
      {janela === "link" && <EnviarParaAssinar emitido={d} onFechar={() => setJanela(null)} onEnviado={() => router.refresh()} />}
      <CancelarDocumento emitido={janela === "cancelar" ? d : null} onFechar={() => setJanela(null)} onCancelado={() => router.refresh()} />
    </>
  );
}

/** Manda o e-mail a todos os que faltam e têm e-mail no cadastro */
export function EmailAQuemFalta({ loteId, ids, semEmail }: { loteId: string; ids: string[]; semEmail: number }) {
  const router = useRouter();
  const [feitos, setFeitos] = useState<number | null>(null);
  async function enviar() {
    const ok = await confirmar({
      titulo: "Enviar e-mail a quem falta?",
      mensagem: `${plural(ids.length, "colaborador recebe", "colaboradores recebem")} o link por e-mail.${semEmail ? ` Sem e-mail no cadastro: ${semEmail}.` : ""}`,
      confirmarTexto: "Enviar e-mail",
    });
    if (!ok) return;
    setFeitos(0);
    const r = await enviarEmails(loteId, ids, setFeitos);
    setFeitos(null);
    toast(r.erro ?? textoDosEmails(r), r.erro || r.falhas ? "erro" : undefined);
    router.refresh();
  }
  return (
    <Button type="button" onClick={enviar} loading={feitos !== null} data-email-a-quem-falta>
      <Mail className="w-4 h-4" aria-hidden /> {feitos === null ? <span>Enviar e-mail<span className="hidden sm:inline"> a quem falta</span></span> : `Enviando ${feitos} de ${ids.length}`}
    </Button>
  );
}
