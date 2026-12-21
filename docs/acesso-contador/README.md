# Acesso e contador

Pedido do Edione (21/12): a Termofrio começa a usar o Frivo em fevereiro, e esta frente fecha as lacunas de acesso
e contador em relação ao Conta Azul. Regras de sempre: multiempresa, isolamento por `empresaId`, permissão, cada botão
funcionando, prints 390 e 1440 antes/depois, SQL só aditivo e avisado no PR (o Edione aplica), não mexer no boleto
Inter.

## Plano em PRs

Cada PR é pequeno, sai do `master` e não depende de outro PR aberto. Exceção: o PR 2 precisa das colunas do PR 1 em
produção.

| PR | O que entrega | SQL |
|----|---------------|-----|
| 1 | **Verificação em duas etapas (2FA) pessoal.** Meu perfil > Segurança: ativar com a senha, QR code (e a chave para digitar), confirmar com o 1º código, 10 códigos de recuperação (copiar/baixar), gerar novos, desativar com a senha. O login pede o código do aplicativo (ou um código de recuperação) depois da senha. | 4 colunas em `usuarios` |
| 2 | **Exigir 2FA por perfil de acesso.** Em Configurações > Perfis de acesso, a chave "Exigir verificação em duas etapas". Quem é desse perfil e ainda não ativou entra e cai numa tela que só deixa ativar (mesmo padrão da troca de senha obrigatória). O admin zera o 2FA de quem perdeu o celular, com registro na auditoria. | 1 coluna em `perfis_acesso` |
| 3 | **Perfil Contador.** Somente leitura em financeiro e fiscal: contas a pagar e a receber, extrato, DRE, relatórios, notas emitidas e recebidas e os XML. Sem OS, sem detalhe de cliente, sem configurações. As APIs de gravação recusam; o menu mostra só o que ele pode ver. | Valor novo no enum do tipo de perfil |
| 4 | **Convite do contador.** Configurações > Contador: convidar por e-mail (no máximo 2 contadores ativos por empresa), ver quem está ativo e quem está pendente, reenviar e revogar. Revogado, perde a sessão na hora. | Nenhum previsto (usa o convite de acesso que já existe) |
| 5 | **Pacote do contador: manual.** Configurações > Contador > Pacote mensal: escolher o mês e "Enviar agora". O ZIP leva o XML e o PDF das NFS-e e das NF-e emitidas e recebidas, a DRE e a relação de contas a receber e a pagar do mês. Vai por e-mail para os contadores, com histórico de envios (quando, para quem, quantas notas, se deu certo). ZIP grande vai como link com validade em vez de anexo. | 1 tabela de envios |
| 6 | **Pacote do contador: automático.** Dia do mês escolhido (1 a 28), envio sozinho do mês anterior pelo cron diário, no mesmo histórico. | 1 coluna de configuração |
| 7 | **Agendador de relatórios: cadastro e envio manual.** Escolher os relatórios, a frequência (diária, semanal, mensal), os destinatários e o formato (PDF ou planilha). "Enviar agora" e histórico. | 2 tabelas (agendamentos e envios) |
| 8 | **Agendador de relatórios: automático.** O cron diário envia o que está na hora, sem repetir no mesmo período. | Nenhum previsto |

## PR 1: verificação em duas etapas

- **Padrão:** TOTP (RFC 6238), SHA-1, 6 números a cada 30 s, o que todo aplicativo autenticador entende (Google
  Authenticator, Microsoft Authenticator, Authy, 1Password).
- **Segredo:** 160 bits, guardado criptografado (AES-256-GCM, `lib/crypto`).
- **Códigos de recuperação:** guardados só como hash (SHA-256). Cada um vale uma vez.
- **Ativação em dois passos:** o QR code sai depois da senha, mas o login só passa a pedir o código depois que a pessoa
  digita o 1º código do aplicativo. Fechar a janela no meio não tranca ninguém do lado de fora.
- **Login:** e-mail e senha certos, com 2FA ligado: o formulário passa para a etapa do código, sem criar sessão.
  - Essa etapa não conta como erro de senha. Um código errado conta, no mesmo limite do login (5 por e-mail em 15 min).
  - O mesmo código não entra duas vezes (guarda o último passo aceito).
  - Aceita um passo de 30 s para cada lado, para o celular com o relógio um pouco fora.
- **Meu perfil:** ativar, gerar novos códigos e desativar pedem a senha. 5 erros (senha ou código) param por 15 min.
- **Quem vê:** todo usuário do app principal, no escritório e no app do colaborador (é o mesmo Meu perfil). O portal
  do cliente fica como está, e não existe portal do parceiro no código.
- **Ninguém é obrigado neste PR.** A obrigatoriedade por perfil vem no PR 2.

Prints (dados de demonstração do QA local): `docs/acesso-contador/prints/`.
