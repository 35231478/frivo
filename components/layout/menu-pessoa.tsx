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
 * O nome da pessoa no alto à direita abre um menu, em qualquer tela (como no Conta Azul): Configurações, numa gaveta
 * sobre a tela atual, e Gerenciar perfil. Quem não abre nenhuma configuração só vê o perfil.
 */
export function MenuPessoa({ nome, email, avatarUrl }: { nome?: string | null; email?: string | null; avatarUrl?: string | null }) {
  const [configAberta, setConfigAberta] = useState(false);
  const { permissoes, role } = usePermissoes();
  const { desligados } = useModulos();
  const secoes = useMemo(() => secoesAbertas(permissoes, role, new Set(desligados)), [permissoes, role, desligados]);
  return (
    <>
      <MenuAcoes rotulo="Menu do usuário" largura="min-w-52" dadosGatilho={{ "data-acao": "menu-pessoa" }}
        classeGatilho="flex items-center gap-2.5 rounded-lg px-1.5 py-1 -mx-1.5 -my-1 hover:bg-surface-alt text-left"
        gatilho={<>
          <span className="text-right hidden sm:block">
            <span className="block text-sm font-semibold text-ink leading-tight">{nome}</span>
            <span className="block text-xs text-ink-muted leading-tight">{email}</span>
          </span>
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
