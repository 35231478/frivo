# Frivo: regras para toda sessão

SaaS multiempresa de gestão para empresas de climatização. Next.js 15 + Prisma + PostgreSQL. O dono do produto é o Edione.

## Linguagem (vale para tela, menu, janela, aviso, ajuda, e-mail, WhatsApp, PDF, app do colaborador e portal)

- Antes de escrever qualquer texto que a pessoa lê, siga `docs/vocabulario.md` (tom, limite de texto e grafia) e `docs/glossario.md` (glossário único: nomes, ações, termos de campo e termos proibidos).
- Tom de software sério: voz impessoal, sem "você", sem "!", sem emoji, sem "Olá", "Pronto", "com sucesso", "por favor".
- Rótulo curto, verbo no botão, explicação na ⓘ (`components/ui/dica.tsx`), aviso com o problema e a ação.
- Limite por tela: título e no máximo uma linha curta de descrição (menos de 110 caracteres); frase com até 25 palavras; nada de parágrafo explicando a tela nem de subtítulo que repete o título.
- Aviso de dinheiro, fiscal, legal, segurança ou erro fica visível: encurte, não corte.
- Mude só o texto exibido: nunca rota, enum, coluna, permissão nem dado gravado.
- `tests/unit/glossario.test.ts` reprova termo proibido do glossário (a conta é zero). `tests/unit/despoluicao-ratchet.test.ts` reprova termo proibido, tom de assistente, frase longa e orientação solta na tela. As contagens só descem: depois de limpar, rode `npm run despoluicao:baseline`. Nunca suba uma contagem para passar.

## Prints de referência

Prints do Conta Azul, do Field ou de clientes são só para consulta e têm dado real: nunca entram no repositório, em PR nem em comentário. Use como base de tom e de layout, sem copiar frases.

## Banco de dados

- SQL só aditivo e idempotente (em `prisma/sql/`): criar tabela, coluna ou índice; nunca apagar, renomear nem mudar tipo de dado existente.
- Nunca rode SQL, migração, `prisma db push` nem script contra o banco de produção. Teste só no PostgreSQL local.

## Trabalho

- Um PR por vez, base `master`, sem empilhar PR em cima de PR. Commits começam com `Frivo - `.
- Rode `npx tsc --noEmit` e os testes que tocam o que mudou antes de abrir o PR.
