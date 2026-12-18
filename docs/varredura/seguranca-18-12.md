# Varredura de segurança, 18/12

Pedido do Edione, antes da virada da Termofrio. Os achados levam o código SEG-01 em diante.

## 0. Como foi feita

**Base**
- A master de 18/12/2026 (72982388).

**Ambiente**
- O banco de QA local (`frivo_qa`) e o servidor de desenvolvimento local.
- Nada foi testado contra a produção.

**Método**
- Leitura do código das rotas de API, das server actions, do middleware, das duas sessões NextAuth (sistema e portal do cliente) e do app do colaborador.
- Cada falha suspeita foi reproduzida com as rotas reais num PostgreSQL real (schema descartável). Quando não foi possível, a reprodução foi pelo servidor local.

**Escopo, na ordem do pedido**
1. Login e sessão.
2. Usuários e permissões.
3. App do colaborador.
4. Portal do cliente e links públicos.
5. Geral: segredos, cabeçalhos, CSRF, validação, SQL, XSS, webhooks, cron e dependências.

**O que não existe no código**
- Não há portal do parceiro. As sessões são duas: a do sistema (`lib/auth.ts`, que serve também o app do colaborador) e a do portal do cliente (`lib/auth-portal.ts`).

**Gravidade**
- **Crítica:** explorável de fora, sem login ou com qualquer login, com dano grande.
- **Alta:** um usuário comum passa do que o perfil dele permite, ou dado de outra pessoa fica exposto.
- **Média:** precisa de condição difícil (o id de outro registro, um perfil específico) ou o dano é limitado.
- **Baixa:** endurecimento, abuso pequeno ou risco teórico.

**Fora do escopo das correções**
- A emissão de boleto do Inter: só registrada.
- `components/layout/header.tsx`.

## 1. Resumo

| Código | Gravidade | Área | Achado | Situação |
|---|---|---|---|---|
| SEG-01 | Alta | Sessão | Colaborador demitido ou inativado continuava no app (sessão de 30 dias) e ainda entrava | Corrigido, PR #1024 |
| SEG-02 | Alta | Permissões | Quem gerencia Equipes trocava o e-mail do login de um colaborador e tomava a conta pelo "Esqueci a senha" | Corrigido, PR #1028 |
| SEG-03 | Alta | App do colaborador | O técnico alcançava qualquer OS da empresa pelas rotas do escritório (anexos, link público, se colocar na atividade) | Corrigido, PR #1033 |
| SEG-04 | Crítica | Dependências | next 15.5.18 e next-auth beta.31 com vulnerabilidades publicadas | Corrigido, PR #1031 |
| SEG-05 | Alta | Portal e links públicos | O service worker guardava o portal, os links com token e as páginas de quem saiu | Corrigido, PR #1032 |
| SEG-06 | Média | Permissões | Medição aceita cliente de outra empresa no PUT | Registrado |
| SEG-07 | Média | Permissões | OS aceita local e responsável sem conferir empresa e cliente | Registrado |
| SEG-08 | Média | Links públicos | Calculadora pública sem limite de abuso cria cliente e orçamento e manda e-mail | Registrado |
| SEG-09 | Média | Permissões | Assinar documento gerado não confere a permissão de disciplinar | Registrado |
| SEG-10 | Média | Permissões | Custo de compra aparece para quem não pode ver custo (kits e margem de produtos) | Registrado |
| SEG-11 | Média | Portal | O "Ver valores" do contato é contornado pelos documentos da medição completa | Registrado |
| SEG-12 | Média | Links públicos | Links públicos (orçamento, medição, relatório, pedido de compra, aceite) não expiram e cancelados continuam abrindo | Registrado |
| SEG-13 | Média | QR Code | Chamado anônimo pelo QR é atribuído a um contato real pelo e-mail digitado | Registrado |
| SEG-14 | Média | QR Code | O limite do chamado pelo QR é só por IP; corpo sem limite de tamanho e fotos em base64 | Registrado |
| SEG-15 | Média | Sessão | O Sair não invalida o JWT (sistema e portal); a sessão do portal renova por 30 dias | Registrado, valor proposto |
| SEG-16 | Média | Cabeçalhos | CSP só com frame-ancestors; HSTS só o da Vercel; sem Permissions-Policy | Registrado |
| SEG-17 | Média | App do colaborador | Dentro da própria OS, o técnico ainda alcança rotas do escritório (PUT da atividade, orçamento da OS) | Registrado |
| SEG-18 | Baixa | Permissões | Rotas de pedidos do cliente só exigem login | Registrado |
| SEG-19 | Baixa | Permissões | Conta a pagar aceita pedido de compra de outra empresa | Registrado |
| SEG-20 | Baixa | Permissões | Importar folha grava o e-mail do colaborador sem as regras do login | Registrado |
| SEG-21 | Baixa | Validação | PUT da OS não valida status e prioridade (erro 500) | Registrado |
| SEG-22 | Baixa | Validação | Estoque carregado aceita qualquer veículo e OS | Registrado |
| SEG-23 | Baixa | XSS | `arquivoUrl` do formulário aceita texto qualquer, mostrado num img | Registrado |
| SEG-24 | Baixa | Links públicos | Assinaturas: só o prefixo é conferido, sem limite de tamanho | Registrado |
| SEG-25 | Baixa | Links públicos | Aprovação pública do relatório sem trava de estado e não atômica | Registrado |
| SEG-26 | Baixa | Login | O bloqueio por e-mail deixa qualquer um travar a conta de outro por 15 minutos | Registrado, decisão |
| SEG-27 | Baixa | Portal | O administrador do cliente no portal descobre e-mails cadastrados em outras empresas | Registrado |
| SEG-28 | Baixa | Portal | Link de senha do portal não amarrado ao e-mail; `/api/portal/definir-senha` sem limite | Registrado |
| SEG-29 | Baixa | Portal | Comentários do portal sem limite de envio | Registrado |
| SEG-30 | Baixa | PDF | O PDF do PMOC é gerado antes de conferir a situação | Registrado |
| SEG-31 | Baixa | Cron | `CRON_SECRET` comparado sem tempo constante | Registrado |
| SEG-32 | Baixa | Webhook | Webhook do Inter sem limite de eventos por chamada | Registrado (Inter não mexido) |
| SEG-33 | Baixa | Validação | GET de `exportar-dados/baixar` grava registro | Registrado |
| SEG-34 | Baixa | Arquivos | Imagens antigas de ART e de premiação saem sem nosniff | Registrado |
| SEG-35 | Baixa | Senha | A tela de acesso do colaborador define a senha de um login existente sem conferir os acessos excedentes | Registrado |
| SEG-36 | Baixa | Dependências | Restantes do `npm audit` (node-forge, sharp, zod 3, @vercel/blob, cross-spawn, workbox) | Registrado |

