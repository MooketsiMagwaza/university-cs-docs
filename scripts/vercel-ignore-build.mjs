const branch = process.env.VERCEL_GIT_COMMIT_REF ?? '';

if (branch.startsWith('dependabot/')) {
  console.log(`Skipping redundant Vercel preview for ${branch}; GitHub CI validates dependency updates.`);
  process.exit(0);
}

console.log(`Building Vercel deployment for ${branch || 'an unknown branch'}.`);
process.exit(1);
