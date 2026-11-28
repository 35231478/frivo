# CHAT-1.3 — o nome e a imagem da conversa do escritório (por empresa)

**O pedido do Zé:** hoje o técnico vê "Escritório" com um ícone genérico de prédio. Cada empresa escolhe o nome e a imagem da conversa.

## 1. Onde se configura

**Equipes › App do colaborador › Conversas.** É uma seção nova na tela que já existe, não uma tela nova. Salva pelo mesmo botão "Salvar preferências".

- **Nome da conversa:** padrão "Escritório", até 30 caracteres. Vazio volta ao padrão, e espaços sobrando não contam.
- **Imagem:**
  - **Padrão:** a logo da empresa já cadastrada; sem logo, o ícone de sempre (o prédio).
  - **Enviar outra:** "Escolher imagem". O navegador recorta o **quadrado do centro**, e o preview redondo mostra o que fica.
  - **Tamanho:** a imagem é reduzida a no máximo **256 px**. Fica em PNG se tem transparência (logo sem fundo), senão em JPEG. Se passar do limite (64 KB de texto), o navegador reduz mais; se nem assim couber, recusa com o motivo.
  - **"Voltar ao padrão"** volta à logo.
- **Quem pode:** só quem tem **Configurações › Gerenciar**, a mesma regra da logo da empresa. O técnico e quem não tem a permissão recebem 403.

## 2. Onde aparece no app do técnico

| Lugar | Padrão (sem configurar) | Personalizado |
|---|---|---|
| Cabeçalho do Chat | "Escritório" + a logo (sem logo, o prédio) | o nome + a imagem |
| Balão do escritório | "Ana Souza · escritório" | "Ana Souza · Central Clima Total" |
| Campo de escrever (Chat e dentro da OS) | "Escreva para o escritório" | "Escreva para Central Clima Total" |
| Notificação (push) do escritório para o técnico | "Mensagem nova · OS-4442 · Cliente" | "Central Clima Total · OS-4442 · Cliente" (sem OS: só o nome) |
| Ícone da notificação | a logo, se houver; senão o do Frivo | a imagem |

- **O balão continua mostrando quem do escritório respondeu.** Só a palavra "escritório" dá lugar ao nome.
- **No campo de escrever**, em tela estreita, um nome longo não cabe inteiro: o texto fica numa linha só e o fim é cortado. O cabeçalho, logo acima, mostra o nome inteiro.
- **Empresa sem configuração fica como hoje**, com uma diferença: se ela tem logo, a logo aparece no lugar do prédio, como pedido ("padrão = a logo").
- **O push do técnico para o escritório** não muda.

## 3. Onde a imagem fica

- **No banco:** na tabela da empresa, ao lado da logo (`empresas.chat_imagem`), pequena, nunca em linha de mensagem.
- **Como sai:** por uma rota própria, `/api/publico/conversa-imagem/<empresa>?v=<versão>`.
  - **Pública:** é a marca da empresa, a mesma da logo do relatório e do portal. O ícone da notificação é buscado pelo próprio sistema do aparelho, sem a sessão.
  - **Versão no endereço:** a versão muda quando a empresa muda, então o cache pode ser longo (1 ano, `immutable`).
  - **Tipo:** sai dos BYTES. Só JPG, PNG ou WEBP; outra coisa gravada vira 404.
- **Na leitura** do nome e da imagem para o app, a consulta não traz a imagem nem a logo: só o nome, se há imagem e a versão.

## 4. Sem sinal

- **O nome** vem em dois caminhos:
  - na página do app, que o service worker guarda;
  - na resposta da conversa, que o app já guarda no aparelho.
- **A imagem** é baixada uma vez por versão, reduzida a 128 px no aparelho e guardada no banco do aparelho.
  - Sem sinal, é ela que aparece.
  - Se a versão nova não baixa, fica a guardada: a imagem nunca some.

## 5. O ícone da notificação no iPhone

- **Chrome, Edge e Android** usam o ícone que o push manda (a imagem da conversa).
- **O Safari do iPhone e do iPad** (PWA na tela de início) **ignora o ícone do push**: mostra sempre o ícone do app instalado.
  - O título com o nome da conversa aparece normalmente.
  - Não há como trocar esse ícone por empresa no iOS. Ele é o do app, igual para todas as empresas.
- **Segurança:** o service worker só aceita como ícone o endereço da imagem da conversa. Qualquer outro endereço vira o ícone do Frivo.

## 6. Preparado para o CHAT-2 (conversas por setor)

- Esta é a conversa **principal**. Ela tem `id: null` no formato que o app recebe (`{ id, nome, personalizado, imagem }`).
- Os setores do CHAT-2 terão o mesmo formato, cada um com o seu `id`, em linhas próprias.
- A principal não vira linha nova: continua sendo a conversa de hoje, sem setor.

## 🔵 SQL

`prisma/sql/2027-03-02_chat_1_3_conversa.sql`, aditivo e idempotente:
- `empresas.chat_nome` e `empresas.chat_imagem`, opcionais, sem valor padrão e sem índice;
- nada existente muda.

## Testes

**Regras puras e push** (`chat-1-3`):
- o nome: padrão, personalizado, aparar, 30 caracteres;
- os textos padrão iguais aos de antes;
- a imagem só JPG, PNG ou WEBP pequena;
- o recorte;
- o push: padrão igual ao de antes e personalizado com o nome e o ícone;
- o service worker só aceita o ícone da conversa.

**PostgreSQL real** (`chat-1-3-pg`):
- o padrão: a logo, e nada sem logo;
- a permissão: técnico e operador sem Configurações recebem 403;
- o SVG disfarçado de PNG recusado pelos bytes;
- o personalizado, com a versão nova do endereço;
- **o isolamento entre empresas**;
- voltar ao padrão;
- mudar só o nome não apaga a imagem;
- a rota pública com cache longo;
- o push do escritório para o técnico.

**App** (`chat-1-app-ui`):
- o padrão, igual a antes;
- o personalizado no cabeçalho, no campo e no balão;
- a imagem guardada aparece **sem sinal**;
- a versão nova que não baixa mantém a guardada.

**Configurações** (`chat-1-3-ui`):
- o preview (logo, ícone);
- escolher e voltar ao padrão;
- o mesmo botão salva, e a imagem só vai quando mudou;
- 30 caracteres;
- a imagem que não dá mostra o motivo.

**SQL** (`sql-chat-1-3`): o arquivo rodado 2× num PostgreSQL real e comparado com o Prisma.

**Prints em 360 px** (Android): Configurações e o Chat do app, antes e depois.

**Mutação:** 24/24 mutantes mortos. O 1º round deixou 1 vivo: gravar o nome cru em vez de nulo no "voltar ao padrão". O teste agora confere o banco.
