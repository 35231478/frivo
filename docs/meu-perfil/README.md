# Meu perfil (aba Conta) compacto (16/12)

Anotação do Edione: "aba Conta: o bloco do usuário ocupa espaço demais e repete nome e e-mail da lateral".

- No painel (/perfil, aberto por "Gerenciar perfil" no menu do usuário), o topo agora é só o título "Meu perfil" e a
  linha do perfil de acesso ("Administrador · Polar Climatização").
- Saíram do topo a foto grande, o nome e o e-mail: o menu lateral já mostra os três. A foto continua sendo trocada
  no bloco Dados pessoais ("Enviar foto" / "Trocar foto"), com o mesmo seletor de arquivo.
- O app do técnico usa a mesma tela e continua com o topo completo, porque lá não há menu lateral.
- Código: `components/perfil/perfil-client.tsx` (opção `cabecalhoCompacto`) e `app/(dashboard)/perfil/page.tsx`.
- Teste: `tests/unit/comissoes-ui.test.ts`, bloco "Meu perfil no painel — topo compacto".

Prints: `prints/perfil-1366.png`, `prints/perfil-1920.png`.
