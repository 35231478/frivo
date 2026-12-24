"use client";

import { useEffect, useState } from "react";
import { Copy, Download, ShieldCheck, ShieldOff } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Modal } from "@/components/ui/modal";
import { FormField } from "@/components/ui/form-field";
import { toast } from "@/components/ui/avisos";
import { ErrosDoFormulario, ResumoDeErros, useErrosDoFormulario } from "@/components/ui/formulario-erros";
import { formatarData } from "@/lib/utils";
import { Dica } from "@/components/ui/dica";
import { ErroAoCarregar } from "@/components/ui/sem-dado";

/**
 * Meu perfil › Segurança › Verificação em duas etapas (lib/acesso/dois-fatores). Ligada, o login pede, além da senha, o
 * código de 6 números do aplicativo autenticador do celular (ou um código de recuperação).
 *
 * Ativar: a senha → o QR code (ou a chave para digitar) → o 1º código do aplicativo → os códigos de recuperação, que
 * aparecem uma vez só. Desativar e gerar códigos novos pedem a senha.
 *
 * Com o 2FA exigido pelo perfil de acesso (lib/acesso/dois-fatores-obrigatorio) não há "Desativar". Na tela de ativação
 * obrigatória (/ativar-dois-fatores), `aoConcluir` leva a pessoa ao sistema depois de guardar os códigos.
 */
interface Estado { ativo: boolean; ativadoEm: string | null; codigosRestantes: number; exigido?: boolean }

type Etapa =
  | { tipo: "senha"; acao: "iniciar" | "desativar" | "codigos" }
  | { tipo: "qr"; qrCode: string; segredo: string }
  | { tipo: "codigos"; codigos: string[] };

/** A primeira linha do arquivo dos códigos de recuperação */
const TITULO_DOS_CODIGOS = "Frivo: códigos de recuperação (verificação em duas etapas)";

const TITULOS: Record<"iniciar" | "desativar" | "codigos", string> = {
  iniciar: "Ativar a verificação em duas etapas",
  desativar: "Desativar a verificação em duas etapas",
  codigos: "Gerar novos códigos de recuperação",
};

async function postar(corpo: Record<string, string>) {
  const r = await fetch("/api/perfil/dois-fatores", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(corpo) });
  return { ok: r.ok, dados: await r.json().catch(() => ({})) };
}

