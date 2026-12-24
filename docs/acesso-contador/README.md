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

## PR 2: exigir a verificação em duas etapas por perfil

- **Onde:** Configurações > Perfis de acesso > editar o perfil > caixa "Exigir verificação em duas etapas". Começa
  desligada em todos os perfis (o SQL não liga nada).
- **Quem ainda não ligou:** entra só com a senha e vai para `/ativar-dois-fatores`, que tem o mesmo passo a passo de Meu
  perfil (senha, QR code, 1º código, códigos de recuperação) e o botão Sair. Enquanto não liga, as páginas levam para lá
  e as APIs respondem 403 com a mensagem; o middleware decide pelo cookie, como na troca de senha obrigatória.
- **Quem já estava logado:** o administrador liga a exigência e a sessão de quem tem o perfil e não ligou o 2FA acaba no
  pedido seguinte. O login mostra "O seu perfil de acesso passou a exigir a verificação em duas etapas. Entre de novo
  para ligar." Encerrar é o caminho seguro porque o middleware só lê o cookie: com o cookie antigo, as APIs passariam.
- **Ligou:** a rota regrava o cookie desta sessão sem a marca e a pessoa segue para o Início.
- **Desligar:** com o perfil exigindo, Meu perfil não mostra "Desativar" e a rota recusa (403).
- **Administrador:** usuário sem perfil (papel Administrador) não tem a exigência, porque ela é do perfil.
- **Perdeu o celular:** Configurações > Usuários > Acesso mostra se está ligada (desde quando) e o botão "Zerar (perdeu o
  celular)", com confirmação. Apaga o segredo e os códigos de recuperação e grava quem zerou e quando (aparece na mesma
  tela). Mesmas travas do convite: permissão de gerenciar Configurações, mesma empresa, não a própria conta, e só quem
  tem todos os acessos da pessoa. Se o perfil exige, a sessão da pessoa acaba e ela liga de novo no celular novo.

Prints (dados de demonstração do QA local): `docs/acesso-contador/prints/`.

## PR 4: convite do contador

- **Onde:** Configurações > Usuários e acesso > Contador (cartão novo, com a mesma permissão de Usuários: gerenciar
  Configurações). Mostra "X de 2 contadores com acesso", a lista (ativo ou convite pendente/expirado, com o último acesso
  ou quem convidou e até quando vale) e o botão "Convidar contador".
- **Convidar:** nome e e-mail. Cria o login com o perfil do tipo Contador e manda o convite de acesso de sempre (link de
  uso único, 72 h, só o hash fica no banco, nenhuma senha no e-mail). Se o e-mail da empresa não sai, a tela mostra o
  link para copiar ou mandar pelo WhatsApp. Se a empresa ainda não tem perfil Contador, o primeiro convite cria um
  ("Contador", somente leitura, as permissões prontas do PR 3).
- **Limite:** no máximo 2 contadores com login ativo por empresa (convite pendente conta; revogado não). Dois convites
  ao mesmo tempo na última vaga: só um passa (trava por empresa na transação). O limite vale também em Configurações >
  Usuários, ao dar o perfil Contador a alguém ou reativar um contador.
- **Recusas:** e-mail que já é login de outra empresa (o e-mail de login é único no Frivo), login desta empresa com
  outro perfil, contador que já tem acesso (use Reenviar), e quem convida sem ter os acessos do perfil Contador (a mesma
  trava de Usuários).
- **Reenviar:** só para quem ainda não criou a senha; o convite anterior para de valer.
- **Revogar:** com confirmação. O login fica inativo e os convites abertos param de valer; a sessão aberta cai na
  requisição seguinte. Nada é apagado: a pessoa sai da lista e continua em Usuários como inativa. Convidar o mesmo
  e-mail de novo devolve o acesso (com convite, se ainda não tinha senha).
- **SQL:** nenhum.

Prints (dados de demonstração do QA local): `docs/acesso-contador/prints/contador-convite-*`.

## PR 5: pacote mensal do contador (Enviar agora)

- **Onde:** Configurações > Usuários e acesso > Contador, cartão "Pacote mensal", abaixo dos acessos. Aparece para quem
  gerencia Configurações e tem todos os acessos do perfil Contador (quem não vê o financeiro e o fiscal não monta o
  pacote deles). As rotas repetem as duas travas; o próprio contador recebe 403.
