const { execSync } = require('child_process');
execSync('next build', { stdio: 'inherit', env: { ...process.env, EXPORT: '1' } });