export function DoisFatores({ aoConcluir }: { aoConcluir?: () => void } = {}) {
  const [estado, setEstado] = useState<Estado | null>(null);
  const [falhaAoCarregar, setFalhaAoCarregar] = useState(false);
  const [tentativa, setTentativa] = useState(0);
  const [etapa, setEtapa] = useState<Etapa | null>(null);
  const [senha, setSenha] = useState("");
  const [codigo, setCodigo] = useState("");
  const [enviando, setEnviando] = useState(false);
  const erros = useErrosDoFormulario({});

  useEffect(() => {
    let vivo = true;
    fetch("/api/perfil/dois-fatores")
      .then((r) => (r.ok ? r.json() : Promise.reject()))
      .then((d: Estado) => { if (vivo) setEstado(d); })
      .catch(() => { if (vivo) setFalhaAoCarregar(true); });
    return () => { vivo = false; };
  }, [tentativa]);

  function abrir(acao: "iniciar" | "desativar" | "codigos") {
    erros.limparTudo();
    setSenha(""); setCodigo("");
    setEtapa({ tipo: "senha", acao });
  }

  function fechar() {
    // Fechar no meio da ativação não liga nada: o login só pede o código depois de confirmado
    setEtapa(null); setSenha(""); setCodigo("");
    erros.limparTudo();
  }

  async function enviarSenha(acao: "iniciar" | "desativar" | "codigos") {
    if (!erros.validar(!senha ? { senha: "Informe a sua senha." } : {})) return;
    setEnviando(true);
    try {
      const { ok, dados } = await postar({ acao, senha });
      if (!ok) { erros.erroDaApi(dados, "Não foi possível continuar. Tente de novo."); return; }
      setSenha("");
      if (acao === "iniciar") { setEtapa({ tipo: "qr", qrCode: dados.qrCode, segredo: dados.segredo }); return; }
      setEstado(dados.estado);
      if (acao === "codigos") { setEtapa({ tipo: "codigos", codigos: dados.codigos }); return; }
      setEtapa(null);
      toast("Verificação em duas etapas desativada. O login volta a pedir só a senha.");
    } catch { erros.definirGeral("Sem conexão. Tente de novo."); erros.focar(); }
    finally { setEnviando(false); }
  }

  async function confirmar() {
    if (!erros.validar(!codigo.trim() ? { codigo: "Digite o código de 6 números do aplicativo." } : {})) return;
    setEnviando(true);
    try {
      const { ok, dados } = await postar({ acao: "confirmar", codigo });
      if (!ok) { erros.erroDaApi(dados, "Não foi possível ativar. Tente de novo."); return; }
      setEstado(dados.estado);
      setCodigo("");
      setEtapa({ tipo: "codigos", codigos: dados.codigos });
    } catch { erros.definirGeral("Sem conexão. Tente de novo."); erros.focar(); }
    finally { setEnviando(false); }
  }

  // O arquivo/área de transferência: o título, o aviso e um código por linha
  const textoDosCodigos = (codigos: string[]) =>
    [TITULO_DOS_CODIGOS, "Cada código entra uma vez.", "", ...codigos, ""].join("\n");

  async function copiar(codigos: string[]) {
    try { await navigator.clipboard.writeText(textoDosCodigos(codigos)); toast("Códigos copiados."); }
    catch { toast("Não foi possível copiar. Use “Baixar”.", "erro"); }
  }

  function baixar(codigos: string[]) {
    const url = URL.createObjectURL(new Blob([textoDosCodigos(codigos)], { type: "text/plain;charset=utf-8" }));
    const a = document.createElement("a");
    a.href = url; a.download = "frivo-codigos-de-recuperacao.txt";
    document.body.appendChild(a); a.click(); a.remove();
    URL.revokeObjectURL(url);
  }

  if (falhaAoCarregar) return <ErroAoCarregar compacto oque="a verificação em duas etapas" onTentar={() => { setFalhaAoCarregar(false); setTentativa((n) => n + 1); }} />;
  if (!estado) return <p className="text-sm text-ink-muted">Carregando…</p>;

  const tituloModal = !etapa ? "" : etapa.tipo === "senha" ? TITULOS[etapa.acao] : etapa.tipo === "qr" ? TITULOS.iniciar : "Códigos de recuperação";

  return (
    <>
      <div className="flex flex-col sm:flex-row sm:items-start gap-3 sm:justify-between" data-dois-fatores={estado.ativo ? "ligada" : "desligada"}>
        <div className="flex items-start gap-3">
          {estado.ativo
            ? <ShieldCheck className="w-5 h-5 text-ok shrink-0 mt-0.5" aria-hidden />
            : <ShieldOff className="w-5 h-5 text-ink-muted shrink-0 mt-0.5" aria-hidden />}
          <div className="text-sm">
            {estado.ativo ? (
              <>
                <p className="text-ink font-medium">Ligada desde {formatarData(estado.ativadoEm!)}.</p>
                {estado.exigido && <p className="text-xs text-ink-muted mt-0.5" data-2fa-exigida>Exigida pelo seu perfil de acesso.</p>}
                <p className="text-xs text-ink-muted mt-0.5" data-codigos-restantes>
                  {estado.codigosRestantes === 0
                    ? "Nenhum código de recuperação sobrando: gere códigos novos."
                    : `${estado.codigosRestantes} ${estado.codigosRestantes === 1 ? "código de recuperação ainda não usado" : "códigos de recuperação ainda não usados"}.`}
                </p>
              </>
            ) : (
              <>
                <p className="text-ink font-medium">Desligada.</p>
                <p className="text-xs text-ink-muted mt-0.5">Ligada, quem descobrir a sua senha ainda não entra sem o código do seu celular.</p>
              </>
            )}
          </div>
        </div>
        <div className="flex flex-wrap gap-2 sm:shrink-0">
          {estado.ativo ? (
            <>
              <Button type="button" variant="outline" onClick={() => abrir("codigos")} data-novos-codigos>Gerar novos códigos</Button>
              {!estado.exigido && <Button type="button" variant="outline" onClick={() => abrir("desativar")} data-desativar-2fa>Desativar a verificação</Button>}
            </>
          ) : (
            <Button type="button" variant="primary" onClick={() => abrir("iniciar")} data-ativar-2fa>Ativar</Button>
          )}
        </div>
      </div>

      <Modal aberto={!!etapa} onFechar={etapa?.tipo === "codigos" ? () => { setEtapa(null); aoConcluir?.(); } : fechar} titulo={tituloModal} tamanho="md">
        <ErrosDoFormulario valor={erros}>
          {etapa?.tipo === "senha" && (
            <form ref={erros.ref} noValidate onSubmit={(e) => { e.preventDefault(); void enviarSenha(etapa.acao); }} className="space-y-4" data-etapa-2fa="senha">
              <ResumoDeErros className="py-2.5 px-3" />
              <p className="text-sm text-ink-muted">
                {etapa.acao === "desativar"
                  ? "Desativada, o login volta a pedir só a senha."
                  : etapa.acao === "codigos"
                    ? "Os códigos de recuperação antigos deixam de valer."
                    : <>Precisa de um aplicativo autenticador no celular. <Dica rotulo="Aplicativos autenticadores" texto="Google Authenticator, Microsoft Authenticator, Authy ou 1Password." /></>}
              </p>
              <FormField label="Sua senha" required name="senha">
                <Input type="password" value={senha} onChange={(e) => setSenha(e.target.value)} autoComplete="current-password" autoFocus />
              </FormField>
              <div className="flex justify-end gap-2">
                <Button type="button" variant="ghost" onClick={fechar}>Cancelar</Button>
                <Button type="submit" variant={etapa.acao === "desativar" ? "danger" : "primary"} loading={enviando}>
                  {etapa.acao === "desativar" ? "Desativar" : "Continuar"}
                </Button>
              </div>
            </form>
          )}

          {etapa?.tipo === "qr" && (
            <form ref={erros.ref} noValidate onSubmit={(e) => { e.preventDefault(); void confirmar(); }} className="space-y-4" data-etapa-2fa="qr">
              <ResumoDeErros className="py-2.5 px-3" />
              <ol className="text-sm text-ink space-y-1 list-decimal pl-5">
                <li>Abra o aplicativo autenticador e escolha adicionar uma conta.</li>
                <li>Leia o QR code abaixo com a câmera do aplicativo.</li>
                <li>Digite o código de 6 números que o aplicativo mostrar.</li>
              </ol>
              <div className="flex justify-center">
                {/* eslint-disable-next-line @next/next/no-img-element -- data URL gerado no servidor */}
                <img src={etapa.qrCode} alt="QR code para o aplicativo autenticador" width={200} height={200} className="rounded-lg border border-surface-border bg-white p-2" data-qr-2fa />
              </div>
              <div className="text-xs text-ink-muted text-center">
                Não consegue ler? Digite esta chave no aplicativo:
                <p className="font-mono text-sm text-ink mt-1 break-normal select-all" data-chave-2fa>{etapa.segredo}</p>
              </div>
              <FormField label="Código do aplicativo" required name="codigo">
                <Input value={codigo} onChange={(e) => setCodigo(e.target.value)} inputMode="numeric" autoComplete="one-time-code" maxLength={7} placeholder="000000" className="font-mono tracking-widest text-base" />
              </FormField>
              <div className="flex justify-end gap-2">
                <Button type="button" variant="ghost" onClick={fechar}>Cancelar</Button>
                <Button type="submit" variant="primary" loading={enviando} data-confirmar-2fa>Ativar</Button>
              </div>
            </form>
          )}

          {etapa?.tipo === "codigos" && (
            <div className="space-y-4" data-etapa-2fa="codigos">
              <p className="text-sm text-ink">
                Guarde estes códigos num lugar seguro: eles não aparecem de novo.{" "}
                <Dica rotulo="Sobre os códigos de recuperação" texto="Se o celular se perder, cada código entra no lugar do código do aplicativo, uma vez só." />
              </p>
              <ul className="grid grid-cols-2 gap-2 font-mono text-sm text-ink bg-surface-alt rounded-lg p-3" data-lista-codigos>
                {etapa.codigos.map((c) => <li key={c}>{c}</li>)}
              </ul>
              <div className="flex flex-wrap justify-end gap-2">
                <Button type="button" variant="outline" onClick={() => void copiar(etapa.codigos)}><Copy className="w-4 h-4" aria-hidden /> Copiar</Button>
                <Button type="button" variant="outline" onClick={() => baixar(etapa.codigos)}><Download className="w-4 h-4" aria-hidden /> Baixar</Button>
                <Button type="button" variant="primary" onClick={() => { setEtapa(null); aoConcluir?.(); }} data-guardei>Códigos guardados</Button>
              </div>
            </div>
          )}
        </ErrosDoFormulario>
      </Modal>
    </>
  );
}