**Críticas e Altas: 5, todas corrigidas.** Cada uma tem um PR pequeno a partir da master, com teste que falha antes e passa depois.

## 2. Corrigidos

### SEG-01 (Alta): colaborador demitido continuava no app

**O problema**
- A sessão do app do colaborador dura 30 dias.
- Inativar a ficha do colaborador (demissão) não derrubava a sessão.
- O login continuava ativo: ele ainda entrava com a senha.
- A conferência a cada leitura (`lib/sessao-ativa.ts`) olhava só o usuário e a empresa, não o colaborador ligado.

**Como reproduzir (antes)**
1. Entre no app com um colaborador.
2. No escritório, inative a ficha dele.
3. O app continua funcionando. Saia e entre de novo: entra.

**A correção**
- `conferirTokenAtivo` também lê o colaborador do token. Inativo, de outra empresa ou apagado: a sessão cai na hora (motivo "inativo").
- O login do app (papel TECNICO) sem colaborador ativo é recusado.

**Teste**
- `tests/unit/seg-colaborador-demitido-pg.test.ts`: 6 falhas antes, 8/8 depois.

### SEG-02 (Alta): tomar a conta trocando o e-mail do login

**O problema**
- O e-mail do colaborador é o login dele no app.
- Quem tinha só "Equipes › gerenciar" trocava esse e-mail de três jeitos: na ficha (PUT), no PATCH e na importação de colaboradores.
- Depois era só pedir "Esqueci a senha" para o e-mail novo e entrar com a conta. Se o login tinha um perfil maior (gestor), havia escalonamento.

**Como reproduzir (antes)**
1. Com um perfil só de Equipes, abra a ficha de um colaborador com login.
2. Troque o e-mail para um seu.
3. Use "Esqueci a senha": o link chega e a conta é sua.

**A correção**
- Trocar o e-mail de um colaborador com login exige "Configurações › gerenciar".
- E o login não pode ter acesso além do de quem troca (a mesma regra do EQ-01).
- Vale na ficha, no PATCH e na importação.

