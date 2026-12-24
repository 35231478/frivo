"use client";

import { useEffect, useRef, useState } from "react";
import { Zap } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dica } from "@/components/ui/dica";
import { Input } from "@/components/ui/input";
import { FormField } from "@/components/ui/form-field";
import type { ContaTela } from "@/lib/whatsapp/conta-server";
import { lerSessaoDoSignup } from "@/lib/whatsapp/embedded-signup";

/** A versão da Graph API do SDK do navegador (a mesma do servidor, lib/whatsapp/meta) */
const VERSAO_SDK = "v24.0";
const SDK_URL = "https://connect.facebook.net/pt_BR/sdk.js";

type FB = {
  init: (o: Record<string, unknown>) => void;
  login: (cb: (r: { authResponse?: { code?: string } | null }) => void, o: Record<string, unknown>) => void;
};
declare global { interface Window { FB?: FB; fbAsyncInit?: () => void } }

/** Carrega o SDK da Meta uma vez só (só quando o botão aparece) */
function carregarSdk(appId: string): Promise<FB> {
  if (window.FB) return Promise.resolve(window.FB);
  return new Promise((ok, falhou) => {
    window.fbAsyncInit = () => {
      window.FB!.init({ appId, autoLogAppEvents: true, xfbml: false, version: VERSAO_SDK });
      ok(window.FB!);
    };
    const s = document.createElement("script");
    s.src = SDK_URL; s.async = true; s.defer = true; s.crossOrigin = "anonymous";
    s.onerror = () => falhou(new Error("sdk"));
    document.body.appendChild(s);
  });
}

/**
 * O botão "Conectar WhatsApp" (Embedded Signup, PR 5): a empresa entra com a conta dela na Meta, escolhe (ou cria) a
 * conta do WhatsApp Business e o número, e o Frivo recebe tudo sem ninguém copiar token. Só aparece quando o Frivo é
 * Provedor de Tecnologia e o ambiente tem o app configurado (a rota manda os ids públicos; senão, null).
 */
export function ConectarWhatsapp({ appId, configId, aoConectar }: {
  appId: string; configId: string; aoConectar: (conta: ContaTela | null, avisos: string[]) => void;
}) {
  const [pin, setPin] = useState("");
  const [ocupado, setOcupado] = useState(false);
  const [erro, setErro] = useState("");
  const sessao = useRef<{ phoneNumberId: string; wabaId: string } | null>(null);
  const cancelou = useRef(false);

  useEffect(() => {
    function ouvir(ev: MessageEvent) {
      const s = lerSessaoDoSignup(ev.origin, ev.data);
      if (!s) return;
      if (s.fim === "cancelou") cancelou.current = true;
      else sessao.current = { phoneNumberId: s.phoneNumberId, wabaId: s.wabaId };
    }
    window.addEventListener("message", ouvir);
    return () => window.removeEventListener("message", ouvir);
  }, []);

  async function conectar() {
    if (pin && !/^\d{6}$/.test(pin)) { setErro("O PIN tem 6 números."); return; }
    setErro(""); setOcupado(true); sessao.current = null; cancelou.current = false;
    let fb: FB;
    try { fb = await carregarSdk(appId); } catch { setErro("Não foi possível abrir a Meta agora. Confira a conexão e tente de novo."); setOcupado(false); return; }
    fb.login((r) => {
      const code = r.authResponse?.code;
      // A mensagem com o número pode chegar logo depois do retorno do login
      setTimeout(async () => {
        const s = sessao.current;
        if (!code || !s) {
          setErro(cancelou.current || !code ? "A conexão foi cancelada na Meta." : "A Meta não devolveu o número escolhido. Tente de novo.");
          setOcupado(false); return;
        }
        try {
          const res = await fetch("/api/configuracoes/whatsapp/conectar", {
            method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ code, ...s, pin }),
          });
          const d = await res.json().catch(() => ({}));
          if (!res.ok) { setErro(d.erro ?? "Não foi possível conectar. Tente de novo."); return; }
          setPin(""); aoConectar(d.conta ?? null, d.avisos ?? []);
        } catch { setErro("Sem conexão. Tente de novo."); } finally { setOcupado(false); }
      }, 300);
    }, {
      config_id: configId, response_type: "code", override_default_response_type: true,
      extras: { setup: {}, featureType: "", sessionInfoVersion: "3" },
    });
  }

  return (
    <div className="rounded-lg border border-primary-200 bg-primary-50/60 p-4 space-y-3" data-conectar-whatsapp>
      <div>
        <p className="flex items-center gap-1.5 text-sm font-semibold text-ink">
          Conectar pela Meta
          <Dica rotulo="Conectar pela Meta" texto="O Frivo recebe a conexão direto da Meta, sem ninguém copiar token. O PIN só é preciso para registrar na Cloud API um número que ainda não está nela." />
        </p>
        <p className="text-sm text-ink-muted">Entre com a conta da empresa na Meta e escolha o número. Ou preencha à mão, abaixo.</p>
      </div>
      <div className="flex items-end gap-2 flex-wrap">
        <div className="w-full sm:w-64">
          <FormField label="PIN do número (opcional)" hint="6 números: registra o número na Cloud API" error={erro && /PIN/.test(erro) ? erro : undefined}>
            <Input value={pin} onChange={(e) => setPin(e.target.value.replace(/\D/g, "").slice(0, 6))} inputMode="numeric" type="password" autoComplete="off" placeholder="6 números" data-campo="pin" />
          </FormField>
        </div>
        <Button type="button" loading={ocupado} onClick={conectar} className="mb-5" data-botao-conectar-whatsapp><Zap className="w-4 h-4" aria-hidden /> Conectar WhatsApp</Button>
      </div>
      {erro && !/PIN/.test(erro) && <p role="alert" className="text-sm text-atrasado-texto">{erro}</p>}
    </div>
  );
}
