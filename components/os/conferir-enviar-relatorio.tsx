"use client";

import { useEffect, useState } from "react";
import { AlertCircle, Check, Copy, ExternalLink, Mail, MessageCircle, UserPlus } from "lucide-react";
import { Modal } from "@/components/ui/modal";
import { Button } from "@/components/ui/button";
import { Dica } from "@/components/ui/dica";
import { toast } from "@/components/ui/avisos";
import { abaPendente } from "@/components/orcamento/envio-proposta";
import { TextoTecnicoConferir } from "@/components/os/texto-tecnico-conferir";
import { copiarTexto } from "@/lib/ui/copiar";
import { usePermissoes } from "@/components/providers/permissoes-provider";
import type { Destinatario, ResultadoEnvio } from "@/lib/relatorio-envio/server";
import { plural } from "@/lib/texto/plural";
import { ErroAoCarregar } from "@/components/ui/sem-dado";

interface Conferencia {
  concluida: boolean; titulo: string; clienteId: string; clienteNome: string; recebeEmail: boolean; emailAtivo: boolean;
  linkRelatorio: string; destinatarios: Destinatario[]; mensagem: string;
}

/**
 * "CONFERIR E ENVIAR" (R2): a prévia do relatório, quem recebe (os contatos marcados na aba Comunicação do cliente)
 * e a mensagem. E-mail sai pelo envio da empresa; WhatsApp abre o WhatsApp de quem clicou com a mensagem pronta (o
 * WhatsApp oficial entra quando existir). Cada envio ganha um link curto próprio, para saber quando foi aberto.
 */
