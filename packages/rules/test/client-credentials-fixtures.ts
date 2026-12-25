import type { DiffInput } from "../src/index.js";

export const clientCredentialsPositiveDiff: DiffInput = {
  files: [
    {
      path: ".env.example",
      addedLines: [
        { line: 1, text: "NEXT_PUBLIC_SUPABASE_URL=https://demo.supabase.example.test" },
        {
          line: 2,
          text: "NEXT_PUBLIC_SUPABASE_SERVICE_ROLE_KEY=service_role_synthetic_key_ticket10",
        },
        {
          line: 3,
          text: "NEXT_PUBLIC_DATABASE_URL=postgres://synthetic_user:synthetic_pass@db.example.test:5432/demo",
        },
        { line: 4, text: "VITE_SUPABASE_SERVICE_KEY=service_role_synthetic_key_ticket10" },
        {
          line: 5,
          text: "VITE_POSTGRES_URL=postgresql://synthetic_user:synthetic_pass@db.example.test:5432/demo",
        },
        { line: 6, text: "NEXT_PUBLIC_SUPABASE_KEY=service_role_synthetic_key_ticket10" },
        { line: 7, text: "NEXT_PUBLIC_SUPABASE_ANON_KEY=anon_key_synthetic_ticket10" },
        {
          line: 8,
          text: "# NEXT_PUBLIC_SUPABASE_SERVICE_ROLE_KEY=service_role_commented_ticket10",
        },
      ],
    },
    {
      path: ".env.production",
      addedLines: [
        {
          line: 1,
          text: "NEXT_PUBLIC_SUPABASE_SERVICE_ROLE_KEY=service_role_synthetic_key_ticket10",
        },
        {
          line: 2,
          text: "NEXT_PUBLIC_DATABASE_URL=postgres://synthetic_user:synthetic_pass@db.example.test:5432/demo",
        },
        { line: 3, text: "NEXT_PUBLIC_SUPABASE_URL=https://demo.supabase.example.test" },
      ],
    },
    {
      path: "src/client.ts",
      addedLines: [
        {
          line: 2,
          text: "const key = process.env.NEXT_PUBLIC_SUPABASE_SERVICE_ROLE_KEY;",
        },
        {
          line: 3,
          text: 'const bracket = process.env["NEXT_PUBLIC_SUPABASE_SERVICE_ROLE_KEY"];',
        },
        { line: 4, text: "const db = import.meta.env.VITE_DATABASE_URL;" },
        { line: 5, text: 'const db2 = import.meta.env["VITE_SUPABASE_DB_URL"];' },
        { line: 6, text: 'const role = "service_role";' },
        {
          line: 7,
          text: 'const url = "postgresql://synthetic_user:synthetic_pass@db.example.test:5432/demo";',
        },
        {
          line: 8,
          text: "const template = `postgres://synthetic_user:synthetic_pass@db.example.test:5432/demo`;",
        },
        { line: 9, text: "const safe = process.env.NEXT_PUBLIC_SUPABASE_URL;" },
        { line: 10, text: "const anon = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;" },
        { line: 11, text: "const server = process.env.SUPABASE_SERVICE_ROLE_KEY;" },
        {
          line: 12,
          text: '// const ignored = "postgres://synthetic_user:synthetic_pass@db.example.test:5432/demo";',
        },
      ],
    },
    {
      path: "scripts/client.py",
      addedLines: [
        { line: 1, text: "import os" },
        { line: 2, text: 'key = os.getenv("NEXT_PUBLIC_SUPABASE_SERVICE_ROLE_KEY")' },
        { line: 3, text: 'db = os.environ.get("VITE_DATABASE_URL")' },
        { line: 4, text: 'role = "service_role"' },
        {
          line: 5,
          text: 'url = "postgresql://synthetic_user:synthetic_pass@db.example.test:5432/demo"',
        },
        { line: 6, text: 'raw = os.environ["NEXT_PUBLIC_DATABASE_URL"]' },
        { line: 7, text: 'anon = os.getenv("NEXT_PUBLIC_SUPABASE_ANON_KEY")' },
        { line: 8, text: 'server = os.getenv("SUPABASE_SERVICE_ROLE_KEY")' },
        { line: 9, text: '# os.getenv("NEXT_PUBLIC_SUPABASE_SERVICE_ROLE_KEY")' },
      ],
    },
    {
      path: "app/client.php",
      addedLines: [
        { line: 1, text: "<?php" },
        { line: 2, text: '$key = getenv("NEXT_PUBLIC_SUPABASE_SERVICE_ROLE_KEY");' },
        { line: 3, text: '$db = $_ENV["VITE_DATABASE_URL"];' },
        { line: 4, text: '$role = "service_role";' },
        {
          line: 5,
          text: "$url = 'postgresql://synthetic_user:synthetic_pass@db.example.test:5432/demo';",
        },
        { line: 6, text: "$server = $_SERVER['NEXT_PUBLIC_SUPABASE_SERVICE_KEY'];" },
        { line: 7, text: '$safe = getenv("NEXT_PUBLIC_SUPABASE_URL");' },
        { line: 8, text: '$anon = $_ENV["NEXT_PUBLIC_SUPABASE_ANON_KEY"];' },
        { line: 9, text: '// getenv("NEXT_PUBLIC_SUPABASE_SERVICE_ROLE_KEY");' },
      ],
    },
  ],
};

