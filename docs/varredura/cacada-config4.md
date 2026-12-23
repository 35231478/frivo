# Caçada de defeitos: Configurações, 4ª volta

Varri as Configurações da empresa: a página única com `?secao=`, as telas de `components/config`, e as rotas de `app/api/configuracoes`, `app/api/usuarios`, dos perfis de acesso e de e-mail. Procurei permissão furada (perfil sem gerenciar e outra empresa), gravação que sobrescreve outra tela, validação, duplo clique, Editar e Excluir faltando, módulo desligado e 390px.

Ficaram de fora o Contador e o Pacote do contador, que estão com outra sessão, e a Régua de cobrança, já varrida.

Não achei permissão furada:
- sem Configurações › gerenciar, a API recusa a gravação;
- nenhum id de outra empresa passa;
- ninguém muda o próprio perfil, o próprio papel nem se dá acesso que não tem.

Os prints usam a base de QA com dados fictícios, a Polar Climatização. A Polar não tinha e-mail configurado nem cor do portal; o script volta a esse estado no fim.

## CF4-1: "E-mail de resposta" salvo vazio quebrava o "Responder para" de reserva

**O que acontecia:**
- A tela de E-mail transacional nasce com `replyTo: ""` e, ao salvar, manda o campo vazio; a rota gravava `""`.
- No envio, `cfg.replyTo ?? (pedido || e-mail da empresa)` só cai na reserva com `null`, não com `""`.
- Resultado: o e-mail saía sem "Responder para" e a resposta do cliente ia para o remetente do sistema, o que a EML-02 proíbe. Valia para todos os e-mails automáticos e para o e-mail de pedido de compra.

**Como reproduzir:**
1. Numa empresa sem e-mail configurado, abra Configurações › E-mail transacional.
2. Preencha a chave e o remetente, deixe "E-mail de resposta" vazio e salve.
3. Envie um pedido de compra: o comprador não vira o "Responder para".

**Correção:**
- A rota transforma o vazio em `null`.
- `carregarConfig` (`lib/email.ts`) trata um `""` já gravado como não configurado, o que conserta as empresas que já têm `""` sem precisar de SQL.

**Teste:** `tests/unit/cacada-config4-pg.test.ts` › CF4-1. Falhava no master: `expected '' to be null`.

**Prints:** não há. A tela fica igual antes e depois; a diferença está no e-mail enviado.

## CF4-2: remetente e e-mail de resposta sem validação; dias sem teto

**O que acontecia:**
- O remetente `contato`, sem @, era aceito ("Configuração de e-mail salva.") e todos os e-mails automáticos falhavam depois no Resend.
- Os campos de dias aceitavam `99999999999` pela API, o que estourava a coluna Int e dava 500.

**Como reproduzir:** em E-mail transacional, escreva `contato` no "E-mail remetente" e salve.

**Correção:**
- `remetente` e `replyTo` precisam ser e-mail; os espaços são aparados e o vazio vira `null`.
- Os dias vão de 1 a 365 e o máximo de lembretes de orçamento vai de 1 a 10. A tela já usa esses números.
- A mensagem do primeiro erro aparece na tela, por exemplo "E-mail do remetente: e-mail inválido.", e não mais "Dados inválidos".

**Teste:** `cacada-config4-pg` › CF4-2. Falhava no master: `expected 200 to be 400`.

**Prints:** `antes|depois-email-remetente-invalido-{1440,390}.png`.

## CF4-3: cor do portal aceitava qualquer texto

**O que acontecia:**
- O campo de texto ao lado do seletor de cor deixava gravar `azul`.
- O portal punha a variável CSS `--portal-cor: azul`, que é inválida, e ficava sem a cor da empresa nos botões, nas marcações e no destaque.
- As boas-vindas não tinham limite de tamanho.

**Como reproduzir:** em Portal do cliente, escreva `azul` no campo da cor e salve.

**Correção:**
- `portalCorPrimaria` precisa estar no formato `#RRGGBB`; `null` continua valendo e o portal usa a cor de fábrica.
- `portalBoasVindas` aceita até 1000 caracteres.

**Teste:** `cacada-config4-pg` › CF4-3. Falhava no master: `expected 200 to be 400`.

**Prints:** `antes|depois-portal-cor-invalida-{1440,390}.png`.

## Registrado, sem correção neste PR

