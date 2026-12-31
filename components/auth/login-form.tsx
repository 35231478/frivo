"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { useRouter, useSearchParams } from "next/navigation";
import { loginSchema, type LoginInput } from "@/lib/validations";
import { AlertCircle, ArrowLeft, Eye, EyeOff, Loader2, LogIn, ShieldCheck } from "lucide-react";
import { MSG_SESSAO_EXPIRADA } from "@/lib/acesso/sem-sessao";
import { ROTA_INICIO } from "@/lib/inicio/rota";
import { entrarComSenha } from "@/lib/acesso/entrar";
import { PRAZO_BUSCA_MS } from "@/lib/tecnico/buscar-com-prazo";
import { CHAVE_EMAIL_DO_LOGIN } from "@/lib/acesso/senha";
import { FormField } from "@/components/ui/form-field";
import { Input } from "@/components/ui/input";
import { ErrosDoFormulario, ResumoDeErros, useErrosDoFormulario } from "@/components/ui/formulario-erros";

const CHAVE_LEMBRAR = "frivo:manter-conectado";
/** Verificação em duas etapas (lib/auth): a senha está certa e falta o código; o código não confere */
export const CODIGO_2FA_NECESSARIO = "2fa";
export const CODIGO_2FA_INVALIDO = "2fa-invalido";

/** Só caminho LOCAL ("/..." e não "//..."): callbackUrl=https://evil não leva ninguém para fora (S7). Sem destino: a
 * tela inicial da pessoa (/inicio, lib/inicio). */
export function destinoPosLogin(callbackUrl: string | null | undefined): string {
  const v = callbackUrl ?? "";
  return v.startsWith("/") && !v.startsWith("//") ? v : ROTA_INICIO;
}

/** Erro do login: senha errada (genérico, não diz se o e-mail existe) ou bloqueio por excesso de tentativas. */
export function mensagemErroLogin(code: string | undefined): string {
  const minutos = /^bloqueado-(\d+)$/.exec(code ?? "")?.[1];
  if (minutos) return `Muitas tentativas. Aguarde ${minutos} min e tente de novo, ou use “Esqueci minha senha”.`;
  if (code === CODIGO_2FA_INVALIDO) return "Código inválido. Use o código atual do aplicativo ou um código de recuperação não usado.";
  return "E-mail ou senha inválidos. Confira os dois e tente de novo.";
}

/** O login depois de o técnico entrar em outro aparelho (lib/sessao-ativa › motivoDoEncerramento) */
export const MSG_OUTRO_APARELHO = "Sua sessão foi encerrada porque esta conta entrou em outro aparelho.";
/** O perfil passou a exigir a verificação em duas etapas (lib/acesso/dois-fatores-obrigatorio): entrando, a pessoa liga */
export const MSG_DOIS_FATORES_EXIGIDO = "O seu perfil de acesso passou a exigir a verificação em duas etapas. Entre de novo para ligar.";

/**
 * `emailFixo` + `aoEntrar`: a entrada por cima de uma tela aberta (components/acesso/entrar-de-novo): a mesma pessoa, sem
 * sair da página nem os avisos do endereço
 */
