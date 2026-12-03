# Anotações de 01/12 — C. Equipes dentro de Colaboradores

"Equipes" sai do menu e vai para a tela de **Colaboradores**, numa gaveta lateral com as equipes. Dentro dela dá para
arrastar pessoas entre as equipes e definir o líder, também pelo teclado. Nenhuma tela ou rota que dependa de equipe
se perde.

🟢 **Sem SQL.** `prisma/schema.prisma` não mudou.

---

## Levantamento (antes de mexer)

| O quê | Onde estava |
|---|---|
| Menu | `components/layout/sidebar.tsx`, grupo "Equipes": Colaboradores, Admissões, **Equipes (`/equipes`)**, Documentação da equipe, Desempenho, App do colaborador (`/equipes/app-colaborador`). |
| Montar equipes (arrastar e soltar) | `/equipes/montador` → `components/equipes/montador-equipes.tsx` (@dnd-kit, só mouse e toque; sem teclado). Grava por `POST /api/equipes/montador` (Equipes › gerenciar). |
| Lista de equipes | `/equipes` (abas Grupos / Campo / Administrativa), `/equipes/novo`, `/equipes/[id]/editar` (a ficha: cor, veículos, status, observações). |
| Quem depende de equipe | `/api/equipes?resumo=1` (OS e PMOC escolhem equipe), veículo → ficha da equipe, cadastro rápido "Equipe", sugestões da busca, App do colaborador (`/equipes/app-colaborador`), Mapa. Permissão: módulo `equipes` (o mesmo de Colaboradores). |

## O que mudou

- **Menu**: o item "Equipes" (`/equipes`) saiu. O grupo continua com Colaboradores, Admissões, Documentação da equipe,
  Desempenho e App do colaborador.
- **Colaboradores**: botão **Equipes** no cabeçalho (ao lado da troca de visão) abre a gaveta lateral "Equipes",
  larga, com o montador: o quadro de colaboradores à esquerda e as equipes em blocos. As equipes são carregadas ao abrir
  (`GET /api/equipes/montador`, novo, Equipes › visualizar, só a empresa da sessão).
  - Arrastar do quadro para uma equipe adiciona; de uma equipe para outra move; de volta ao quadro tira da equipe; soltar
    na faixa da coroa define o líder.
  - **Teclado**: cada pessoa é uma alça focável. Espaço ou Enter pega, as setas levam, Espaço ou Enter solta, Esc
    cancela. As instruções e os anúncios ("Pegou Bia… solto em equipe Beta") saem em português para o leitor de tela.
    Esc durante o arrastar cancela o arrastar e não fecha a gaveta.
  - **Sem arrastar**: em cada pessoa, o botão **Mover para…** abre a lista das outras equipes, com a coroa ao lado para
    entrar como líder. No quadro, o "+" adiciona a uma equipe. Funciona no celular, no teclado e no leitor de tela.
  - Nada grava até **Salvar composição** (a barra fica no pé da gaveta). Fechar com alteração não salva pergunta antes.
  - O lápis de cada equipe abre a ficha (`/equipes/[id]/editar`: veículos, observações). O rodapé da gaveta leva à
    lista de equipes (`/equipes`, inclusive as inativas).
- **Endereços antigos continuam valendo**: `/equipes/montador` abre Colaboradores com a gaveta aberta
  (`/colaboradores?equipes=1`). Fechar a gaveta tira o `?equipes=1` do endereço. `/equipes`, `/equipes/novo`,
  `/equipes/[id]/editar` e `/equipes/app-colaborador` continuam iguais. Salvar a ficha da equipe (e o "voltar") leva de
  volta à gaveta.
- `components/ui/drawer.tsx`: o Esc que algo de dentro já tratou (`preventDefault`) não fecha a gaveta. Hoje só o
  arrastar pelo teclado usa isso.

## Decisões de produto

1. **A gaveta é o montador que já existia**, não uma tela nova. Montar equipes tem um lugar só: a rota antiga do
   montador redireciona para a gaveta.
2. **A lista `/equipes` continua existindo, fora do menu.** Ela tem o que a gaveta não tem: equipes inativas (para
   reativar), a ficha com veículos e observações, e as abas de colaboradores de campo e administrativos. Chega-se a ela
   pelo rodapé da gaveta e pelos links que já existiam (veículo, cadastro rápido, busca). Se a ideia for aposentá-la de
   vez, é outro passo (ficha da equipe também em gaveta).
3. **Uma pessoa pode estar em mais de uma equipe**, como já era. "Mover para…" tira de uma e põe na outra; "+" no
   quadro adiciona sem tirar.
4. **Quem só visualiza** (Equipes › visualizar) abre a gaveta e vê as equipes, sem mover, sem salvar e sem a ficha. O
   botão "Equipes" aparece para quem vê Colaboradores (é o mesmo módulo de permissão).
5. **Veículos não mudam na gaveta** (como no montador): ficam na ficha da equipe.

## Testes

- `tests/unit/anotacoes-01-12-equipes-ui.test.ts` (novo):
  - menu sem "Equipes" (o resto do grupo continua);
  - `/equipes/montador` redireciona;
  - o botão abre a gaveta e carrega as equipes só ao abrir;
  - `?equipes=1` abre direto e fechar limpa o endereço;
  - mover entre equipes, entrar como líder, adicionar pelo "+", mover o líder, e o corpo do salvar;
  - alças do teclado com instruções em português;
  - o Esc já tratado não fecha a gaveta, o Esc comum fecha;
  - só visualizar.
- `tests/unit/padronizacao-leva4b-pg.test.ts` (Postgres real): `GET /api/equipes/montador` só da empresa da sessão
  (sem a equipe inativa, sem colaborador inativo, outra empresa vê só a dela), 403 sem Equipes › visualizar, 401 sem
  login. As gravações do montador continuam recusadas a quem só visualiza.
- Ajustados de propósito: `padronizacao-leva4b-ui` (o montador não tem mais o h1 de página; salvar a ficha volta à
  gaveta).

Prints: não foram gerados neste PR.
