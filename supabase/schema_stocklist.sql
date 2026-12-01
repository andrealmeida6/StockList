-- CÓPIA DE REFERÊNCIA. Não voltar a correr.
-- Migração `stocklist_schema`, aplicada ao projeto CCP (liaaiosykesmmfrvausv) a 01/12/2026.
-- O Supabase é partilhado com outros projetos (SABI, Portal BASE) e fica como está: qualquer mudança
-- de estrutura tem de ser combinada antes. O bucket `stocklist` (público, 50 MB por ficheiro,
-- application/vnd.apache.parquet, application/octet-stream, application/json) foi criado pela API do Storage.
--
-- StockList: histórico diário de ações. O histórico completo fica no Storage (bucket stocklist);
-- aqui ficam só dados pequenos. Regra: a base de dados do CCP nunca passa dos 500 MB
-- (o script recusa gravar acima de 450 MB no total ou de 50 MB neste schema).
create schema if not exists stocklist;

create table if not exists stocklist.simbolos (
  symbol        text primary key,          -- ticker no formato Yahoo (ex.: BRK-B)
  nome          text not null,
  industria     text,
  market_cap    bigint,                    -- USD, da lista AllSTK.xlsx
  bolsa         text,
  atualizado_em timestamptz not null default now()
);

create table if not exists stocklist.precos_recentes (   -- últimos 30 dias úteis de cada símbolo
  symbol    text not null references stocklist.simbolos(symbol) on delete cascade,
  data      date not null,
  open      real,
  high      real,
  low       real,
  close     real,
  adj_close real,
  volume    bigint,
  primary key (symbol, data)
);

create table if not exists stocklist.cargas (            -- estado da última carga de cada símbolo
  symbol        text primary key,
  estado        text not null,             -- OK, SEM_DADOS, ERRO
  primeira_data date,
  ultima_data   date,
  linhas        integer,
  mensagem      text,
  atualizado_em timestamptz not null default now()
);

create table if not exists stocklist.execucoes (         -- uma linha por execução do script
  id           bigint generated always as identity primary key,
  modo         text not null,
  inicio       timestamptz not null default now(),
  fim          timestamptz,
  simbolos     integer,
  ok           integer,
  erros        integer,
  db_mb        numeric,
  stocklist_mb numeric,
  storage_mb   numeric,
  mensagem     text
);

-- Espaço usado (MB): base de dados inteira, schema stocklist e ficheiros no Storage do projeto.
create or replace function stocklist.espaco()
returns table (db_mb numeric, stocklist_mb numeric, storage_mb numeric)
language sql stable set search_path = '' as $$
  select round(pg_catalog.pg_database_size(pg_catalog.current_database()) / 1048576.0, 1),
         round(coalesce((select sum(pg_catalog.pg_total_relation_size(c.oid))
                           from pg_catalog.pg_class c
                           join pg_catalog.pg_namespace n on n.oid = c.relnamespace
                          where n.nspname = 'stocklist' and c.relkind in ('r', 'm')), 0) / 1048576.0, 1),
         round(coalesce((select sum((o.metadata ->> 'size')::bigint) from storage.objects o), 0) / 1048576.0, 1)
$$;
revoke all on function stocklist.espaco() from public, anon, authenticated;

-- Dados de mercado são públicos: leitura para a API (quando o schema for exposto para o site).
-- O registo de cargas e execuções fica fechado.
alter table stocklist.simbolos        enable row level security;
alter table stocklist.precos_recentes enable row level security;
alter table stocklist.cargas          enable row level security;
alter table stocklist.execucoes       enable row level security;
grant usage on schema stocklist to anon, authenticated;
grant select on stocklist.simbolos, stocklist.precos_recentes to anon, authenticated;
revoke all on stocklist.cargas, stocklist.execucoes from anon, authenticated;
create policy "leitura publica" on stocklist.simbolos        for select to anon, authenticated using (true);
create policy "leitura publica" on stocklist.precos_recentes for select to anon, authenticated using (true);
