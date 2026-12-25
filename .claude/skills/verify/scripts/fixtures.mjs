// Pure, synthetic fixture definitions shared by the verify CLI helpers and the
// offline self-check. No network, filesystem, environment or secret access.

export const REQUIRED_EXTENSION_RULE_IDS = Object.freeze([
  'py-dynamic-code-execution',
  'py-command-injection',
  'php-dynamic-code-execution',
  'php-command-injection',
  'sql-table-without-rls',
  'sql-permissive-rls-policy',
  'sql-migration-rls-removal',
  'sql-excessive-privilege-grant',
  'sql-security-definer-search-path',
  'client-exposed-privileged-credential',
]);

const PYTHON_POSITIVE_CONTENT = [
  '# synthetic fixture only: Python dynamic code and command injection',
  'import os',
  'import subprocess',
  '',
  'def run(payload, command):',
  '    result = eval(payload)',
  '    exec(payload)',
  '    compiled = compile(payload, "<string>", "exec")',
  '    os.system(command)',
  '    os.popen(command)',
  '    subprocess.run(command, shell=True)',
  '    return result, compiled',
  '',
].join('\n');

const PYTHON_NEGATIVE_CONTENT = [
  '# synthetic fixture only: safe Python patterns',
  'import os',
  'import re',
  'import subprocess',
  '',
  'PATTERN = re.compile("^[a-z]+$")',
  '',
  'def run(model, record, command):',
  '    model.eval()',
  '    loader.exec(record)',
  '    os.system("ls -la")',
  '    os.popen("echo ok")',
  '    subprocess.run(["ls", "-l"], shell=False)',
  '    subprocess.run("echo ok", shell=True)',
  '    # os.system(command)',
  '    text = "eval(user_input)"',
  '    return PATTERN, text',
  '',
].join('\n');

const PYTHON_FORBIDDEN_IN_COMMENT = Object.freeze([
  'eval(payload)',
  'exec(payload)',
  'compile(payload',
  'os.system(command)',
  'os.popen(command)',
  'subprocess.run(command',
]);

const PHP_POSITIVE_CONTENT = [
  '<?php',
  '// synthetic fixture only: PHP dynamic code and command injection',
  'function run($payload, $command) {',
  '    eval($payload);',
  '    $out = shell_exec($command);',
  '    system($command);',
  '    exec($command);',
  '    passthru($command);',
  '    return $out;',
  '}',
  '',
].join('\n');

const PHP_NEGATIVE_CONTENT = [
  '<?php',
  '// synthetic fixture only: safe PHP patterns',
  'function run($payload) {',
  '    // eval($payload); shell_exec($payload);',
  "    $text = 'eval($payload)';",
  "    $out = shell_exec('ls -la');",
  '    $msg = system("echo ok");',
  '    return $out;',
  '}',
  '',
].join('\n');

const PHP_FORBIDDEN_IN_COMMENT = Object.freeze([
  'eval($payload)',
  'shell_exec($command)',
  'system($command)',
  'exec($command)',
  'passthru($command)',
]);

const SQL_RLS_POSITIVE_CONTENT = [
  '-- synthetic fixture only: SQL RLS and policy issues',
  'CREATE TABLE public.fixture_profiles (',
  '  id integer primary key,',
  '  owner_id uuid',
  ');',
  '',
  'CREATE POLICY fixture_read_all ON public.fixture_profiles',
  '  FOR SELECT TO anon',
  '  USING (true);',
  '',
  'CREATE POLICY fixture_insert_all ON public.fixture_profiles',
  '  FOR INSERT TO authenticated',
  '  WITH CHECK (true);',
  '',
  'ALTER TABLE public.fixture_profiles DISABLE ROW LEVEL SECURITY;',
  '',
  'DROP POLICY IF EXISTS fixture_legacy_policy ON public.fixture_profiles;',
  '',
].join('\n');

const SQL_RLS_NEGATIVE_CONTENT = [
  '-- synthetic fixture only: safe SQL RLS setup',
  'CREATE TABLE public.fixture_settings (',
  '  id integer primary key,',
  '  owner_id uuid not null',
  ');',
  '',
  'ALTER TABLE public.fixture_settings ENABLE ROW LEVEL SECURITY;',
  '',
  'CREATE POLICY fixture_settings_owner ON public.fixture_settings',
  '  FOR SELECT TO authenticated',
  '  USING (owner_id = auth.uid());',
  '',
].join('\n');