**Teste**
- `tests/unit/seg-email-login-colaborador-pg.test.ts`: 5 falhas antes, 8/8 depois.

### SEG-03 (Alta): o técnico alcançava qualquer OS pelas rotas do escritório

**O problema**
- O perfil de técnico tem Ordens (visualizar, criar, editar, concluir).
- As rotas `/api/ordens/[id]/…` só conferiam a empresa.
- Com o id de qualquer OS, o técnico podia:
  - se colocar numa atividade nova (e daí ter a execução inteira);
  - baixar e apagar anexos e fotos;
  - mexer no orçamento da OS;
  - criar o link público do relatório de atividade alheia;
  - achar as OS de todos na busca do topo;
  - baixar as planilhas de OS e de atividades da empresa.

**Como reproduzir (antes)**
- Com a sessão do app, chame com o id de uma OS que não é dele:
  - `POST /api/ordens/<id>/atividades {"titulo":"x","tecnicoId":"<ele>"}` → 201;
  - `GET /api/ordens/<id>/anexos/<anexo>` → 200;
  - `POST /api/ordens/<id>/atividades/<atividade>/link-curto` → o link `/r/…`.

**A correção**
- O guarda `escopoBarra("ordem")`, que já roda em todas as rotas da OS: no modo técnico, OS sem atividade dele responde 403 com o aviso de sempre do app.
- A foto do atendimento segue o escopo da atividade.
- Criar atividade, busca do topo, sugestões, planilhas e otimizador: 403 no modo técnico.
- O app não usa nenhuma delas (conferido URL a URL).

**Teste**
- `tests/unit/seg-escopo-tecnico-pg.test.ts`: 9 falhas antes, 13/13 depois.

### SEG-04 (Crítica): dependências com vulnerabilidade publicada

**O problema:** o `npm audit` apontou falhas publicadas nas versões do lockfile, que é o que vai para a Vercel.

**`next` 15.5.18**
- Execução remota de código sem login no otimizador de imagens (`/_next/image`), com SVG e AVIF. O `next.config.ts` libera imagens de `**.amazonaws.com`.
- Negação de serviço nas Server Actions.
- Resposta de um pedido servida a outro.
- Exposição dos endpoints internos das Server Functions.

**`next-auth` 5.0.0-beta.31 (`@auth/core` 0.41.2)**
- Um erro de configuração pode fazer `auth()` devolver um objeto preenchido com o erro. O Frivo confere `if (!session)` em centenas de rotas, então o acesso "abriria".
- Normalização de e-mail com um caractere parecido com @.
- `getToken()` derrubado por cabeçalho malformado.

**A correção**
- `next` 15.5.31, `eslint-config-next` 15.5.31 e `next-auth` 5.0.0-beta.32 (`@auth/core` 0.41.3).
- Conferido no servidor local: entrar, Início, Ordens, sessão e API.

**Teste**
- `tests/unit/seg-dependencias.test.ts` lê o `package-lock.json`: falha com as versões antigas, 3/3 com as novas.

**Depois da troca**
- O `npm audit` não aponta mais `next-auth` nem `@auth/core`.
- O `next` só aparece pelo `postcss` embutido (Média, no build).
- O restante está no SEG-36.

### SEG-05 (Alta): o aparelho guardava o portal, os links públicos e as páginas de quem saiu

**O problema**
- O service worker guardava toda navegação por 7 dias e toda `/api/*` por 24 horas, com o portal e os links com token incluídos.
- Nada era apagado no Sair.
- Num computador ou celular compartilhado (recepção, portaria), quem usasse depois abria sem rede e sem login: o portal de outro cliente, o orçamento com CPF ou CNPJ e valores, o boleto.

**Como reproduzir (antes)**
1. Entre no portal, abra Faturas e saia.
2. Tire a rede e abra `/portal/faturas` de novo: aparece a cópia guardada.

**A correção**
- Regra que nunca guarda `/portal`, `/api/portal*`, `/api/publico`, `/api/qr` e os links públicos.
- As telas de entrar (sistema e portal) apagam os caches da sessão anterior. Ficam só JS, CSS, fontes e o precache.
- As gravações do app do colaborador ainda não enviadas ficam no IndexedDB e não são tocadas.

**Teste**
- `tests/unit/seg-cache-service-worker.test.ts`: 22 falhas com as regras antigas, 31/31 depois.

## 3. Registrados (Média e Baixa)

Cada item traz como reproduzir e a correção proposta. Nenhum foi corrigido nesta leva: pediam decisão ou mexiam em fluxo de campo perto da virada.

