# Banco de dados do FinTrack

O PostgreSQL guarda sete tabelas da aplicação. Cada lançamento pertence a um titular e afeta uma ou duas contas. Os valores monetários são inteiros em centavos. Por exemplo, `12590` representa R$ 125,90.

[Guia do projeto](../README.md) · [API REST](api.md) · [Modelos SQLAlchemy](../server/models.py) · [Esquema SQL](../server/migrations/20261214000000_initial.sql)

## Diagrama entidade-relacionamento

O diagrama está dividido em duas partes. `PK` identifica a chave primária, `FK` indica uma chave estrangeira e `UK` marca um campo único. As relações entre tabelas financeiras usam `userId` junto com o identificador referenciado. Isso impede que um lançamento aponte para a conta de outro titular.

No celular, amplie cada diagrama para ler os campos.

### Titular, sessões e planejamento mensal

Um titular pode ter várias sessões, contas e categorias. Cada orçamento vincula uma categoria a um mês no formato `AAAA-MM`.

```mermaid
erDiagram
    User ||..o{ Session : autoriza
    User ||..o{ Account : possui
    User ||..o{ Category : organiza
    User ||..o{ Budget : define
    Category ||..o{ Budget : recebe

    User {
        UUID id PK
        VARCHAR(60) name
        VARCHAR(254) email UK
        TEXT passwordHash
    }
    Session {
        CHAR(64) hash PK
        UUID userId FK
        TIMESTAMPTZ(3) expiresAt
    }
    Account {
        UUID id PK
        UUID userId FK
        VARCHAR(60) name
        AccountType type
        BIGINT initialBalance
        BOOLEAN archived
    }
    Category {
        UUID id PK
        UUID userId FK
        VARCHAR(60) name
        Flow type
        VARCHAR(40) icon
        CHAR(7) color
        BOOLEAN archived
    }
    Budget {
        UUID id PK
        UUID userId FK
        UUID categoryId FK
        CHAR(7) month
        BIGINT limit
    }
```

### Lançamentos e recorrências

As tabelas `User`, `Account` e `Category` reaparecem aqui sem os atributos. Uma recorrência prevê uma receita ou despesa. Ao confirmar um vencimento pela primeira vez, a API cria um lançamento, que passa a integrar o saldo.

```mermaid
erDiagram
    User ||..o{ Recurrence : programa
    User ||..o{ Entry : registra
    Account ||..o{ Recurrence : vincula
    Category ||..o{ Recurrence : classifica
    Account ||..o{ Entry : accountId
    Account |o..o{ Entry : destinationId
    Category |o..o{ Entry : classifica
    Recurrence |o..o{ Entry : gera

    Recurrence {
        UUID id PK
        UUID userId FK
        UUID accountId FK
        UUID categoryId FK
        Flow type
        VARCHAR(160) description
        BIGINT amount
        Frequency frequency
        DATE nextDate
        DATE referenceDate
        DATE lastConfirmedDate "opcional"
        BOOLEAN paused
    }
    Entry {
        UUID id PK
        UUID userId FK
        UUID accountId FK
        UUID destinationId FK "opcional"
        UUID categoryId FK "opcional"
        UUID recurrenceId FK "opcional"
        DATE occurrenceDate "opcional"
        Kind type
        VARCHAR(160) description
        BIGINT amount
        DATE date
        TIMESTAMPTZ(3) createdAt
    }
```

## Como os lançamentos afetam o saldo

| Tipo de `Entry` | Conta em `accountId` | Conta em `destinationId` | Categoria |
| --- | --- | --- | --- |
| Receita (`INCOME`) | Recebe o valor | Vazia | Obrigatória |
| Despesa (`EXPENSE`) | Paga o valor | Vazia | Obrigatória |
| Transferência (`TRANSFER`) | Origem do valor | Outra conta do titular recebe o valor | Vazia |

Uma transferência de R$ 500 cria um único lançamento com `amount = 50000`. O saldo da origem cai R$ 500 e o do destino sobe R$ 500. O saldo consolidado permanece igual.

## Como o banco evita duplicidades

| Tabela | Combinação única | Efeito |
| --- | --- | --- |
| `Account` | `userId, name` | As contas do mesmo titular têm nomes distintos. |
| `Category` | `userId, type, name` | O mesmo nome pode existir em receitas e despesas. |
| `Budget` | `userId, month, categoryId` | Cada categoria admite um limite por mês e por titular. |
| `Entry` | `userId, recurrenceId, occurrenceDate` | Cada vencimento de uma recorrência gera no máximo um lançamento. |

Ao confirmar uma recorrência, a [API](../server/planning.py) grava o vencimento em `occurrenceDate` e avança `nextDate`. Se o usuário editar a data contábil (`date`), o vencimento original continua identificando a ocorrência. Repetir a confirmação devolve o identificador do lançamento existente.