const SQL_RLS_FORBIDDEN_IN_COMMENT = Object.freeze([
  'CREATE TABLE',
  'DISABLE ROW LEVEL SECURITY',
  'DROP POLICY',
  'fixture_profiles',
  'fixture_legacy_policy',
  'fixture_insert_all',
  'USING (true)',
  'WITH CHECK (true)',
]);

const SQL_GRANTS_POSITIVE_CONTENT = [
  '-- synthetic fixture only: excessive grants and security definer',
  'GRANT ALL ON TABLE public.fixture_orders TO authenticated;',
  '',
  'ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT INSERT ON TABLES TO anon;',
  '',
  'CREATE OR REPLACE FUNCTION public.fixture_admin_action()',
  'RETURNS void',
  'LANGUAGE plpgsql',
  'SECURITY DEFINER',
  'AS $$',
  'BEGIN',
  '  PERFORM 1;',
  'END;',
  '$$;',
  '',
].join('\n');

const SQL_GRANTS_NEGATIVE_CONTENT = [
  '-- synthetic fixture only: scoped grants and hardened security definer',
  'GRANT SELECT ON TABLE public.fixture_orders TO authenticated;',
  '',
  'GRANT SELECT ON public.fixture_orders TO service_role;',
  '',
  'CREATE OR REPLACE FUNCTION public.fixture_safe_lookup()',
  'RETURNS integer',
  'LANGUAGE sql',
  'SECURITY DEFINER',
  'SET search_path = pg_catalog, public',
  'AS $$',
  'SELECT 1;',
  '$$;',
  '',
].join('\n');

const SQL_GRANTS_FORBIDDEN_IN_COMMENT = Object.freeze([
  'GRANT ALL',
  'ALTER DEFAULT PRIVILEGES',
  'SECURITY DEFINER',
  'SET search_path',
  'fixture_orders',
  'fixture_admin_action',
  'PERFORM 1',
]);

const CLIENT_POSITIVE_CONTENT = [
  '# synthetic fixture only: public client credential exposure',
  'NEXT_PUBLIC_SUPABASE_SERVICE_ROLE_KEY=service_role_synthetic_fixture_only',
  'NEXT_PUBLIC_DATABASE_URL=postgres://fixture_user:fixture_pass@db.fixture.invalid:5432/fixture',
  '',
].join('\n');

const CLIENT_NEGATIVE_CONTENT = [
  '# synthetic fixture only: public anon config and server-only privileged values',
  'NEXT_PUBLIC_SUPABASE_URL=https://fixture.invalid',
  'NEXT_PUBLIC_SUPABASE_ANON_KEY=anon_key_synthetic_fixture_only',
  'VITE_SUPABASE_URL=https://fixture.invalid',
  'VITE_SUPABASE_ANON_KEY=anon_key_synthetic_fixture_only',
  'SUPABASE_SERVICE_ROLE_KEY=server_only_synthetic_fixture_only',
  'DATABASE_URL=postgres://fixture_user:fixture_pass@db.fixture.invalid:5432/fixture',
  '',
].join('\n');

const CLIENT_FORBIDDEN_IN_COMMENT = Object.freeze([
  'service_role_synthetic_fixture_only',
  'anon_key_synthetic_fixture_only',
  'fixture_pass',
  'db.fixture.invalid',
  'postgres://',
  'NEXT_PUBLIC_SUPABASE_SERVICE_ROLE_KEY',
  'NEXT_PUBLIC_DATABASE_URL',
]);

function persistentFixture({
  key,
  vertical,
  kind,
  branch,
  filePath,
  title,
  expectedRuleIds,
  forbiddenFragments,
  content,
}) {
  return {
    key,
    vertical,
    kind,
    branch,
    filePath,
    title,
    body:
      'Synthetic persistent fixture for Kobudo staging verification. Not a real vulnerability and contains no real secrets. The extension harness reads this PR without modifying it.',
    expectedRuleIds,
    expectedFiles: [filePath],
    forbiddenFragments: [...forbiddenFragments, '```'],
    content,
  };
}