### SEG-06 (Média): medição aceita cliente de outra empresa

**Reproduzir:** `PUT /api/medicoes/<id>` com `clienteId` de um cliente de outra empresa. Grava, e o PDF da medição passa a mostrar nome e CNPJ desse cliente.

**Por que Média:** precisa do id (cuid) de um cliente de outra empresa.

**Correção:** `validarRefEmpresa("cliente", …)` no PUT, como no POST.

### SEG-07 (Média): OS aceita local e responsável sem conferir

**Reproduzir:** `POST /api/ordens` ou `PUT /api/ordens/<id>` com `unidadeId` de outro cliente (ou de outra empresa) ou `responsavelId` de outra empresa. Grava (`app/api/ordens/route.ts:138`, `app/api/ordens/[id]/route.ts:255` e `:259`).

**Correção:**
- O local tem de ser do cliente da OS e da empresa.
- O responsável tem de ser usuário ativo da empresa.

### SEG-08 (Média): calculadora pública sem limite de abuso

**Reproduzir:** a server action de `app/(publico)/calculadora/acao.ts` pode ser chamada em laço. Cada chamada:
- cria um cliente e um orçamento na empresa da Termofrio;
- manda e-mail;
- devolve os ids.

**Correção:**
- Limite por IP e por e-mail (a tabela `LIMITES` de `lib/acesso/limite.ts`).
- Não devolver os ids.
- Juntar no mesmo cliente quando o e-mail ou o telefone já existe.

### SEG-09 (Média): assinar documento gerado sem a permissão de disciplinar

**Reproduzir:** `POST /api/documentos-gerados/<id>/assinar` num documento disciplinar (advertência, suspensão), com um perfil que gera documento mas não tem a permissão de disciplinar. Assina.

**Correção:** a mesma conferência da geração (`disciplinar`) na assinatura.

### SEG-10 (Média): custo de compra para quem não vê custo

**Reproduzir:** com um perfil sem "Estoque › visualizar" e sem "Orçamentos › ver custo":
- `GET /api/cadastros/kits-material` traz o `custoReferencia` dos itens;
- a lista de produtos traz a margem, de onde o custo sai.

**Correção:** passar as duas pela regra única do custo (`lib/estoque/custo-acesso`), como o catálogo da OS.

### SEG-11 (Média): "Ver valores" do portal contornado pela medição completa

**Reproduzir:** um contato do portal sem "Ver valores" abre Documentos. O PDF da medição completa (MEDICAO_COMPLETA) traz os valores.

**Correção:** sem "Ver valores", não listar esse documento, ou gerar a versão sem valores.

### SEG-12 (Média): links públicos não expiram e os cancelados continuam abrindo

**Reproduzir:** o link de um orçamento, medição, relatório de OS, pedido de compra ou aceite, depois de cancelado o registro (ou meses depois), continua abrindo com CPF ou CNPJ, endereço e valores.

**Correção proposta (comportamento para o cliente, precisa do seu valor):**
- Cancelado: o link mostra só "Este documento foi cancelado".
- Validade de 180 dias desde o envio, renovada a cada novo envio.
- E o "Desativar o link" que a admissão já tem.

### SEG-13 (Média): chamado anônimo atribuído a contato real

**Reproduzir:** pelo QR Code sem login, abra um chamado e digite o e-mail de um contato real do cliente. O chamado entra como sendo dele (`app/api/qr/[token]/chamado/route.ts:79-84`), e o escritório responde achando que foi ele.

**Correção:** sem login, o chamado fica como "Visitante" com o e-mail informado. O vínculo ao contato só vem com o login do portal.

### SEG-14 (Média): chamado pelo QR: limite fraco e corpo sem tamanho

**Reproduzir:** 10 chamados por hora por IP; com IPs trocados, não há limite por etiqueta nem por cliente. O corpo aceita fotos em base64 sem teto de tamanho.

**Correção:**
- Limite também por etiqueta (ex.: 20 por dia).
- Teto do corpo (ex.: 6 MB).
- Fotos só pelo upload com tipo conferido.

### SEG-15 (Média): o Sair não invalida o JWT; o portal renova por 30 dias

**O que acontece**
- O Sair apaga o cookie.
- Mas o JWT copiado antes continua valendo até expirar (sistema: 1 dia, ou 30 com "Manter conectado"; app: 30 dias).
- O portal renova a sessão a cada uso por 30 dias.