- **Mês:** o mês atual e os 12 anteriores; abre no mês que acabou de fechar. Mês futuro é recusado.
- **O ZIP** (`pacote-contador-AAAA-MM.zip`):
  - `notas-emitidas/nfse/`: XML e PDF de cada NFS-e autorizada no mês (a cancelada com `-cancelada` no nome), baixados
    do PlugNotas na hora;
  - `notas-recebidas/nfe/`: as NF-e importadas em Compras (XML e DANFE simplificada) e as da busca automática (XML),
    sem repetir a mesma chave;
  - `notas-recebidas/nfse/`: XML guardado e PDF do PlugNotas;
  - `relatorios/`: DRE do mês (competência) e a relação de contas a receber e a pagar do mês (competência), em PDF e
    planilha;
  - `LEIA-ME.txt`: o mês, as pastas com as contagens e o que ficou de fora.
  - O mês é o de Brasília (uma nota das 23h30 do último dia, no horário de Brasília, fica no mês).
  - `notas-emitidas/nfe/`: XML e DANFE de cada NF-e de produto de produção; a cancelada leva o XML do cancelamento;
  - `notas-emitidas/canceladas-no-mes/`: a nota de mês anterior cancelada neste mês (o pacote do mês dela já foi).
- **Antes de enviar:** a confirmação repete o que falta no mês: nota sem autorização, em homologação ou emitida fora do
  Frivo, despesa sem comprovante, conta sem categoria, nota recebida sem XML e movimento sem conciliar.
  Também: fatura do mês sem NFS-e, mensalidade recebida antes do faturamento cuja nota automática não saiu, e mês reaberto
  depois do último envio (o contador ficou com a versão anterior).
- **Ficou de fora:** um arquivo que o PlugNotas não devolve não impede o pacote: entra na lista do LEIA-ME e no
  histórico ("Um arquivo ficou de fora").
- **Enviar agora:** com confirmação. Um e-mail para cada contador com login ativo (convite pendente incluído), com o
  modelo novo "Pacote mensal do contador" (editável em Configurações > E-mail). Até 10 MB o ZIP vai anexo; acima disso
  vai um botão com link de 7 dias (só o hash do token fica no banco; o link monta o ZIP de novo na hora, então reflete
  as notas daquele momento; 20 tentativas por hora por IP). Sem contador ou sem o e-mail da empresa configurado, o botão
  fica desligado e a tela diz por quê.
- **Baixar ZIP:** o mesmo ZIP, direto no navegador, sem enviar.
- **Histórico:** os 12 últimos envios: mês, situação (Enviado, Enviado em parte, Não enviado), quando e por quem,
  quantas notas, tamanho e se foi anexo ou link (e até quando), para quem, e o motivo de quem não recebeu.
- **SQL (aditivo):** `prisma/sql/2027-06-29_pacote_contador.sql` cria a tabela `pacotes_contador_envios` (as colunas
  `automatico` e `chave_automatica` já ficam para o envio automático do PR 6).

Prints (dados de demonstração do QA local): `docs/acesso-contador/prints/pacote-contador-*`.

### Decisão do Edione (22/12): perfil Contador exige a verificação em duas etapas

- O perfil Contador que nasce no primeiro convite já exige a verificação em duas etapas. O contador cria a senha pelo
  link, entra e cai na tela de ligar o código do celular (o fluxo do PR 2). A rota das duas etapas é da própria conta,
  liberada no somente leitura; as gravações do financeiro continuam recusadas.
- Em Configurações > Perfis de acesso, um perfil novo do tipo Contador já abre com a caixa "Exigir verificação em duas
  etapas" marcada (dá para desmarcar).
- Vale só para o perfil criado daqui em diante. O perfil Contador que a empresa já tem fica como está; o convite usa
  esse perfil sem ligar nada nele.
- A tela do convite diz "No primeiro acesso, ele também liga a verificação em duas etapas" só quando o perfil da
  empresa exige (ou quando ainda não existe e vai nascer exigindo).
- O limite de 2 contadores por empresa continua (PR 4).
- SQL: nenhum (a coluna `exigir_dois_fatores` é do PR 2).

Prints: `docs/acesso-contador/prints/contador-2fa-*`.
