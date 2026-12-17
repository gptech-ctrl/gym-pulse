import next from 'eslint-config-next';

const config = [
  { ignores: ['.next/**', 'node_modules/**', 'public/**', 'supabase/functions/**', 'docs/prototype/**', '.superpowers/**'] },
  ...next,
];
export default config;