export function LoginForm({ emailFixo, aoEntrar }: { emailFixo?: string; aoEntrar?: () => void | Promise<void> } = {}) {
  const router = useRouter();
  const doEndereco = useSearchParams();
  // Por cima de outra tela, o endereço é o dela: nada dele fala da entrada
  const searchParams = aoEntrar ? new URLSearchParams() : doEndereco;
  const callbackUrl = destinoPosLogin(searchParams.get("callbackUrl"));
  // Vindo de /sessao-encerrada: o acesso foi encerrado (usuário/empresa inativados ou sessão inválida)
  const sessaoEncerrada = searchParams.get("sessao") === "encerrada";
  // App de campo com "apenas um dispositivo ativo": entrou em outro aparelho e este caiu (só dentro do aviso acima)
  const outroAparelho = searchParams.get("motivo") === "outro-aparelho";
  const doisFatoresExigido = searchParams.get("motivo") === "dois-fatores";
  // O perfil da pessoa mudou para um somente leitura (o Contador) depois do login (lib/sessao-ativa)
  const contaEncerrando = searchParams.get("motivo") === "conta-encerrando";
  const acessoMudouNoCadastro = searchParams.get("motivo") === "acesso-mudou";
  // App do técnico que perdeu a sessão (lib/acesso/sem-sessao): o que estava no aparelho continua guardado
  const expirou = searchParams.get("motivo") === "expirou";
  // Vindo de /definir-senha (convite): senha criada, é só entrar
  const senhaDefinida = searchParams.get("senha") === "definida";
  const [mostrarSenha, setMostrarSenha] = useState(false);
  // "Manter conectado": desmarcado por padrão; o aparelho lembra a última escolha
  const [lembrar, setLembrar] = useState(false);
  useEffect(() => { try { setLembrar(localStorage.getItem(CHAVE_LEMBRAR) === "1"); } catch { /* sem storage */ } }, []);

  // Entrou e a próxima tela ainda está baixando: o botão segue em "Entrando..." (no 3G são segundos)
  const [abrindo, setAbrindo] = useState(false);
  // (a rede pode cair bem ali: depois do prazo o botão volta)
  useEffect(() => { if (!abrindo) return; const t = setTimeout(() => setAbrindo(false), PRAZO_BUSCA_MS); return () => clearTimeout(t); }, [abrindo]);

  const {
    register,
    handleSubmit,
    setValue,
    formState: { errors, isSubmitting: enviando },
  } = useForm<LoginInput>({ resolver: zodResolver(loginSchema), defaultValues: { email: emailFixo ?? "" }, shouldFocusError: false });
  const isSubmitting = enviando || abrindo;
  useEffect(() => {
    if (!senhaDefinida) return;
    try {
      const email = sessionStorage.getItem(CHAVE_EMAIL_DO_LOGIN);
      if (email) setValue("email", email);
      sessionStorage.removeItem(CHAVE_EMAIL_DO_LOGIN);
    } catch { /* sem storage */ }
  }, [senhaDefinida, setValue]);
  // ERRO NO CAMPO: o e-mail/senha mal digitados ficam no campo; e-mail ou senha errados (o servidor não diz qual,
  // para não revelar se a conta existe) e o bloqueio ficam na faixa do topo
  const erros = useErrosDoFormulario({ rhf: errors });
  const erro = erros.geral ?? "";
  // 2ª etapa (verificação em duas etapas): o e-mail e a senha já conferidos ficam só aqui, na memória da tela
  const [segundaEtapa, setSegundaEtapa] = useState<{ email: string; senha: string } | null>(null);
  const [codigo, setCodigo] = useState("");
  const [comRecuperacao, setComRecuperacao] = useState(false);
  const [conferindoCodigo, setConferindoCodigo] = useState(false);
  const errosCodigo = useErrosDoFormulario({});

  const onSubmit = async (data: LoginInput) => {
    erros.limparTudo();
    try { localStorage.setItem(CHAVE_LEMBRAR, lembrar ? "1" : "0"); } catch { /* sem storage */ }
    // Sem conexão: fica nesta tela, com o que foi digitado (antes, a página ia para a tela de erro do navegador)
    const resultado = await entrarComSenha({ email: data.email, senha: data.senha, lembrar: lembrar ? "true" : "false" }).catch(() => null);
    if (!resultado) { erros.definirGeral("Sem conexão. Tente de novo."); return; }

    if (resultado?.error && resultado.code === CODIGO_2FA_NECESSARIO) {
      setSegundaEtapa({ email: data.email, senha: data.senha });
      setCodigo(""); setComRecuperacao(false);
      errosCodigo.limparTudo();
      return;
    }
    if (resultado?.error) {
      erros.definirGeral(mensagemErroLogin(resultado.code));
      return;
    }

    if (aoEntrar) { await aoEntrar(); return; }
    setAbrindo(true);
    router.push(callbackUrl);
    router.refresh();
  };

  const enviarCodigo = async () => {
    if (!segundaEtapa) return;
    if (!errosCodigo.validar(!codigo.trim() ? { codigo: comRecuperacao ? "Digite um código de recuperação." : "Digite o código de 6 números do aplicativo." } : {})) return;
    setConferindoCodigo(true);
    try {
      const resultado = await entrarComSenha({
        email: segundaEtapa.email,
        senha: segundaEtapa.senha,
        codigo: codigo.trim(),
        lembrar: lembrar ? "true" : "false",
      });
      if (resultado?.error) {
        errosCodigo.definirGeral(mensagemErroLogin(resultado.code));
        errosCodigo.focar();
        return;
      }
      if (aoEntrar) { await aoEntrar(); return; }
      router.push(callbackUrl);
      router.refresh();
    } catch { errosCodigo.definirGeral("Sem conexão. Tente de novo."); errosCodigo.focar(); }
    finally { setConferindoCodigo(false); }
  };

  const voltarParaSenha = () => {
    setSegundaEtapa(null); setCodigo(""); setComRecuperacao(false);
    errosCodigo.limparTudo();
  };

  if (segundaEtapa) {
    return (
      <ErrosDoFormulario valor={errosCodigo}>
      <form ref={errosCodigo.ref} method="post" onSubmit={(e) => { e.preventDefault(); void enviarCodigo(); }} className="space-y-5" noValidate data-segunda-etapa>
        <div className="flex items-start gap-3">
          <ShieldCheck className="w-6 h-6 text-primary-600 shrink-0 mt-0.5" aria-hidden />
          <div>
            <h2 className="text-base font-semibold text-ink">Verificação em duas etapas</h2>
            <p className="text-sm text-ink-muted mt-0.5">
              {comRecuperacao
                ? "Digite um dos códigos de recuperação guardados na ativação. Cada um entra uma vez."
                : "Abra o aplicativo autenticador do celular e digite o código de 6 números do Frivo."}
            </p>
          </div>
        </div>

        <ResumoDeErros className="py-2.5 px-3" />

        <FormField label={comRecuperacao ? "Código de recuperação" : "Código do aplicativo"} name="codigo">
          <Input
            value={codigo}
            onChange={(e) => setCodigo(e.target.value)}
            inputMode={comRecuperacao ? "text" : "numeric"}
            autoComplete="one-time-code"
            autoCapitalize="off"
            autoFocus
            maxLength={comRecuperacao ? 14 : 7}
            placeholder={comRecuperacao ? "xxxxx-xxxxx" : "000000"}
            className="min-h-[44px] text-base font-mono tracking-widest disabled:opacity-50"
            disabled={conferindoCodigo}
          />
        </FormField>

        <button
          type="button"
          onClick={() => { setComRecuperacao((v) => !v); setCodigo(""); errosCodigo.limparTudo(); }}
          className="inline-flex items-center min-h-[44px] text-sm font-semibold text-primary-600 hover:text-primary-700 hover:underline"
          data-usar-recuperacao
        >
          {comRecuperacao ? "Usar o código do aplicativo" : "Perdeu o celular? Usar um código de recuperação"}
        </button>

        <button
          type="submit"
          disabled={conferindoCodigo}
          className="w-full bg-acento hover:bg-acento-hover text-white font-semibold py-3 rounded-lg text-sm transition-colors disabled:opacity-60 flex items-center justify-center gap-2 focus:outline-none focus-visible:ring-4 focus-visible:ring-acento/30"
        >
          {conferindoCodigo ? <><Loader2 className="w-4 h-4 animate-spin" /> Conferindo...</> : <><LogIn className="w-4 h-4" /> Entrar</>}
        </button>

        <button
          type="button"
          onClick={voltarParaSenha}
          className="w-full inline-flex items-center justify-center gap-1.5 min-h-[44px] text-sm font-semibold text-ink-muted hover:text-ink"
          data-voltar-senha
        >
          <ArrowLeft className="w-4 h-4" aria-hidden /> Voltar
        </button>
      </form>
      </ErrosDoFormulario>
    );
  }

  // method="post": antes de o JavaScript carregar, o navegador envia sozinho, e no padrão (get) a senha iria no endereço
  return (
    <ErrosDoFormulario valor={erros}>
    <form ref={erros.ref} method="post" onSubmit={handleSubmit(onSubmit, () => erros.focar())} className="space-y-5" noValidate>
      {senhaDefinida && !erro && (
        <div className="bg-ok-claro border border-ok/20 text-ok-texto text-sm rounded-lg px-3 py-2.5 flex items-center gap-2" role="status">
          <AlertCircle className="w-4 h-4 shrink-0" />
          Senha definida. Entre com o e-mail e a nova senha.
        </div>
      )}

      {sessaoEncerrada && !erro && (
        <div className="bg-atencao-claro border border-atencao/20 text-atencao-texto text-sm rounded-lg px-3 py-2.5 flex items-center gap-2" role="status">
          <AlertCircle className="w-4 h-4 shrink-0" />
          {outroAparelho ? MSG_OUTRO_APARELHO : contaEncerrando ? "A conta entrou em encerramento. Entre novamente para consultar ou reativar." : doisFatoresExigido ? MSG_DOIS_FATORES_EXIGIDO : acessoMudouNoCadastro ? "O seu acesso mudou. Entre novamente para continuar." : "Sua sessão foi encerrada. Entre novamente para continuar."}
        </div>
      )}

      {expirou && !sessaoEncerrada && !erro && (
        <div className="bg-atencao-claro border border-atencao/20 text-atencao-texto text-sm rounded-lg px-3 py-2.5 flex items-center gap-2" role="status" data-sessao-expirou>
          <AlertCircle className="w-4 h-4 shrink-0" />
          {MSG_SESSAO_EXPIRADA}
        </div>
      )}

      {/* A faixa do topo: e-mail ou senha errados / bloqueio (o que não é de um campo só) */}
      <ResumoDeErros className="py-2.5 px-3" />

      <FormField label="E-mail" name="email" formato="email">
        <Input
          {...register("email")}
          type="email"
          autoComplete="email"
          readOnly={!!emailFixo}
          placeholder="seu@email.com.br"
          className="min-h-[44px] text-base disabled:opacity-50"
          disabled={isSubmitting}
        />
      </FormField>

      <div className="relative">
        {/* O link fica na linha do rótulo, fora do campo (não entra no nome nem na mensagem de erro) */}
        <Link href="/esqueci-senha" target={aoEntrar ? "_blank" : undefined} className="absolute right-0 top-0 -mt-3 z-[1] inline-flex items-center min-h-[44px] text-sm font-semibold text-primary-600 hover:text-primary-700 hover:underline" data-esqueci-senha>
          Esqueci minha senha
        </Link>
        <FormField label="Senha" name="senha">
        <div className="relative">
          <Input
            {...register("senha")}
            type={mostrarSenha ? "text" : "password"}
            autoComplete="current-password"
            placeholder="••••••••"
            className="pr-12 min-h-[44px] text-base disabled:opacity-50"
            disabled={isSubmitting}
          />
          <button
            type="button"
            onClick={() => setMostrarSenha((v) => !v)}
            className="absolute right-0 top-1/2 -translate-y-1/2 w-11 h-11 inline-flex items-center justify-center text-ink-subtle hover:text-primary-600 transition-colors"
            aria-label={mostrarSenha ? "Esconder a senha" : "Mostrar a senha"}
            tabIndex={-1}
          >
            {mostrarSenha ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
          </button>
        </div>
        </FormField>
      </div>

      <label className="flex items-start gap-2.5 cursor-pointer select-none py-1" data-manter-conectado>
        <input
          type="checkbox"
          name="lembrar"
          checked={lembrar}
          onChange={(e) => setLembrar(e.target.checked)}
          disabled={isSubmitting}
          className="mt-0.5 w-5 h-5 rounded border-surface-border text-primary-600 focus:ring-primary-500/20"
        />
        <span className="text-sm text-ink">
          Manter conectado
          <span className="block text-xs text-ink-muted">
            {lembrar ? "Fica conectado por 30 dias neste aparelho." : "Sem marcar, a sessão vale por 1 dia (no app do colaborador, 30 dias). Não marque em computador compartilhado."}
          </span>
        </span>
      </label>

      <button
        type="submit"
        disabled={isSubmitting}
        className="w-full bg-acento hover:bg-acento-hover text-white font-semibold py-3 rounded-lg text-sm transition-colors disabled:opacity-60 flex items-center justify-center gap-2 focus:outline-none focus-visible:ring-4 focus-visible:ring-acento/30"
      >
        {isSubmitting ? (
          <>
            <Loader2 className="w-4 h-4 animate-spin" />
            Entrando...
          </>
        ) : (
          <>
            <LogIn className="w-4 h-4" />
            Entrar
          </>
        )}
      </button>
    </form>
    </ErrosDoFormulario>
  );
}