export function ConferirEnviarRelatorio({ osId, atividadeId, onFechar, onEnviado }: {
  osId: string; atividadeId: string; onFechar: () => void; onEnviado: () => void;
}) {
  const url = `/api/ordens/${osId}/atividades/${atividadeId}/envio-relatorio`;
  const [dados, setDados] = useState<Conferencia | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [marcados, setMarcados] = useState<Set<string>>(new Set());
  const [enviando, setEnviando] = useState<string | null>(null);
  const [resultados, setResultados] = useState<ResultadoEnvio[]>([]);
  // R4: o texto do técnico corrigido aqui recarrega a prévia
  const [versaoPrevia, setVersaoPrevia] = useState(0);
  // QA-23: marcou o contato na outra aba, "Já marquei, atualizar" relê quem recebe
  const [versaoDados, setVersaoDados] = useState(0);
  const podeEditarCliente = usePermissoes().pode("clientes", "editar");

  useEffect(() => {
    let vivo = true;
    fetch(url).then(async (r) => {
      const d = await r.json().catch(() => ({}));
      if (!vivo) return;
      if (!r.ok) { setErro(d.erro ?? "Não foi possível carregar. Tente de novo."); return; }
      setDados(d);
      setMarcados(new Set((d as Conferencia).destinatarios.filter((x) => x.canais.includes("EMAIL")).map((x) => x.contatoId)));
    }).catch(() => vivo && setErro("Sem conexão. Tente de novo."));
    return () => { vivo = false; };
  }, [url, versaoDados]);

  async function pedir(corpo: object) {
    const r = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(corpo) });
    const d = await r.json().catch(() => ({}));
    return { ok: r.ok, erro: d.erro as string | undefined, envios: (d.envios ?? []) as ResultadoEnvio[] };
  }

  async function enviarEmail() {
    setEnviando("EMAIL");
    try {
      const r = await pedir({ canal: "EMAIL", contatoIds: [...marcados] });
      if (!r.ok) { toast(r.erro ?? "Não foi possível enviar. Tente de novo.", "erro"); return; }
      setResultados((x) => [...r.envios, ...x]);
      const falhas = r.envios.filter((e) => e.situacao === "FALHOU").length;
      toast(falhas ? `${falhas} de ${plural(r.envios.length, "e-mail", "e-mails")} ${falhas === 1 ? "não saiu" : "não saíram"}.` : "Relatório enviado por e-mail.", falhas ? "erro" : "sucesso");
      onEnviado();
    } catch {
      toast("Sem conexão. Tente de novo.", "erro");
    } finally { setEnviando(null); }
  }

  async function enviarWhatsapp(d: Destinatario) {
    // A janela abre no toque: depois da resposta do servidor o navegador bloquearia
    const aba = abaPendente();
    setEnviando(`W:${d.contatoId}`);
    try {
      const r = await pedir({ canal: "WHATSAPP", contatoIds: [d.contatoId] });
      const [envio] = r.envios;
      if (!r.ok || !envio?.whatsappUrl) { aba.fechar(); toast(r.erro ?? "Não foi possível abrir o WhatsApp. Tente de novo.", "erro"); return; }
      aba.ir(envio.whatsappUrl);
      setResultados((x) => [envio, ...x]);
      onEnviado();
    } catch {
      aba.fechar();
      toast("Sem conexão. Tente de novo.", "erro");
    } finally { setEnviando(null); }
  }

  async function copiarMensagem(d: Destinatario) {
    setEnviando(`C:${d.contatoId}`);
    try {
      // A mensagem com o link deste envio só existe depois do servidor: sem gesto, a cópia pode ser recusada
      const r = await pedir({ canal: "WHATSAPP", contatoIds: [d.contatoId] });
      const [envio] = r.envios;
      if (!r.ok || !envio?.mensagem) { toast(r.erro ?? "Não foi possível preparar a mensagem. Tente de novo.", "erro"); return; }
      setResultados((x) => [envio, ...x]);
      toast((await copiarTexto(envio.mensagem)) ? "Mensagem copiada." : "Não foi possível copiar. Copie a mensagem abaixo.", "info");
      onEnviado();
    } catch {
      toast("Sem conexão. Tente de novo.", "erro");
    } finally { setEnviando(null); }
  }

  const porEmail = dados?.destinatarios.filter((d) => d.canais.includes("EMAIL")) ?? [];
  const porWhatsapp = dados?.destinatarios.filter((d) => d.canais.includes("WHATSAPP")) ?? [];
  const semCanal = dados?.destinatarios.filter((d) => !d.canais.length) ?? [];
  // QA-23: quem edita clientes vai direto à aba Comunicação EM EDIÇÃO (na ficha em consulta a aba é só leitura e
  // não dava para marcar); abre em outra aba do navegador para esta conferência continuar aqui
  const linkComunicacao = dados ? `/clientes/${dados.clienteId}${podeEditarCliente ? "/editar" : ""}?aba=comunicacao` : "#";

  return (
    <Modal aberto onFechar={onFechar} titulo="Revisar e enviar" tamanho="xl" folha>
      {erro ? (
        <ErroAoCarregar oque="o relatório" motivo={erro} onTentar={() => { setErro(""); setVersaoDados((n) => n + 1); }} />
      ) : !dados ? (
        <p className="text-sm text-ink-subtle py-6 text-center">Carregando…</p>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_minmax(0,22rem)] gap-5" data-conferir-relatorio>
          <section className="min-w-0 space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="section-title">Relatório</h3>
              <a href={dados.linkRelatorio} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-xs font-medium text-primary-600 hover:text-primary-700" data-abrir-previa>
                Abrir em outra aba <ExternalLink className="w-3 h-3" aria-hidden />
              </a>
            </div>
            <iframe key={versaoPrevia} src={dados.linkRelatorio} title={`Prévia do relatório: ${dados.titulo}`} data-previa-relatorio
              className="w-full h-[45vh] lg:h-[60vh] rounded-lg border border-surface-border bg-white" />
            <div className="pt-2">
              <TextoTecnicoConferir osId={osId} atividadeId={atividadeId} onSalvo={() => setVersaoPrevia((v) => v + 1)} />
            </div>
          </section>

          <section className="min-w-0 space-y-4">
            {!dados.concluida && <p className="text-sm text-atencao-texto bg-atencao-claro rounded-lg px-3 py-2">O relatório é enviado depois que a atividade é concluída.</p>}

            <div className="space-y-2">
              <h3 className="section-title">Quem recebe</h3>
              {dados.destinatarios.length === 0 ? (
                <div className="rounded-lg border border-dashed border-surface-border p-3 text-sm text-ink-muted space-y-2" data-sem-destinatario>
                  <p>{dados.clienteNome} não tem contato marcado, e-mail nem celular para receber relatório.</p>
                  <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
                    <a href={linkComunicacao} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 font-medium text-primary-600 hover:text-primary-700" data-marcar-contato>
                      <UserPlus className="w-4 h-4" aria-hidden /> {podeEditarCliente ? "Marcar contato do cliente" : "Ver contatos do cliente"} <ExternalLink className="w-3 h-3" aria-hidden />
                    </a>
                    <button type="button" onClick={() => setVersaoDados((v) => v + 1)} className="font-medium text-primary-600 hover:text-primary-700" data-recarregar-destinatarios>
                      Já marquei, atualizar
                    </button>
                  </div>
                  {!podeEditarCliente && <p className="text-xs" data-sem-permissao-cliente>Para marcar, peça a quem edita clientes.</p>}
                </div>
              ) : (
                <>
                  {porEmail.length > 0 && (
                    <fieldset className="space-y-1.5" data-destinatarios-email>
                      <legend className="text-xs font-semibold text-ink-muted mb-1">Por e-mail</legend>
                      {porEmail.map((d) => (
                        <label key={d.contatoId} className="flex items-start gap-2 text-sm cursor-pointer">
                          <input type="checkbox" className="mt-1" checked={marcados.has(d.contatoId)} data-destinatario={d.contatoId}
                            onChange={(ev) => setMarcados((m) => { const n = new Set(m); if (ev.target.checked) n.add(d.contatoId); else n.delete(d.contatoId); return n; })} />
                          <span className="min-w-0 break-words"><span className="font-medium text-ink">{d.nome}</span> <span className="text-ink-muted">{d.email}</span></span>
                        </label>
                      ))}
                    </fieldset>
                  )}
                  {porWhatsapp.length > 0 && (
                    <div className="space-y-1.5" data-destinatarios-whatsapp>
                      <p className="text-xs font-semibold text-ink-muted">Pelo WhatsApp do escritório</p>
                      {porWhatsapp.map((d) => (
                        <div key={d.contatoId} className="flex flex-wrap items-center justify-between gap-2 text-sm">
                          <span className="min-w-0 break-words"><span className="font-medium text-ink">{d.nome}</span> <span className="text-ink-muted">{d.whatsapp}</span></span>
                          <span className="flex gap-1">
                            <Button size="sm" variant="secondary" onClick={() => enviarWhatsapp(d)} loading={enviando === `W:${d.contatoId}`} disabled={!dados.concluida || !!enviando} data-enviar-whatsapp={d.contatoId}>
                              <MessageCircle className="w-3.5 h-3.5" aria-hidden /> Abrir WhatsApp
                            </Button>
                            <Button size="sm" variant="ghost" onClick={() => copiarMensagem(d)} loading={enviando === `C:${d.contatoId}`} disabled={!dados.concluida || !!enviando} data-copiar-mensagem={d.contatoId}>
                              <Copy className="w-3.5 h-3.5" aria-hidden /> Copiar mensagem
                            </Button>
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                  {semCanal.length > 0 && (
                    <p className="text-xs text-ink-muted" data-sem-canal>
                      Sem e-mail ou WhatsApp para o canal marcado: {semCanal.map((d) => d.nome).join(", ")}. <a href={linkComunicacao} target="_blank" rel="noopener noreferrer" className="text-primary-600 hover:text-primary-700">Ajustar no cliente</a>
                    </p>
                  )}
                </>
              )}
              {dados.destinatarios.some((d) => d.doCadastro) && (
                <p className="text-xs text-ink-muted" data-destinatario-do-cadastro>
                  Dados do cadastro do cliente. <a href={linkComunicacao} target="_blank" rel="noopener noreferrer" className="text-primary-600 hover:text-primary-700">{podeEditarCliente ? "Marcar contato" : "Ver contatos"}</a>
                </p>
              )}
              {!dados.recebeEmail && dados.destinatarios.some((d) => d.email) && (
                <p className="text-xs text-atencao-texto" data-cliente-sem-email>O cliente está marcado para não receber relatório por e-mail.</p>
              )}
              {!dados.emailAtivo && porEmail.length > 0 && (
                <p className="text-xs text-atencao-texto" data-email-inativo>O e-mail da empresa não está configurado (Configurações › E-mails automáticos).</p>
              )}
            </div>

            <div className="space-y-2">
              <h3 className="section-title flex items-center gap-1">Mensagem <Dica texto="Cada envio leva o nome do contato e um link próprio. O modelo fica em Configurações › Envio do relatório." rotulo="Mensagem" /></h3>
              <div className="rounded-lg border border-surface-border bg-surface-page p-3 text-sm text-ink whitespace-pre-wrap break-words" data-mensagem-conferir>{dados.mensagem}</div>
            </div>

            {porEmail.length > 0 && (
              <Button className="w-full" onClick={enviarEmail} loading={enviando === "EMAIL"}
                disabled={!dados.concluida || !dados.emailAtivo || marcados.size === 0 || (!!enviando && enviando !== "EMAIL")} data-enviar-email>
                <Mail className="w-4 h-4" aria-hidden /> Enviar por e-mail{marcados.size > 1 ? ` (${marcados.size})` : ""}
              </Button>
            )}

            {resultados.length > 0 && (
              <ul className="space-y-1.5 text-sm" data-resultados-envio>
                {resultados.map((r) => (
                  <li key={r.envioId} className={r.situacao === "FALHOU" ? "text-atrasado-texto" : "text-success-700"}>
                    <span className="inline-flex items-center gap-1">
                      {r.situacao === "FALHOU" ? <AlertCircle className="w-3.5 h-3.5" aria-hidden /> : <Check className="w-3.5 h-3.5" aria-hidden />}
                      {r.destinatario ?? r.destino}: {r.situacao === "FALHOU" ? `não enviado${r.erro ? ` (${r.erro})` : ""}` : r.canal === "EMAIL" ? "e-mail enviado" : "mensagem pronta no WhatsApp"}
                    </span>
                    {r.mensagem && (
                      <textarea readOnly value={r.mensagem} rows={4} aria-label="Mensagem para copiar" onFocus={(ev) => ev.currentTarget.select()}
                        className="mt-1 w-full rounded-lg border border-surface-border bg-white px-2 py-1 text-xs text-ink" data-mensagem-pronta />
                    )}
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>
      )}
    </Modal>
  );
}