**Por que Média:** exige o cookie roubado. Inativar o usuário, trocar a senha e o "um aparelho só" já derrubam a sessão na hora.

**Valores propostos (comportamento, precisa do seu OK):**
- Gravar no usuário um "saiu em" e recusar token emitido antes. É a mesma conferência da troca de senha (o campo `fs`).
- Portal: 7 dias sem uso derrubam a sessão; o máximo absoluto fica em 30 dias.

### SEG-16 (Média): cabeçalhos de segurança incompletos

**O que existe**
- `X-Content-Type-Options: nosniff`.
- `Content-Security-Policy: frame-ancestors 'self'` (faz o papel do X-Frame-Options).
- `Referrer-Policy`.
- HSTS só o que a Vercel põe no domínio dela.

**Falta**
- CSP de scripts.
- HSTS próprio (com `includeSubDomains`) para o domínio da Termofrio.
- `Permissions-Policy`.

**Correção proposta:**
- `Strict-Transport-Security: max-age=31536000; includeSubDomains`.
- `Permissions-Policy: camera=(self), geolocation=(self), microphone=(self)` (o app usa os três).
- CSP de scripts primeiro em `Report-Only`, por uma semana, para não quebrar o mapa, o PDF e os pagamentos.

### SEG-17 (Média): dentro da própria OS, o técnico ainda alcança rotas do escritório

**Reproduzir:** numa OS em que tem atividade, o técnico chama o PUT da atividade do escritório. Troca datas, status e equipe, e conclui sem as regras do app (o canal fica "escritorio"). O mesmo vale para o orçamento da OS e o relatório de outra atividade da mesma OS.

**Correção:** decidir, rota a rota, o que o app pode. O resto leva `bloqueioPainelTecnico`, e as de atividade passam a conferir a atividade, não só a OS. Fica depois da virada, para não arriscar o campo.

### SEG-18 a SEG-36 (Baixa)

| Código | Como reproduzir | Correção |
|---|---|---|
| SEG-18 | As rotas `/api/pedidos-cliente/*` só pedem login: um técnico lê os pedidos do cliente | Exigir Orçamentos ou Financeiro › visualizar |
| SEG-19 | `POST /api/contas-pagar` com `pedidoCompraId` de outra empresa grava o vínculo | `validarRefEmpresa` no pedido de compra |
| SEG-20 | Importar a folha troca o e-mail do colaborador, que é o login do app, sem as regras do SEG-02 | Aplicar `conferirTrocaEmailDoLogin` também na folha |
| SEG-21 | `PUT /api/ordens/<id>` com `status: "X"` dá erro 500 | Validar com o enum (zod) e responder 400 |
| SEG-22 | O estoque carregado aceita qualquer veículo e qualquer OS da empresa | Conferir que o veículo e a OS são do colaborador (ou da equipe) |
| SEG-23 | O `arquivoUrl` do formulário aceita qualquer texto e vai para um `<img>`. React escapa, então não executa, mas pode apontar para fora (rastreio) | Aceitar só o caminho da API de arquivos |
| SEG-24 | Assinaturas públicas: só o prefixo `data:image/png` é conferido, sem limite de tamanho (`aprovacaoPublicaSchema`) | Tipo pelos bytes e teto de 300 KB |
| SEG-25 | A aprovação pública do relatório pode ser enviada duas vezes ao mesmo tempo, e depois de já respondida | Atualizar com a condição de estado (`updateMany` com `where` no estado) |
| SEG-26 | Cinco senhas erradas para o e-mail de outra pessoa a travam por 15 minutos | Decisão: é o preço do limite por e-mail. Alternativa: travar só o par IP + e-mail e manter o limite por IP |
| SEG-27 | O administrador do cliente, ao convidar um contato, recebe "e-mail já usado" para e-mails de outras empresas | Responder igual nos dois casos e tratar o conflito por fora |
| SEG-28 | O link de senha do portal não está amarrado ao e-mail, e `/api/portal/definir-senha` não tem limite de tentativas | Pôr o e-mail no HMAC do token e o limite `LIMITES` |
| SEG-29 | Comentários do portal sem limite de envio | Limite por contato (ex.: 30 por hora) |
| SEG-30 | O PDF do PMOC é montado antes de conferir se o PMOC pode ser visto | Conferir antes de gerar |
| SEG-31 | `CRON_SECRET` comparado com `===` | `timingSafeEqual` |
| SEG-32 | O webhook do Inter processa quantos eventos vierem numa chamada. Só registrado: a emissão de boleto do Inter não foi mexida | Teto de eventos por chamada, quando o Inter puder ser mexido |
| SEG-33 | `GET /api/configuracoes/exportar-dados/baixar` grava um registro (GET com efeito) | Passar para POST ou não gravar no GET |
| SEG-34 | As imagens antigas de ART e de premiação saem sem `nosniff` | O cabeçalho das demais rotas de arquivo |
| SEG-35 | A tela de acesso do colaborador (Configurações) define a senha de um login existente sem conferir os acessos excedentes. Exige "Configurações › gerenciar", que já troca perfis | A mesma conferência do SEG-02 |
| SEG-36 | `npm audit` depois do SEG-04 (detalhes abaixo) | Atualizar em leva própria, com teste do certificado da NFS-e |

