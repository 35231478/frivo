"use client";

import { LogoBanco } from "@/components/financeiro/logo-banco";
import { useEffect, useState } from "react";
import { toast } from "@/components/ui/avisos";
import { Button } from "@/components/ui/button";
import { StatusPill } from "@/components/ui/status-pill";
import Link from "next/link";
import { AlertTriangle, Plug, Settings } from "lucide-react";
import { BOLETO_PROBLEMA } from "@/lib/financeiro/boleto-problema";
import { erroDaResposta, usePodeGerenciarConfig } from "@/components/config/permissao-config";
import { ErroAoCarregar } from "@/components/cadastros/cadastro-padrao";
import { GavetaInter } from "@/components/config/bancos/gaveta-inter";
import { GavetaItau } from "@/components/config/bancos/gaveta-itau";
import { quandoFoi } from "@/components/config/bancos/quando-foi";
import type { CartaoBanco } from "@/lib/bancos/situacao-server";
import type { IdBancoCobranca } from "@/lib/bancos/registro";

const AMBIENTE = { SANDBOX: "Sandbox", PRODUCAO: "Produção" } as const;

/**
 * Configurações › Integrações bancárias: um cartão por banco que emite boleto (lib/bancos/registro), com a situação
 * (Conectado / Pendente / Erro), o ambiente, a conta do Frivo e o último aviso. Configurar abre a gaveta do banco;
 * Testar conexão testa as credenciais salvas. Quem só vê abre a gaveta travada.
 */
export function IntegracoesBancarias() {
  const podeEditar = usePodeGerenciarConfig();
  const [bancos, setBancos] = useState<CartaoBanco[] | null>(null);
  const [erroCarga, setErroCarga] = useState("");
  const [aberto, setAberto] = useState<IdBancoCobranca | null>(null);
  const [testando, setTestando] = useState<IdBancoCobranca | null>(null);

  async function carregar() {
    setErroCarga("");
    try {
      const r = await fetch("/api/integracoes/bancos");
      if (!r.ok) { setErroCarga(await erroDaResposta(r, "Não foi possível carregar as integrações bancárias. Tente de novo.")); return; }
      setBancos((await r.json()).bancos ?? []);
    } catch { setErroCarga("Sem conexão: as integrações bancárias não foram carregadas. Tente de novo."); }
  }
  useEffect(() => { void carregar(); }, []);

  async function testar(id: IdBancoCobranca) {
    setTestando(id);
    try {
      const r = await fetch(id === "INTER" ? "/api/integracoes/inter" : `/api/integracoes/bancos/${id.toLowerCase()}`, { method: "POST" });
      const d = await r.json().catch(() => ({ ok: false, erro: "Resposta inválida. Atualize a página e tente de novo." }));
      if (d.ok) toast("Conexão com o banco funcionando.", "sucesso");
      else toast(`Falhou: ${d.erro ?? "erro desconhecido"}`, "erro");
    } catch { toast("Sem conexão. Tente de novo.", "erro"); }
    setTestando(null);
    await carregar();
  }

  if (erroCarga) return <ErroAoCarregar oque="as integrações bancárias" motivo={erroCarga} onTentar={() => void carregar()} />;
  if (!bancos) return <p className="text-sm text-ink-subtle text-center py-8">Carregando…</p>;

  return (
    <>
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4 items-start" data-integracoes-bancarias>
        {bancos.map((b) => (
          <section key={b.id} className="bg-white border border-surface-border rounded-card flex flex-col" data-banco={b.id}>
            <header className="flex items-start justify-between gap-3 px-5 pt-5">
              <div className="flex items-center gap-3 min-w-0">
                <LogoBanco codigoBanco={b.compe} banco={b.nome} tamanho="lg" />
                <div className="min-w-0">
                  <p className="text-base font-semibold text-ink truncate">{b.nome}</p>
                  {b.situacao?.motivo
                    ? <p className={`text-xs truncate ${b.situacao.codigo === "ERRO" ? "text-atrasado-texto" : "text-ink-muted"}`} title={b.situacao.motivo} data-motivo>{b.situacao.motivo}</p>
                    : b.situacao?.alerta
                      ? <p className="text-xs text-atencao-texto truncate" data-alerta>{b.situacao.alerta}</p>
                      : null}
                </div>
              </div>
              {b.situacao
                ? <StatusPill tom={b.situacao.tom} tamanho="sm" data-situacao={b.situacao.codigo}>{b.situacao.texto}</StatusPill>
                : <StatusPill tom="previsto" tamanho="sm" data-situacao="EM_BREVE">Em breve</StatusPill>}
            </header>

            {b.disponivel && (
              <>
                <dl className="grid grid-cols-3 gap-3 px-5 py-4 text-sm">
                  <div className="min-w-0"><dt className="text-xs text-ink-muted">Ambiente</dt><dd className="text-ink truncate" data-ambiente>{b.ambiente ? AMBIENTE[b.ambiente] : "—"}</dd></div>
                  <div className="min-w-0"><dt className="text-xs text-ink-muted">Conta de recebimento</dt><dd className="text-ink truncate" title={b.conta?.nome} data-conta>{b.conta?.nome ?? "Nenhuma"}</dd></div>
                  <div className="min-w-0"><dt className="text-xs text-ink-muted">Último aviso</dt><dd className="text-ink truncate" data-ultimo-aviso>{b.ultimoAviso ? quandoFoi(b.ultimoAviso) : "Nenhum"}</dd></div>
                </dl>
                {b.problemas > 0 && (
                  <div className="px-5 pb-4 -mt-1">
                    <Link href={`/financeiro/contas-receber?boleto=${BOLETO_PROBLEMA}&periodo=todos`} className="inline-flex items-center gap-1.5 text-sm font-medium text-atrasado-texto hover:underline" data-problemas={b.problemas}>
                      <AlertTriangle className="w-4 h-4" aria-hidden /> {b.problemas === 1 ? "1 boleto com problema" : `${b.problemas} boletos com problema`}
                    </Link>
                  </div>
                )}
                <footer className="mt-auto flex items-center justify-end gap-2 px-5 py-3 border-t border-surface-border">
                  {podeEditar && b.emite && b.situacao?.codigo !== "PENDENTE" && (
                    <Button type="button" variant="ghost" loading={testando === b.id} onClick={() => void testar(b.id)} data-testar={b.id}>
                      <Plug className="w-4 h-4" aria-hidden /> Testar conexão
                    </Button>
                  )}
                  <Button type="button" variant="secondary" onClick={() => setAberto(b.id)} data-configurar={b.id}>
                    <Settings className="w-4 h-4" aria-hidden /> {podeEditar ? "Configurar" : "Ver"}
                  </Button>
                </footer>
              </>
            )}
          </section>
        ))}
      </div>
      <GavetaInter aberto={aberto === "INTER"} onFechar={() => setAberto(null)} onMudou={() => void carregar()} />
      <GavetaItau aberto={aberto === "ITAU"} onFechar={() => setAberto(null)} onMudou={() => void carregar()} />
    </>
  );
}