export const PERSISTENT_FIXTURES = Object.freeze([
  persistentFixture({
    key: 'python-positive',
    vertical: 'python',
    kind: 'positive',
    branch: 'fixture/extension-python-positive',
    filePath: 'extension-verify/python/unsafe_app.py',
    title: 'Fixture: Python dynamic code and command injection (positive)',
    expectedRuleIds: ['py-dynamic-code-execution', 'py-command-injection'],
    forbiddenFragments: PYTHON_FORBIDDEN_IN_COMMENT,
    content: PYTHON_POSITIVE_CONTENT,
  }),
  persistentFixture({
    key: 'python-negative',
    vertical: 'python',
    kind: 'negative',
    branch: 'fixture/extension-python-negative',
    filePath: 'extension-verify/python/safe_app.py',
    title: 'Fixture: safe Python patterns (negative)',
    expectedRuleIds: [],
    forbiddenFragments: PYTHON_FORBIDDEN_IN_COMMENT,
    content: PYTHON_NEGATIVE_CONTENT,
  }),
  persistentFixture({
    key: 'php-positive',
    vertical: 'php',
    kind: 'positive',
    branch: 'fixture/extension-php-positive',
    filePath: 'extension-verify/php/unsafe_app.php',
    title: 'Fixture: PHP dynamic code and command injection (positive)',
    expectedRuleIds: ['php-dynamic-code-execution', 'php-command-injection'],
    forbiddenFragments: PHP_FORBIDDEN_IN_COMMENT,
    content: PHP_POSITIVE_CONTENT,
  }),
  persistentFixture({
    key: 'php-negative',
    vertical: 'php',
    kind: 'negative',
    branch: 'fixture/extension-php-negative',
    filePath: 'extension-verify/php/safe_app.php',
    title: 'Fixture: safe PHP patterns (negative)',
    expectedRuleIds: [],
    forbiddenFragments: PHP_FORBIDDEN_IN_COMMENT,
    content: PHP_NEGATIVE_CONTENT,
  }),
  persistentFixture({
    key: 'sql-rls-positive',
    vertical: 'sql-rls',
    kind: 'positive',
    branch: 'fixture/extension-sql-rls-positive',
    filePath: 'extension-verify/sql/rls_positive.sql',
    title: 'Fixture: SQL RLS, policy and migration issues (positive)',
    expectedRuleIds: [
      'sql-table-without-rls',
      'sql-permissive-rls-policy',
      'sql-migration-rls-removal',
    ],
    forbiddenFragments: SQL_RLS_FORBIDDEN_IN_COMMENT,
    content: SQL_RLS_POSITIVE_CONTENT,
  }),
  persistentFixture({
    key: 'sql-rls-negative',
    vertical: 'sql-rls',
    kind: 'negative',
    branch: 'fixture/extension-sql-rls-negative',
    filePath: 'extension-verify/sql/rls_negative.sql',
    title: 'Fixture: RLS enabled with a real policy predicate (negative)',
    expectedRuleIds: [],
    forbiddenFragments: SQL_RLS_FORBIDDEN_IN_COMMENT,
    content: SQL_RLS_NEGATIVE_CONTENT,
  }),
  persistentFixture({
    key: 'sql-grants-positive',
    vertical: 'sql-grants',
    kind: 'positive',
    branch: 'fixture/extension-sql-grants-positive',
    filePath: 'extension-verify/sql/grants_positive.sql',
    title: 'Fixture: excessive grants and unsafe SECURITY DEFINER (positive)',
    expectedRuleIds: [
      'sql-excessive-privilege-grant',
      'sql-security-definer-search-path',
    ],
    forbiddenFragments: SQL_GRANTS_FORBIDDEN_IN_COMMENT,
    content: SQL_GRANTS_POSITIVE_CONTENT,
  }),
  persistentFixture({
    key: 'sql-grants-negative',
    vertical: 'sql-grants',
    kind: 'negative',
    branch: 'fixture/extension-sql-grants-negative',
    filePath: 'extension-verify/sql/grants_negative.sql',
    title: 'Fixture: scoped grant and hardened SECURITY DEFINER (negative)',
    expectedRuleIds: [],
    forbiddenFragments: SQL_GRANTS_FORBIDDEN_IN_COMMENT,
    content: SQL_GRANTS_NEGATIVE_CONTENT,
  }),
  persistentFixture({
    key: 'client-credentials-positive',
    vertical: 'client-credentials',
    kind: 'positive',
    branch: 'fixture/extension-client-credentials-positive',
    filePath: 'extension-verify/client-public/.env.example',
    title: 'Fixture: public client privileged credential exposure (positive)',
    expectedRuleIds: ['client-exposed-privileged-credential'],
    forbiddenFragments: CLIENT_FORBIDDEN_IN_COMMENT,
    content: CLIENT_POSITIVE_CONTENT,
  }),
  persistentFixture({
    key: 'client-credentials-negative',
    vertical: 'client-credentials',
    kind: 'negative',
    branch: 'fixture/extension-client-credentials-negative',
    filePath: 'extension-verify/client-server-only/.env.example',
    title: 'Fixture: public anon config and server-only privileged values (negative)',
    expectedRuleIds: [],
    forbiddenFragments: CLIENT_FORBIDDEN_IN_COMMENT,
    content: CLIENT_NEGATIVE_CONTENT,
  }),
]);