export const clientCredentialsNegativeDiff: DiffInput = {
  files: [
    {
      path: ".env.example",
      addedLines: [
        { line: 1, text: "# NEXT_PUBLIC_SUPABASE_SERVICE_ROLE_KEY=service_role_commented_ticket10" },
        { line: 2, text: "NEXT_PUBLIC_SUPABASE_URL=https://demo.supabase.example.test" },
        { line: 3, text: "NEXT_PUBLIC_SUPABASE_ANON_KEY=anon_key_synthetic_ticket10" },
        { line: 4, text: "SUPABASE_SERVICE_ROLE_KEY=server_only_synthetic_ticket10" },
        {
          line: 5,
          text: "DATABASE_URL=postgres://synthetic_user:synthetic_pass@db.example.test:5432/demo",
        },
        { line: 6, text: "VITE_SUPABASE_URL=https://demo.supabase.example.test" },
        { line: 7, text: "VITE_SUPABASE_ANON_KEY=anon_key_synthetic_ticket10" },
        { line: 8, text: "NEXT_PUBLIC_APP_NAME=Demo" },
        { line: 9, text: "NEXT_PUBLIC_CONTACT_EMAIL=hello@example.test" },
        {
          line: 10,
          text: 'NEXT_PUBLIC_SUPABASE_URL="https://demo.supabase.example.test" # postgres://commented_ticket10',
        },
        { line: 11, text: "" },
      ],
    },
    {
      path: "src/safe.ts",
      addedLines: [
        { line: 1, text: "const url = process.env.NEXT_PUBLIC_SUPABASE_URL;" },
        { line: 2, text: "const anon = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;" },
        { line: 3, text: "const service = process.env.SUPABASE_SERVICE_ROLE_KEY;" },
        { line: 4, text: "const db = process.env.DATABASE_URL;" },
        { line: 5, text: "const viteUrl = import.meta.env.VITE_SUPABASE_URL;" },
        { line: 6, text: "const viteAnon = import.meta.env.VITE_SUPABASE_ANON_KEY;" },
        { line: 7, text: "// const bad = process.env.NEXT_PUBLIC_SUPABASE_SERVICE_ROLE_KEY;" },
        {
          line: 8,
          text: '/* const badUrl = "postgres://synthetic_user:synthetic_pass@db.example.test:5432/demo"; */',
        },
        { line: 9, text: 'const note = "safe documentation text";' },
        { line: 10, text: 'const roleLabel = "service role";' },
        { line: 11, text: 'const assignment = "postgres docs only";' },
      ],
    },
    {
      path: "scripts/safe.py",
      addedLines: [
        { line: 1, text: "import os" },
        { line: 2, text: 'url = os.getenv("NEXT_PUBLIC_SUPABASE_URL")' },
        { line: 3, text: 'anon = os.environ["NEXT_PUBLIC_SUPABASE_ANON_KEY"]' },
        { line: 4, text: 'service = os.getenv("SUPABASE_SERVICE_ROLE_KEY")' },
        { line: 5, text: 'db = os.environ.get("DATABASE_URL")' },
        { line: 6, text: '# os.getenv("NEXT_PUBLIC_SUPABASE_SERVICE_ROLE_KEY")' },
        { line: 7, text: 'note = "safe text only"' },
        { line: 8, text: 'role = "service role"' },
      ],
    },
    {
      path: "app/safe.php",
      addedLines: [
        { line: 1, text: "<?php" },
        { line: 2, text: '$url = getenv("NEXT_PUBLIC_SUPABASE_URL");' },
        { line: 3, text: '$anon = $_ENV["NEXT_PUBLIC_SUPABASE_ANON_KEY"];' },
        { line: 4, text: '$service = getenv("SUPABASE_SERVICE_ROLE_KEY");' },
        { line: 5, text: '$db = $_SERVER["DATABASE_URL"];' },
        { line: 6, text: '// getenv("NEXT_PUBLIC_SUPABASE_SERVICE_ROLE_KEY");' },
        { line: 7, text: '$note = "safe text only";' },
        { line: 8, text: '$role = "service role";' },
      ],
    },
    {
      path: ".env.local",
      addedLines: [
        { line: 1, text: "NEXT_PUBLIC_SUPABASE_SERVICE_ROLE_KEY=service_role_local_ignored_ticket10" },
      ],
    },
    {
      path: ".env.production.local",
      addedLines: [
        { line: 1, text: "NEXT_PUBLIC_DATABASE_URL=postgres://synthetic_user:synthetic_pass@db.example.test:5432/demo" },
      ],
    },
    {
      path: ".env.development.local",
      addedLines: [
        { line: 1, text: "NEXT_PUBLIC_SUPABASE_SERVICE_ROLE_KEY=service_role_local_ignored_ticket10" },
      ],
    },
    {
      path: "README.md",
      addedLines: [
        { line: 1, text: "NEXT_PUBLIC_SUPABASE_SERVICE_ROLE_KEY=service_role_markdown_ignored_ticket10" },
        { line: 2, text: "postgres://synthetic_user:synthetic_pass@db.example.test:5432/demo" },
      ],
    },
    {
      path: "data.json",
      addedLines: [
        { line: 1, text: '{"NEXT_PUBLIC_SUPABASE_SERVICE_ROLE_KEY":"service_role_json_ignored"}' },
      ],
    },
  ],
};
