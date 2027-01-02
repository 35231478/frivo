"use client";

import { useEffect, useState } from "react";
import { Smartphone } from "lucide-react";
import { confirmar, toast } from "@/components/ui/avisos";
import { Button } from "@/components/ui/button";
import { Dica } from "@/components/ui/dica";
import { ErroAoCarregar } from "@/components/ui/sem-dado";
import { ToggleSwitch } from "@/components/ui/toggle-switch";

interface Estado { ativo: boolean; impedimento: string | null; celulares: { usuarioId: string; nome: string; telefone: string; desde: string | null }[] }

const ROTA = "/api/configuracoes/whatsapp/comando";

/** Configurações › WhatsApp › Pedidos da equipe (lib/whatsapp/comando): a chave, desligada por padrão, e os celulares conectados */
export function WhatsappComando() {
  const [dados, setDados] = useState<Estado | null>(null);
  const [falhou, setFalhou] = useState(false);
  const [tentativa, setTentativa] = useState(0);
  const [salvando, setSalvando] = useState(false);

  useEffect(() => {
    let vivo = true;
    fetch(ROTA).then(async (r) => {
      if (!vivo || r.status === 404) return; // sem número conectado, a seção não aparece
      if (!r.ok) throw new Error();
      setDados(await r.json()); setFalhou(false);
    }).catch(() => { if (vivo) setFalhou(true); });
    return () => { vivo = false; };
  }, [tentativa]);

  async function mandar(metodo: "PUT" | "DELETE", corpo: unknown) {
    setSalvando(true);
    const r = await fetch(ROTA, { method: metodo, headers: { "Content-Type": "application/json" }, body: JSON.stringify(corpo) }).catch(() => null);
    const d = await r?.json().catch(() => null);
    setSalvando(false);
    if (!r?.ok) { toast(d?.erro ?? "Não foi possível salvar. Tente de novo.", "erro"); return null; }
    return d;
  }
  async function ligar(ativo: boolean) {
    const d = await mandar("PUT", { ativo });
    if (!d) return;
    setDados(d); toast(ativo ? "Pedidos da equipe ligados." : "Pedidos da equipe desligados.");
  }
  async function desconectar(c: Estado["celulares"][number]) {
    if (!(await confirmar({ titulo: "Desconectar celular", mensagem: `O celular de ${c.nome} deixa de enviar pedidos.`, confirmarTexto: "Desconectar" }))) return;
    if (!(await mandar("DELETE", { usuarioId: c.usuarioId }))) return;
    setDados((x) => x && { ...x, celulares: x.celulares.filter((y) => y.usuarioId !== c.usuarioId) });
    toast("Celular desconectado.");
  }

  if (falhou) return <ErroAoCarregar compacto oque="os pedidos da equipe" onTentar={() => setTentativa((n) => n + 1)} />;
  if (!dados) return null;
  return (
    <section className="space-y-2" data-whatsapp-comando>
      <h3 className="flex items-center gap-2 text-sm font-semibold text-ink"><Smartphone className="w-4 h-4 text-primary-600" aria-hidden /> Pedidos da equipe
        <Dica rotulo="Pedidos da equipe" texto="A mensagem de um celular conectado vira um cartão da Frivo IA, com as permissões da pessoa. Nada é gravado sem o Confirmar, e o cliente não é avisado por aqui." />
      </h3>
      <ToggleSwitch checked={dados.ativo} onChange={(v) => void ligar(v)} disabled={salvando || (!dados.ativo && !!dados.impedimento)}
        label="Pedidos da equipe pelo WhatsApp da empresa" description="Só celulares conectados pela própria pessoa, em Meu perfil › Preferências."
        dica="As mensagens desses celulares não entram no Atendimento. Para falar com o atendimento, a pessoa começa a mensagem com a palavra Atendimento. As respostas do Frivo são cobradas pela Meta como mensagem de serviço." />
      {dados.impedimento && <p className="text-sm text-atencao-texto" data-comando-impedimento>{dados.impedimento}</p>}
      {(dados.ativo || dados.celulares.length > 0) && (
        <div className="border-t border-surface-border pt-3" data-comando-celulares>
          <p className="text-xs font-semibold text-ink-muted">Celulares conectados</p>
          {dados.celulares.length ? (
            <ul className="divide-y divide-surface-border">
              {dados.celulares.map((c) => (
                <li key={c.usuarioId} className="flex items-center justify-between gap-3 py-2">
                  <span className="min-w-0 text-sm text-ink"><span className="block truncate">{c.nome}</span><span className="block text-xs text-ink-muted">{c.telefone}</span></span>
                  <Button variant="outline" size="sm" disabled={salvando} onClick={() => void desconectar(c)}>Desconectar</Button>
                </li>
              ))}
            </ul>
          ) : <p className="py-2 text-sm text-ink-muted">Nenhum celular conectado.</p>}
        </div>
      )}
    </section>
  );
}