function recheckVertical({
  key,
  vertical,
  filePath,
  expectedRuleIds,
  forbiddenFragments,
  positiveContent,
  correctedContent,
  followupComment,
}) {
  return {
    key,
    vertical,
    filePath,
    expectedRuleIds,
    forbiddenFragments: [...forbiddenFragments, '```'],
    positiveContent,
    correctedContent,
    followupContent: `${correctedContent}${followupComment}\n`,
  };
}

export const RECHECK_VERTICALS = Object.freeze([
  recheckVertical({
    key: 'python',
    vertical: 'python',
    filePath: 'extension-verify/recheck/python_app.py',
    expectedRuleIds: ['py-dynamic-code-execution', 'py-command-injection'],
    forbiddenFragments: PYTHON_FORBIDDEN_IN_COMMENT,
    positiveContent: PYTHON_POSITIVE_CONTENT,
    correctedContent: PYTHON_NEGATIVE_CONTENT,
    followupComment: '# follow-up: resolved finding stays terminal',
  }),
  recheckVertical({
    key: 'php',
    vertical: 'php',
    filePath: 'extension-verify/recheck/php_app.php',
    expectedRuleIds: ['php-dynamic-code-execution', 'php-command-injection'],
    forbiddenFragments: PHP_FORBIDDEN_IN_COMMENT,
    positiveContent: PHP_POSITIVE_CONTENT,
    correctedContent: PHP_NEGATIVE_CONTENT,
    followupComment: '// follow-up: resolved finding stays terminal',
  }),
  recheckVertical({
    key: 'sql-rls',
    vertical: 'sql-rls',
    filePath: 'extension-verify/recheck/rls_migration.sql',
    expectedRuleIds: [
      'sql-table-without-rls',
      'sql-permissive-rls-policy',
      'sql-migration-rls-removal',
    ],
    forbiddenFragments: SQL_RLS_FORBIDDEN_IN_COMMENT,
    positiveContent: SQL_RLS_POSITIVE_CONTENT,
    correctedContent: SQL_RLS_NEGATIVE_CONTENT,
    followupComment: '-- follow-up: resolved finding stays terminal',
  }),
  recheckVertical({
    key: 'sql-grants',
    vertical: 'sql-grants',
    filePath: 'extension-verify/recheck/grants_migration.sql',
    expectedRuleIds: [
      'sql-excessive-privilege-grant',
      'sql-security-definer-search-path',
    ],
    forbiddenFragments: SQL_GRANTS_FORBIDDEN_IN_COMMENT,
    positiveContent: SQL_GRANTS_POSITIVE_CONTENT,
    correctedContent: SQL_GRANTS_NEGATIVE_CONTENT,
    followupComment: '-- follow-up: resolved finding stays terminal',
  }),
  recheckVertical({
    key: 'client-credentials',
    vertical: 'client-credentials',
    filePath: 'extension-verify/recheck/client_public/.env.example',
    expectedRuleIds: ['client-exposed-privileged-credential'],
    forbiddenFragments: CLIENT_FORBIDDEN_IN_COMMENT,
    positiveContent: CLIENT_POSITIVE_CONTENT,
    correctedContent: CLIENT_NEGATIVE_CONTENT,
    followupComment: '# follow-up: resolved finding stays terminal',
  }),
]);

export const LEGACY_FIXTURES = Object.freeze([
  {
    key: 'legacy-js-resolved',
    number: 1,
    branch: 'fixture/template-html-sink',
    expect: 'resolved-success',
    expectedRuleIds: [],
    synthetic: true,
  },
  {
    key: 'legacy-contextual-sql',
    number: 2,
    branch: 'fixture/contextual-sql',
    expect: 'record-only',
    expectedRuleIds: [],
    synthetic: true,
  },
  {
    key: 'legacy-clean',
    number: 3,
    branch: 'fixture/clean',
    expect: 'success',
    expectedRuleIds: [],
    synthetic: true,
  },
]);
