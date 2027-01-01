"use client";

import { useCallback, useEffect, useState } from "react";
import { Loader2 } from "lucide-react";
import { confirmar, toast } from "@/components/ui/avisos";
import { Button } from "@/components/ui/button";
import { Dica } from "@/components/ui/dica";

interface Dados { disponivel: boolean; telefone?: string | null }
interface Codigo { texto: string; expiraEm: string; numero: string | null; link: string | null }

const ROTA = "/api/perfil/whatsapp";
const CONFERIR_MS = 5_000;

/** Meu perfil › Preferências › Pedidos pelo WhatsApp: a pessoa conecta o próprio celular mandando um código de uso único */
export function PedidosWhatsapp() {
  const [dados, setDados] = useState<Dados | null>(null);
  const [erro, setErro] = useState(false);
  const [codigo, setCodigo] = useState<Codigo | null>(null);
  const [enviando, setEnviando] = useState(false);

  const ler = useCallback(async () => {
    const r = await fetch(ROTA).catch(() => null);
    return r?.ok ? ((await r.json()) as Dados) : null;
  }, []);
  useEffect(() => {
    let vivo = true;
    void ler().then((d) => { if (vivo) { if (d) setDados(d); else setErro(true); } });
    return () => { vivo = false; };
  }, [ler]);

  // Com o código na tela, confere de tempos em tempos se a mensagem chegou, até ele vencer
  useEffect(() => {
    if (!codigo) return;
    let vivo = true;
    const antes = dados?.telefone ?? null;
    const t = setInterval(() => {
      if (Date.now() > new Date(codigo.expiraEm).getTime()) { setCodigo(null); toast("O código venceu. Gere outro.", "erro"); return; }
      void ler().then((d) => {
        if (!vivo || !d?.telefone || d.telefone === antes) return;
        setDados(d); setCodigo(null); toast("Celular conectado.");
      });
    }, CONFERIR_MS);
    return () => { vivo = false; clearInterval(t); };
  }, [codigo, dados?.telefone, ler]);

  async function gerar() {
    setEnviando(true);
    const r = await fetch(ROTA, { method: "POST" }).catch(() => null);
    const d = await r?.json().catch(() => null);
    setEnviando(false);
    if (!r?.ok) { toast(d?.erro ?? "Não foi possível gerar o código. Tente de novo.", "erro"); return; }
    setCodigo(d);
  }
  async function desconectar() {
    if (!(await confirmar({ titulo: "Desconectar celular", mensagem: "Este celular deixa de mandar pedidos.", confirmarTexto: "Desconectar" }))) return;
    const r = await fetch(ROTA, { method: "DELETE" }).catch(() => null);
    if (!r?.ok) { toast("Não foi possível desconectar. Tente de novo.", "erro"); return; }
    setDados((x) => x && { ...x, telefone: null }); setCodigo(null); toast("Celular desconectado.");
  }

  if (erro) return <p className="text-sm text-atrasado-texto">Não foi possível carregar o celular conectado. Atualize a página.</p>;
  if (!dados) return <p className="inline-flex items-center gap-2 text-sm text-ink-muted"><Loader2 className="h-4 w-4 animate-spin" aria-hidden /> Carregando…</p>;
  if (!dados.disponivel) return <p className="text-sm text-ink-muted">Os pedidos pelo WhatsApp estão desligados nesta empresa.</p>;
  return (
    <div className="space-y-3" data-pedidos-whatsapp>
      <p className="flex items-center gap-1 text-sm text-ink">
        <span data-celular-conectado>{dados.telefone ? `Celular conectado: ${dados.telefone}` : "Nenhum celular conectado."}</span>
        <Dica rotulo="Pedidos pelo WhatsApp" texto="O pedido escrito nesse celular vira um cartão, com as permissões deste usuário. Nada é gravado sem o Confirmar. Quem usa o celular pede em nome deste usuário: desconecte se ele for perdido ou trocado." />
      </p>
      {codigo && (
        <div className="space-y-2 rounded-lg border border-surface-border bg-surface-page p-3" data-codigo-whatsapp>
          <p className="text-sm text-ink">Enviar esta mensagem do celular{codigo.numero ? <> para <span className="whitespace-nowrap">{codigo.numero}</span></> : " para o WhatsApp da empresa"}, em até 10 minutos:</p>
          <p className="select-all font-mono text-base font-semibold text-ink">{codigo.texto}</p>
          {codigo.link && <a href={codigo.link} target="_blank" rel="noopener noreferrer" className="text-sm font-medium text-primary-700 hover:underline">Abrir no WhatsApp</a>}
        </div>
      )}
      <div className="flex flex-wrap gap-2">
        <Button variant={dados.telefone || codigo ? "outline" : "primary"} loading={enviando} onClick={() => void gerar()} data-gerar-codigo>{codigo ? "Gerar outro código" : dados.telefone ? "Trocar celular" : "Conectar celular"}</Button>
        {dados.telefone && <Button variant="ghost" onClick={() => void desconectar()}>Desconectar</Button>}
      </div>
    </div>
  );
}
