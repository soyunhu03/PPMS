import { createHash } from 'crypto';
import { readFileSync, writeFileSync, readdirSync } from 'fs';
import { join, resolve } from 'path';

/**
 * Code Integrity Hash Generator
 * Generates static hashes at build time for runtime integrity verification
 */

function generateSiteHash() {
  const srcDir = resolve(process.cwd(), 'src');
  const files = [];
  
  // Read all JS files recursively
  function readDir(dir) {
    const items = readdirSync(dir, { withFileTypes: true });
    for (const item of items) {
      const path = join(dir, item.name);
      if (item.isDirectory()) {
        readDir(path);
      } else if (item.name.endsWith('.js')) {
        files.push(path);
      }
    }
  }
  
  readDir(srcDir);
  
  // Sort files for consistent hashing
  files.sort();
  
  // Create combined content
  let combined = '';
  for (const file of files) {
    combined += readFileSync(file, 'utf-8');
  }
  
  // Generate primary hash (first 16 chars for shorter comparison)
  const hash1 = createHash('sha256').update(combined).digest('hex').substring(0, 16);
  
  // Generate 2 more variants with different seeds
  const hash2 = createHash('sha256').update(combined + 'seed2').digest('hex').substring(0, 16);
  const hash3 = createHash('sha256').update(combined + 'seed3').digest('hex').substring(0, 16);
  
  return { hash1, hash2, hash3 };
}

// Generate hashes
const hashes = generateSiteHash();

// Read integrity-checker.js
const checkerPath = resolve(process.cwd(), 'src/integrity-checker.js');
let checkerContent = readFileSync(checkerPath, 'utf-8');

// Replace the placeholder hash values with real ones
checkerContent = checkerContent.replace(
  /const REF_HASH_1 = 'a1b2c3d4e5f6789012345678abcdef123';/,
  `const REF_HASH_1 = '${hashes.hash1}';`
);
checkerContent = checkerContent.replace(
  /const REF_HASH_2 = 'b2c3d4e5f6789012345678abcdef123a1';/,
  `const REF_HASH_2 = '${hashes.hash2}';`
);
checkerContent = checkerContent.replace(
  /const REF_HASH_3 = 'c3d4e5f6789012345678abcdef123a1b2';/,
  `const REF_HASH_3 = '${hashes.hash3}';`
);

// Write back
writeFileSync(checkerPath, checkerContent);

console.log('✅ Integrity hashes generated and injected:');
console.log('   Hash 1:', hashes.hash1);
console.log('   Hash 2:', hashes.hash2);
console.log('   Hash 3:', hashes.hash3);
console.log('   → src/integrity-checker.js updated');