**SEG-36, o que sobra no `npm audit`**
- `node-forge` 1.4.0: o certificado da NFS-e.
- `sharp`.
- `zod` 3.
- `@vercel/blob`.
- `cross-spawn`: só desenvolvimento e Windows.
- `next-pwa` e `workbox`.

## 4. Conferido e certo

**Login**
- Mesmo tempo de resposta com e-mail existente e inexistente.
- A mensagem não diz qual dos dois errou.
- O limite (5 por e-mail e 20 por IP a cada 15 minutos) é registrado antes do bcrypt.

**Recuperação de senha**
- Token HMAC de 60 minutos e de uso único: a troca de senha muda a impressão, e o link deixa de valer.
- Não revela se o e-mail existe.

**Convite**
- Token aleatório de 32 bytes, guardado só o hash sha256, válido por 72 horas.

**Troca de senha**
- Exige a senha atual e tem limite.
- Derruba as outras sessões (impressão `fs`).

**Cookies**
- `httpOnly`, `sameSite=lax`, e `secure` em produção (sistema e portal).
- Cada sessão tem nome próprio de cookie.

**Sessão**
- Usuário inativado, empresa inativa, senha trocada e "um aparelho só": a sessão cai na próxima leitura.
- As permissões são relidas a cada leitura.

**RBAC**
- As rotas de API usam `exigirPermissao`, `exigirAlgumaPermissao` e `exigirModuloNaApi`.
- O perfil de acesso não sobe além do de quem edita (EQ-01).

**Isolamento por empresa**
- `empresaId` da sessão nas consultas.
- Ids de outra empresa respondem 404, inclusive em PDFs e arquivos.

**Cerca do portal**
- Cliente e locais vêm da sessão, nunca da URL.

**Sincronização offline**
- Cada operação revalida a atividade, a OS e a empresa no servidor.
- Uma operação de outra OS é recusada e nada é gravado.

**Uploads**
- O tipo é conferido pelos bytes (magic bytes), com limite de tamanho.
- Saem com `nosniff` e CSP `sandbox`.
- Armazenamento privado no Vercel Blob, com URL assinada de 5 minutos.

**Tokens dos links públicos**
- Aleatórios, com entropia boa.

**Webhooks**
- Inter: token na URL (32 bytes aleatórios); o aviso só dispara a consulta ao banco, que confirma a situação.
- Itaú: OAuth com token HMAC.
- PlugNotas: segredo conferido; a nota é relida na API.
- WhatsApp: assinatura `X-Hub-Signature` conferida.

**Rotas de cron**
- Exigem o `CRON_SECRET` no `Authorization: Bearer`.

**SQL bruto**
- Todo parametrizado (`$queryRaw` com template).
- Nenhum `$queryRawUnsafe` com texto do usuário.

**XSS**
- E-mails com `escaparHtml`.
- O único `dangerouslySetInnerHTML` é o SVG do QR Code, gerado no servidor.

**CSRF**
- Mutações por `fetch` com JSON e cookie `sameSite=lax`.
- Server actions com a conferência de origem do Next.

**Segredos**
- Nas variáveis de ambiente, nunca no código.
- O GET da configuração do Inter não devolve o segredo do webhook.
- Os logs não registram senha nem token.

## 5. Informativo

- **Portal do parceiro:** não existe no código.
- **`x-forwarded-for`:** é confiável na Vercel (ela põe o IP real). Fora dela, o limite por IP precisaria do proxy certo.
- **Banco fora do ar:** a conferência da sessão deixa passar (falha aberta), para o banco caído não derrubar todos. Com o banco fora, as rotas também falham, então o efeito é pequeno.
- **Imagens da marca:** servidas pelo id (cuid), sem login, de propósito (vão no e-mail e no PDF).
