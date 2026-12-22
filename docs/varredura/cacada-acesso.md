# Caçada de defeitos — Acesso: contador e verificação em duas etapas (22/12/2026)

Varredura do que entrou no perfil e convite do Contador e na verificação em duas etapas. Base de QA (`frivo_qa`, dados
fictícios da Polar Climatização); nada rodou no banco de produção. Prints em `prints/cacada-acesso/` (antes = master
3362b930, depois = este PR), 1440 e 390.

## Corrigidos neste PR

### A-1. Gerente sem financeiro pegava o link de senha do contador pelo "Reenviar convite"
- **Reproduzir:** usuário com Configurações › gerenciar e sem Financeiro → Configurações › Pessoas › Contador → convite
  pendente → **Reenviar convite**. O e-mail falha (ou não está configurado) e a tela mostra "Copiar link / Mandar pelo
  WhatsApp": o link de definir senha de quem vê todo o financeiro.
- **Causa:** o convidar já conferia se o perfil Contador passa dos acessos de quem convida; o reenviar não.
- **Correção:** o reenviar confere igual (403 com a mesma mensagem; nenhum convite novo, nenhum link).
- **Teste:** `contador-convite-pg` › "reenviar pede os acessos do perfil Contador…".
- **Prints:** `antes|depois-reenviar-convite-gerente-{1440,390}.png`.

### A-2. Contador (somente leitura) abria as telas de Nova receita, Nova despesa e Importar
- **Reproduzir:** entrar como contador → `/financeiro/contas-receber/nova` (ou `/contas-pagar/nova`, `/importar`). O
  formulário inteiro abria com **Salvar**; só a gravação dava 403 depois de preencher tudo.
- **Correção:** com somente leitura, as rotas de tela `…/nova`, `…/novo`, `…/importar` e `…/editar` vão para
  `/sem-permissao` (middleware). Na tela de Despesas de campo, Aprovar/Recusar e Antecipar reembolso somem para ele.
- **Teste:** `perfil-contador.test` › "as telas que só gravam (Nova, Novo, Importar, Editar) não abrem…".
- **Prints:** `antes|depois-contador-nova-receita-{1440,390}.png`.

### A-3. Perfil de acesso virando Contador furava o limite de 2 contadores
- **Reproduzir:** Configurações › Perfis de acesso → perfil com 2 usuários ativos → Tipo = Contador → Salvar. A empresa
  passava a ter 4 contadores com acesso (o limite só valia no convite).
- **Correção:** com a mesma trava do convite, recusa (409) quando os usuários do perfil passariam do limite, dizendo
  quantos usam o perfil. Renomear ou mudar perfil que já é Contador segue livre.
- **Teste:** `contador-convite-pg` › "Perfis de acesso: virar Contador…".

### A-4. Senha errada em paralelo passava do limite de tentativas (login e verificação em duas etapas)
- **Reproduzir:** 12 pedidos simultâneos com senha errada em Desativar verificação em duas etapas (ou no login): todos
  eram conferidos, porque cada um lia o contador antes de qualquer um gravar.
- **Correção:** a tentativa é gravada primeiro e a conferência conta com ela; a que passou do limite é apagada e volta
  429. Acerto não conta.
- **Teste:** `dois-fatores-pg` › "senha errada em paralelo não fura o limite" e "senha certa não conta".

### A-5. Reativar contador revogado falhava inteiro se o convite não saísse; convite duplo do mesmo e-mail dava 500
- Reativação: o acesso volta e a resposta diz `reativado` mesmo sem conseguir gerar o convite novo (dá para reenviar).
- Dois convites do mesmo e-mail ao mesmo tempo: o segundo vira 409 "já é contador" (antes, erro 500 de chave única).
- **Teste:** `contador-convite-pg` › "dois convites do mesmo e-mail ao mesmo tempo…".

### A-6. Duplicar o perfil Contador criava um perfil Personalizado com as permissões do Contador
- **Reproduzir:**
  1. Abra Configurações › Perfis de acesso.
  2. Clique em Duplicar no perfil Contador. Em 390, o botão fica em "Ações de Contador".
  3. A cópia "Contador (cópia)" nasce com o tipo Personalizado e as permissões do Contador.

  Quem recebe a cópia não fica em somente leitura e não conta no limite de 2 contadores. Na base de QA, a cópia saía `PERSONALIZADO`. Este item foi achado na caçada de Configurações (C-3) e fica aqui porque é de acesso.
- **Correção:** a cópia do Contador continua Contador. As outras cópias continuam Personalizado, como antes. Um perfil novo não tem usuário, então não ocupa vaga. A vaga é conferida quando alguém recebe o perfil.
- **Teste:** `pontas-soltas-pr3-config-ui` › "C-3: a cópia do perfil Contador continua Contador…".
- **Prints:** `antes|depois-perfil-contador-copia-{1440,390}.png`. Na coluna Tipo, o antes mostra "Personalizado" e o depois mostra "Contador".

### A-7. Troca de senha do portal: senha errada em paralelo passava do limite de tentativas
- **Reproduzir:** com a sessão de um contato, mande 12 pedidos ao mesmo tempo para `PATCH /api/portal/senha` com a senha errada. Todos chegam ao bcrypt, porque a tentativa só era gravada depois dele. O limite de 5 em 15 minutos valia só em série. É o mesmo caso do A-4, na rota do portal (achado na caçada do portal).
- **Correção:** igual ao login e à verificação em duas etapas. A tentativa é gravada antes, e a conferência conta com ela (`contandoEsta`). Com a senha certa, ou quando o pedido é recusado pelo limite, a marca do pedido sai.
- **Teste:** `portal-senha-provisoria-pg`, no caso "caçada A-7: senha recebida errada em paralelo não fura o limite…". Não tem print: a falha só aparece com pedidos em paralelo.

## Registrados (não corrigidos aqui)

- **D-xx (regra nova) — desativar a verificação em duas etapas só com a senha.** Quem pegou a sessão e a senha desliga
  a proteção. Recomendação: pedir também o código do app (ou um código de recuperação), como fazem os bancos.
- Ligar a verificação em duas etapas não encerra as outras sessões abertas (baixo; seguir junto com o D-xx acima).
- "Convidar contador" aparece para gerente sem Financeiro; o envio responde 403 com a mensagem certa (cosmético).
- Corrida entre conferir perfil e bloqueio ativo em Usuários (baixo; precisa de dois administradores no mesmo segundo).