**Já corrigido em PR aberto:**
- Preferências mandava a configuração inteira, de quando a aba foi aberta, e desfazia o que outra tela gravou depois: o logo e a cor do portal, as chaves do App do colaborador, a validade do orçamento. O #1384 já manda só os campos da própria tela.
- `PUT /api/empresa` aceitava `logo` livre, como URL externa ou base64 enorme, contornando a conferência do envio de logo. Corrigido no #1350 (PC-2) e também no #1381.
- Categoria financeira renomeada ou movida podia repetir o nome e duplicar a linha na DRE. Corrigido no #1359 (FI2-4).
- As APIs do QR Code, de veículos e de tipo de equipamento gravavam com o módulo desligado. Corrigido no #1350 (PC-4).

**Em código de outra sessão (avisada):**
- `app/api/configuracoes/preco-custo/route.ts` devolve o mesmo objeto `SEM_CUSTO` em toda negativa. O corpo de uma resposta só pode ser lido uma vez ("Body is unusable: Body has already been read", conferido), então a partir da segunda negativa no mesmo servidor sai erro 500 em vez de 403. O arquivo está nos PRs #1358, #1375 e #1387; avisei a sessão de Orçamentos com a correção, uma função `semCusto()`.
- Modelo de e-mail editado não tem como voltar ao padrão nem ser excluído. "Carregar modelos padrão" não sobrescreve um modelo existente, e o DELETE existe mas nenhuma tela o chama. O arquivo está no #1384 e no #1401; avisei a sessão de Cadastros e Configurações.
- A chave do Resend não pode ser removida: o PUT ignora o vazio e não há botão. Avisei a mesma sessão.

**Suspeitas e regras para decidir:**
- **Duplo envio simultâneo pela API:** cargos, perfis, tabelas de preço, tipos de OS, tipos de problema, categorias de produto e kits conferem nome repetido sem trava e sem chave única no banco. Pela tela, o botão fica bloqueado enquanto salva.
- **Numeração:** o contador pode baixar até logo acima do maior número ainda gravado. Se o documento de número mais alto foi apagado, o número volta a ser usado. Recomendação: guardar o maior número já emitido e não deixar baixar abaixo dele.
- **Fuso fixo em UTC−3 (D-xx):** para empresas em MT, MS, RO, RR, AM (UTC−4) e AC (UTC−5), o horário comercial e os prazos ficam uma ou duas horas deslocados. Recomendação: fuso por empresa, com o de Brasília como padrão.
- **Horário comercial:** um intervalo só por dia, sem pausa de almoço. Os feriados não são descontados dos prazos (a tela avisa).
- **ADMIN master:** quem tem um perfil com todas as permissões consegue renomear o ADMIN, zerar a verificação em duas etapas dele e inativá-lo se houver outro ADMIN. Parece a regra de `permissoesExcedentes`, mas vale decidir se o ADMIN só pode ser mexido por outro ADMIN.
- **`POST /api/cadastros/categorias-financeiras`:** a rota genérica não confere nome repetido. As telas usam a rota do plano, que confere; o furo é só pela API.

## Conferido sem defeito

- **Permissão:** todas as rotas de `app/api/configuracoes` gravam só com gerenciar, ou com a permissão própria (Cobranças/Faturar, WhatsApp). A página confere a permissão de cada item antes de montar a gaveta. `exportar-dados` confere o ADMIN no banco.
- **Outra empresa:** o `empresaId` vem sempre da sessão. Formulários, impressão da OS, modelos de e-mail, setores da conversa e tipos de problema recusam referência de outra empresa.
- **Autopromoção:** o usuário nasce OPERADOR e o papel não é editável. Ninguém altera o próprio perfil nem se inativa. O último ADMIN não sai. Ninguém cria perfil com mais acesso do que tem. O e-mail próprio só muda com a senha atual.
- **PUT geral de Configurações:** todo campo do model está no schema ou na lista de rotas próprias.
- **Numeração:** trava `pg_advisory_xact_lock`, recusa número igual ou abaixo do maior usado e tem teto dentro do Int.
- **Horário comercial:** valida dia repetido, fim depois do início e ao menos um dia de expediente.
- **Marcadores e classificações:** nome único também no banco. Motivos, Módulos, Tela inicial, Envio do relatório, Ocorrências, Cobranças e QR (https forçado, sem `javascript:`) também conferidos.
- **Excluir:** só quando nada usa.
- **Rotas que as telas chamam:** todas existem, com o método certo.
- **Integração Inter:** o GET não devolve segredo, certificado nem segredo do webhook.
- **390px:** nada quebrado nas telas conferidas.
