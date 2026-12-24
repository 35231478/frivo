"use client";

import { useMemo, useState } from "react";
import { ChevronDown, Settings, UserCog } from "lucide-react";
import { AvatarTecnico } from "@/components/ui/avatar-tecnico";
import { ItemMenu, MenuAcoes } from "@/components/ui/menu-acoes";
import { GavetaConfiguracoes } from "@/components/layout/gaveta-configuracoes";
import { useModulos } from "@/components/providers/modulos-provider";
import { usePermissoes } from "@/components/providers/permissoes-provider";
import { secoesAbertas } from "@/lib/navegacao/configuracoes-modulo";

/**
 * O alto à direita, em qualquer tela (como no Conta Azul): o nome com o link Configurações embaixo, que abre a gaveta
 * sobre a tela atual, e o menu da foto, com Configurações e Gerenciar perfil. Quem não abre nenhuma configuração só vê o perfil.
 */
export function MenuPessoa({ nome, email, avatarUrl }: { nome?: string | null; email?: string | null; avatarUrl?: string | null }) {
  const [configAberta, setConfigAberta] = useState(false);
  const { permissoes, role } = usePermissoes();
  const { desligados } = useModulos();
  const secoes = useMemo(() => secoesAbertas(permissoes, role, new Set(desligados)), [permissoes, role, desligados]);
  return (
    <>
      {/* Como no Conta Azul: o link fica à vista embaixo do nome, em qualquer tela; no celular, dentro do menu */}
      <span className="hidden sm:flex flex-col items-end leading-tight">
        <span className="text-sm font-semibold text-ink whitespace-nowrap" title={email ?? undefined}>{nome}</span>
        {secoes.length > 0
          ? <button type="button" onClick={() => setConfigAberta(true)} className="text-xs text-primary-600 hover:underline whitespace-nowrap" data-abrir-configuracoes>Configurações</button>
          : <span className="text-xs text-ink-muted">{email}</span>}
      </span>
      <MenuAcoes rotulo="Menu do usuário" largura="min-w-52" dadosGatilho={{ "data-acao": "menu-pessoa" }}
        classeGatilho="flex items-center gap-2.5 rounded-lg px-1.5 py-1 -mx-1.5 -my-1 hover:bg-surface-alt text-left"
        gatilho={<>
          <AvatarTecnico nome={nome} fotoUrl={avatarUrl} size={36} title="" />
          <ChevronDown className="w-4 h-4 text-ink-muted max-sm:hidden" aria-hidden />
        </>}>
        {(fechar) => <>
          {secoes.length > 0 && <ItemMenu id="configuracoes" icone={Settings} onClick={() => { fechar(); setConfigAberta(true); }}>Configurações</ItemMenu>}
          <ItemMenu id="perfil" icone={UserCog} href="/perfil" onClick={fechar}>Gerenciar perfil</ItemMenu>
        </>}
      </MenuAcoes>
      <GavetaConfiguracoes aberto={configAberta} onFechar={() => setConfigAberta(false)} secoes={secoes} />
    </>
  );
}
